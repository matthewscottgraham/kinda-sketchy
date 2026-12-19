//! Stops an export at every step, and cuts the power at every step, and checks what is left.
use std::collections::BTreeMap;

use crate::sim::{Rng, Sim};
use crate::{ExportError, ExportWriter, MANIFEST, is_export_file, is_export_name, tidy_export};

/// The old export is version 1, which listed images; the new one is version 2, which lists textures.
const LIST_OLD: &str = r#"{"images": [{"file": "a.png"}, {"file": "b.png"}]}"#;
const LIST_NEW: &str = r#"{"version": 2, "textures": [{"file": "a.png"}, {"file": "c.png"}]}"#;
const OLD: &[(&str, &str)] = &[
    ("hero/export.json", LIST_OLD),
    ("hero/a.png", "old a"),
    ("hero/b.png", "old b"),
    ("notes.txt", "not ours"),
    ("other/x.png", "someone else's"),
];

fn export(fs: &mut Sim) -> Result<(), ExportError> {
    let mut writer = ExportWriter::begin(fs, "hero")?;
    writer.write("a.png", b"new a")?;
    writer.write("c.png", b"new c")?;
    writer.finish(LIST_NEW.as_bytes())?;
    Ok(())
}

fn new_files() -> BTreeMap<String, String> {
    let mut sim = Sim::of(OLD);
    export(&mut sim).unwrap();
    sim.files()
}

/// Only the export and the files around it, with nothing hidden left behind.
fn tidy(sim: &mut Sim) -> BTreeMap<String, String> {
    tidy_export(sim, "hero").unwrap();
    assert!(sim.dirs().iter().all(|d| !d.starts_with('.')), "left {:?}", sim.dirs());
    sim.files()
}

#[test]
fn replaces_an_export_and_leaves_everything_else() {
    let files = new_files();
    assert_eq!(files["hero/a.png"], "new a");
    assert_eq!(files["hero/c.png"], "new c");
    assert_eq!(files["hero/export.json"], LIST_NEW);
    assert!(!files.contains_key("hero/b.png"));
    assert_eq!(files["notes.txt"], "not ours");
    assert_eq!(files["other/x.png"], "someone else's");
    let mut sim = Sim::of(OLD);
    export(&mut sim).unwrap();
    assert_eq!(tidy(&mut sim), files);
}

#[test]
fn makes_a_first_export() {
    let mut sim = Sim::of(&[("notes.txt", "not ours")]);
    export(&mut sim).unwrap();
    assert_eq!(
        tidy(&mut sim).keys().collect::<Vec<_>>(),
        ["hero/a.png", "hero/c.png", "hero/export.json", "notes.txt"]
    );
}

#[test]
fn never_replaces_a_folder_with_files_it_did_not_write() {
    for extra in [("hero/mine.psd", "art"), ("hero/sub/deep.png", "art")] {
        let mut sim = Sim::of(&[OLD, &[extra]].concat());
        let before = sim.files();
        match export(&mut sim) {
            Err(ExportError::Foreign(files)) => assert_eq!(files, [&extra.0[5..]]),
            _ => panic!("replaced a folder holding {}", extra.0),
        }
        assert_eq!(tidy(&mut sim), before);
    }
    // Without a list, nothing in the folder is the app's.
    let mut sim = Sim::of(&[("hero/a.png", "drawn by hand")]);
    assert!(matches!(export(&mut sim), Err(ExportError::Foreign(_))));
}

#[test]
fn a_failed_export_leaves_the_old_one() {
    let steps = {
        let mut sim = Sim::of(OLD);
        export(&mut sim).unwrap();
        sim.ops
    };
    let (old, new) = (Sim::of(OLD).files(), new_files());
    for at in 0..steps {
        let mut sim = Sim::of(OLD);
        sim.stop = Some(at);
        let done = export(&mut sim).is_ok();
        sim.stop = None;
        let files = tidy(&mut sim);
        assert!(files == new || (!done && files == old), "step {at}: {files:?}");
        // And the next export works.
        export(&mut sim).unwrap();
        assert_eq!(tidy(&mut sim), new, "step {at}");
    }
}

#[test]
fn a_power_cut_leaves_the_old_export_or_the_new_one() {
    let (old, new) = (Sim::of(OLD).files(), new_files());
    let steps = {
        let mut sim = Sim::of(OLD);
        export(&mut sim).unwrap();
        sim.ops
    };
    let mut r = Rng(7);
    let mut runs = 0;
    for at in 0..=steps {
        let mut sim = Sim::of(OLD);
        sim.stop = Some(at);
        let done = export(&mut sim).is_ok();
        for _ in 0..200 {
            let mut cut = sim.power_cut(&mut r);
            let files = tidy(&mut cut);
            runs += 1;
            assert!(files == new || (!done && files == old), "step {at}: {files:?}");
            // Cut the power again while tidying.
            let mut again = sim.power_cut(&mut r);
            let mut count = again.clone();
            tidy_export(&mut count, "hero").unwrap();
            again.stop = Some(r.below(count.ops + 1));
            let _ = tidy_export(&mut again, "hero");
            let mut second = again.power_cut(&mut r);
            let files = tidy(&mut second);
            assert!(files == new || (!done && files == old), "step {at}, twice: {files:?}");
        }
    }
    assert!(runs > 2_000, "only {runs} runs");
}

#[test]
fn cancelling_leaves_the_old_export() {
    let mut sim = Sim::of(OLD);
    let mut writer = ExportWriter::begin(&mut sim, "hero").unwrap();
    writer.write("a.png", b"new a").unwrap();
    writer.cancel().unwrap();
    assert_eq!(tidy(&mut sim), Sim::of(OLD).files());
}

#[test]
fn refuses_names_that_could_leave_the_folder() {
    for bad in ["", ".hidden", "a/b", "..", "a\\b", "c:", "tab\t", "end.", "x".repeat(121).as_str()] {
        assert!(!is_export_name(bad), "{bad:?}");
    }
    assert!(is_export_name("Hero walk-1"));
    assert!(is_export_file("walk-1.png") && !is_export_file(MANIFEST) && !is_export_file("a.txt"));
    let mut sim = Sim::of(OLD);
    let mut writer = ExportWriter::begin(&mut sim, "hero").unwrap();
    assert!(writer.write("../escape.png", b"x").is_err());
    assert!(writer.write(MANIFEST, b"x").is_err());
    assert!(ExportWriter::begin(&mut Sim::of(OLD), "../up").is_err());
}
