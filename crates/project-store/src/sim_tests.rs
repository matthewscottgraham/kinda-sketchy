//! Interrupts a save at every step, in every way the pretend disk knows, and checks what is left.
use std::collections::BTreeMap;

use crate::sim::{Flush, Rng, Sim};
use crate::{Change, Interrupted, Outcome, Recovery, Session, recover};

const OLD: &[(&str, &str)] = &[
    ("project.json", "project 1"),
    ("canvases/a/canvas.json", "layers ink colour"),
    ("canvases/a/layers/ink.jsonl", "old ink strokes"),
    ("canvases/a/layers/colour.jsonl", "old colour"),
    ("canvases/gone/canvas.json", "to be deleted"),
    ("notes.txt", "not ours"),
];

/// Adds a canvas, edits two files, deletes a layer and a canvas: every kind of change at once.
fn edit() -> Vec<Change> {
    let change = |path: &str, text: Option<&str>| Change { path: path.into(), text: text.map(Into::into) };
    vec![
        change("canvases/a/canvas.json", Some("layers ink")),
        change("canvases/a/layers/ink.jsonl", Some("new ink strokes, longer")),
        change("canvases/a/layers/colour.jsonl", None),
        change("canvases/gone/canvas.json", None),
        change("canvases/b/canvas.json", Some("second canvas")),
        change("canvases/b/layers/one.jsonl", Some("fresh")),
    ]
}

fn start(skip: Option<Flush>) -> Session<Sim> {
    let mut sim = Sim::of(OLD);
    sim.skip = skip;
    Session::open(sim).unwrap().0
}

struct Tally {
    runs: usize,
    broken: usize,
    old: BTreeMap<String, String>,
    new: BTreeMap<String, String>,
}
impl Tally {
    /// Opens a disk after an interruption. Once a save has reported success, only the new files will do.
    fn check(&mut self, mut disk: Sim, was_saved: bool) {
        self.runs += 1;
        let opened = matches!(recover(&mut disk, Interrupted::Ask), Ok(Recovery::Nothing | Recovery::Finished(_)));
        let files = disk.files();
        if !opened || (files != self.new && (was_saved || files != self.old)) {
            self.broken += 1;
        }
    }
}

fn cut_power_everywhere(skip: Option<Flush>, tries: usize) -> Tally {
    let mut whole = start(skip);
    assert_eq!(whole.save(&edit()).unwrap(), Outcome::Saved);
    let mut t = Tally { runs: 0, broken: 0, old: Sim::of(OLD).files(), new: whole.fs().files() };
    let mut r = Rng(1);
    for at in 0..=whole.fs().ops {
        let mut sim = Sim::of(OLD);
        (sim.skip, sim.stop) = (skip, Some(at));
        let mut session = Session::open(sim).unwrap().0;
        let saved = session.save(&edit()).is_ok();
        for n in 0..tries {
            let cut = session.fs().power_cut(&mut r);
            t.check(cut.clone(), saved);
            if n % 8 != 0 {
                continue;
            }
            // Cut the power again, at each step of recovering from the first time.
            let mut again = cut.clone();
            let _ = recover(&mut again, Interrupted::Ask);
            for at in 0..again.ops {
                let mut second = cut.clone();
                second.stop = Some(at);
                let _ = recover(&mut second, Interrupted::Ask);
                (0..4).for_each(|_| t.check(second.power_cut(&mut r), saved));
            }
        }
    }
    t
}

#[test]
fn a_power_cut_leaves_the_old_files_or_the_new_ones() {
    let t = cut_power_everywhere(None, 300);
    assert!(t.runs > 20_000, "only {} runs", t.runs);
    assert_eq!(t.broken, 0, "of {}", t.runs);
}

/// Proves that the test above notices a missing flush, and that each flush is needed.
#[test]
fn every_flush_is_needed() {
    use Flush::*;
    for skip in [SaveFolder, NewFile, NewFolder, Journal, NewNames, Commit, Moves] {
        assert!(cut_power_everywhere(Some(skip), 300).broken > 0, "{skip:?} made no difference");
    }
}

#[test]
fn a_failed_save_can_be_tried_again() {
    let new = cut_power_everywhere(None, 0).new;
    let steps = {
        let mut s = start(None);
        s.save(&edit()).unwrap();
        s.fs().ops
    };
    for at in 0..steps {
        let mut sim = Sim::of(OLD);
        (sim.stop, sim.fail_once) = (Some(at), true);
        let mut session = Session::open(sim).unwrap().0;
        // Removing an empty folder is allowed to fail.
        let _ = session.save(&edit());
        assert_eq!(session.save(&edit()).unwrap(), Outcome::Saved, "step {at}");
        assert_eq!(session.fs().files(), new, "step {at}");
        assert_eq!(session.outside_changes().unwrap(), Vec::<String>::new());
    }
}

#[test]
fn never_saves_over_an_outside_change() {
    for path in ["canvases/a/layers/ink.jsonl", "project.json", "canvases/c/canvas.json"] {
        let mut session = start(None);
        session.fs_mut().put(path, "from a branch");
        let before = session.fs().files();
        assert_eq!(session.save(&edit()).unwrap(), Outcome::Conflict(vec![path.into()]));
        assert_eq!(session.fs().files(), before);
        // Once the user has chosen, the same save goes through.
        session.read_again().unwrap();
        assert_eq!(session.save(&edit()).unwrap(), Outcome::Saved);
    }
}

#[test]
fn ignores_files_that_are_not_the_projects_and_rewrites_with_the_same_text() {
    let mut session = start(None);
    session.fs_mut().put("notes.txt", "changed");
    session.fs_mut().put("project.json", "project 1");
    assert!(session.outside_changes().unwrap().is_empty());
}

#[test]
fn an_unchanged_save_writes_nothing() {
    let mut session = start(None);
    session.save(&[Change { path: "project.json".into(), text: Some("project 1".into()) }]).unwrap();
    assert_eq!(session.fs().ops, 0);
}

#[test]
fn an_interrupted_save_waits_for_an_answer_if_files_changed_since() {
    let interrupted = || {
        // The step after which the journal is in place.
        (0..).find_map(|at| {
            let mut sim = Sim::of(OLD);
            sim.stop = Some(at);
            let mut session = Session::open(sim).unwrap().0;
            let _ = session.save(&edit());
            let mut sim = session.into_fs();
            let begun = sim.files().get("canvases/a/canvas.json")? == "layers ink";
            sim.stop = None;
            sim.put("canvases/a/layers/ink.jsonl", "from a branch");
            begun.then_some(sim)
        })
    };
    let mut ask = interrupted().unwrap();
    let before = ask.files();
    let blocked = recover(&mut ask, Interrupted::Ask).unwrap();
    assert_eq!(blocked, Recovery::Blocked(vec!["canvases/a/layers/ink.jsonl".into()]));
    assert_eq!(ask.files(), before);

    let mut finish = interrupted().unwrap();
    recover(&mut finish, Interrupted::Finish).unwrap();
    assert_eq!(finish.files()["canvases/a/layers/ink.jsonl"], "new ink strokes, longer");

    let mut discard = interrupted().unwrap();
    recover(&mut discard, Interrupted::Discard).unwrap();
    assert_eq!(discard.files(), before);
    assert_eq!(recover(&mut discard, Interrupted::Ask).unwrap(), Recovery::Nothing);
}

#[test]
fn a_damaged_journal_is_left_alone() {
    let mut sim = Sim::of(&[(".save/journal", "save 1\nnonsense"), ("project.json", "project 1")]);
    assert_eq!(recover(&mut sim, Interrupted::Ask).unwrap(), Recovery::Damaged);
    assert_eq!(sim.ops, 0);
}

#[test]
fn refuses_paths_outside_the_project() {
    let mut session = start(None);
    assert!(session.save(&[Change { path: "../x.json".into(), text: Some("x".into()) }]).is_err());
}
