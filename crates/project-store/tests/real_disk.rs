//! Saves to a real folder in another process, and stops that process at random moments.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use std::{env, fs, thread};

use project_store::{Change, Disk, Interrupted, Outcome, Recovery, Session, recover};

const CHILD: &str = "KINDA_SKETCHY_SAVE_LOOP";
const FILES: usize = 6;

fn folder(name: &str) -> PathBuf {
    let dir = env::temp_dir().join(format!("kinda-sketchy-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// Every file says which save it came from. Odd saves leave out the last one.
fn save_number(n: usize) -> Vec<Change> {
    let text = |i| (i < FILES - n % 2).then(|| format!("{n} {}", "x".repeat(20_000 * i)));
    (0..FILES).map(|i| Change { path: format!("canvases/c{i}/canvas.json"), text: text(i) }).collect()
}

/// Opens the folder as the app does and says which save it holds.
fn open(dir: &Path) -> (Session<Disk>, usize, bool) {
    let mut disk = Disk::new(dir);
    let finished = matches!(recover(&mut disk, Interrupted::Ask).unwrap(), Recovery::Finished(_));
    let (session, files) = Session::open(disk).unwrap();
    let number = |text: &String| text.split(' ').next().unwrap().parse().unwrap();
    let saves: Vec<usize> = files.values().map(number).collect();
    let n = saves.first().copied().unwrap_or(0);
    assert!(saves.iter().all(|s| *s == n), "a mix of saves: {saves:?}");
    assert_eq!(files.len(), if n == 0 { 0 } else { FILES - n % 2 });
    for (change, text) in save_number(n).iter().zip(files.values()) {
        assert_eq!(change.text.as_ref(), Some(text), "a damaged file");
    }
    (session, n, finished)
}

/// Not a test of its own: this is what the other process runs.
#[test]
fn save_loop() {
    let Ok(dir) = env::var(CHILD) else { return };
    let (mut session, last, _) = open(Path::new(&dir));
    for n in last + 1.. {
        assert_eq!(session.save(&save_number(n)).unwrap(), Outcome::Saved);
    }
}

#[test]
fn survives_being_stopped_while_saving() {
    let dir = folder("stopped");
    let (mut last, mut finished) = (0, 0);
    for round in 0..40 {
        let mut child = Command::new(env::current_exe().unwrap())
            .args(["--exact", "save_loop"])
            .env(CHILD, &dir)
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        thread::sleep(Duration::from_millis(60 + round * 37 % 101));
        child.kill().unwrap();
        child.wait().unwrap();
        let (_, n, was_cut_off) = open(&dir);
        assert!(n >= last, "went back from save {last} to {n}");
        last = n;
        finished += usize::from(was_cut_off);
    }
    println!("{last} saves, 40 stops, {finished} of them finished on opening");
    assert!(last > 40, "only {last} saves ran");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn removes_folders_it_emptied_but_not_ones_in_use() {
    let dir = folder("tidy");
    let mut session = Session::empty(Disk::new(&dir));
    let file = |path: &str, text: Option<&str>| Change { path: path.into(), text: text.map(Into::into) };
    let (a, b) = ("canvases/a/layers/x.jsonl", "canvases/b/layers/y.jsonl");
    session.save(&[file(a, Some("1")), file(b, Some("2"))]).unwrap();
    fs::write(dir.join("canvases/b/notes.txt"), "mine").unwrap();
    session.save(&[file(a, None), file(b, None)]).unwrap();
    assert!(!dir.join("canvases/a").exists());
    assert_eq!(fs::read_to_string(dir.join("canvases/b/notes.txt")).unwrap(), "mine");
    fs::remove_dir_all(dir).unwrap();
}
