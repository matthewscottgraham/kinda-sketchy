//! Stops an export at every step, and cuts the power at every step, and checks what is left.
use std::collections::BTreeMap;

use crate::Fs;
use crate::sim::{Rng, Sim};
use crate::{
    ExportError, ExportWriter, MANIFEST, begin_folder, finish_folder, is_export_file, is_export_name,
    tidy_export, unlisted_in_folder,
};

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

// A folder of packages: a whole project exported at once, with an index at the top naming each package below it.

const INDEX: &str = r#"{"version": 1, "packages": [{"path": "Wren/Portraits"}, {"path": "Icons"}]}"#;
/// Two packages, one in a group and one not, as a project export leaves them.
const FOLDER: &[(&str, &str)] = &[
    ("Forest/export.json", INDEX),
    ("Forest/Wren/Portraits/export.json", LIST_NEW),
    ("Forest/Wren/Portraits/a.png", "a"),
    ("Forest/Wren/Portraits/c.png", "c"),
    ("Forest/Icons/export.json", LIST_NEW),
    ("Forest/Icons/a.png", "a"),
    ("Forest/Icons/c.png", "c"),
];

fn keep(paths: &[&str]) -> Vec<String> {
    paths.iter().map(|p| (*p).to_string()).collect()
}

#[test]
fn takes_a_folder_of_packages_as_its_own() {
    let mut sim = Sim::of(FOLDER);
    assert_eq!(unlisted_in_folder(&sim, "Forest").unwrap(), Vec::<String>::new());
    begin_folder(&mut sim, "Forest").unwrap();
    // And makes one that is not there yet, groups and all.
    let mut empty = Sim::of(&[("notes.txt", "not ours")]);
    begin_folder(&mut empty, "Forest").unwrap();
    assert!(empty.has_dir("Forest"));
}

#[test]
fn never_replaces_a_folder_holding_anything_else() {
    for extra in [
        ("Forest/notes.txt", "not ours"),
        ("Forest/Sketches/by-hand.png", "art"),
        ("Forest/Wren/Portraits/mine.psd", "art"),
        ("Forest/Wren/Sketches/by-hand.png", "art"),
    ] {
        let mut sim = Sim::of(&[FOLDER, &[extra]].concat());
        let before = sim.files();
        match begin_folder(&mut sim, "Forest") {
            Err(ExportError::Foreign(found)) => assert_eq!(found, [&extra.0[7..]]),
            _ => panic!("took a folder holding {}", extra.0),
        }
        assert_eq!(sim.files(), before);
    }
}

#[test]
fn writes_the_index_and_clears_away_packages_it_does_not_name() {
    let mut sim = Sim::of(FOLDER);
    begin_folder(&mut sim, "Forest").unwrap();
    finish_folder(&mut sim, "Forest", b"new index", &keep(&["Wren/Portraits"])).unwrap();
    let files = sim.files();
    assert_eq!(files["Forest/export.json"], "new index");
    assert_eq!(files["Forest/Wren/Portraits/a.png"], "a");
    // The canvas left out is gone, and so is nothing else.
    assert!(!files.keys().any(|f| f.starts_with("Forest/Icons")), "{files:?}");
    assert_eq!(files.len(), 4);
    // Nothing hidden is left behind, and the folder is still ours.
    assert!(sim.dirs().iter().all(|d| !d.contains("/.")), "left {:?}", sim.dirs());
    assert_eq!(unlisted_in_folder(&sim, "Forest").unwrap(), Vec::<String>::new());
}

#[test]
fn empties_a_group_whose_canvases_have_all_gone() {
    let mut sim = Sim::of(FOLDER);
    finish_folder(&mut sim, "Forest", b"new index", &keep(&["Icons"])).unwrap();
    assert!(!sim.has_dir("Forest/Wren"), "{:?}", sim.dirs());
    assert!(sim.has_dir("Forest/Icons"));
}

#[test]
fn an_index_cut_off_part_way_is_the_app_s_to_clear_away() {
    let mut sim = Sim::of(&[FOLDER, &[("Forest/.export.json.new", "half written")]].concat());
    assert_eq!(unlisted_in_folder(&sim, "Forest").unwrap(), Vec::<String>::new());
    begin_folder(&mut sim, "Forest").unwrap();
    assert!(!sim.files().contains_key("Forest/.export.json.new"));
    assert_eq!(sim.files()["Forest/export.json"], INDEX);
}

#[test]
fn a_package_of_a_folder_export_is_replaced_as_one_step() {
    // Each package keeps the swap it has on its own: the writer is rooted at the folder holding it.
    let mut sim = Sim::of(FOLDER);
    let mut writer = ExportWriter::begin(&mut sim, "Forest/Wren/Portraits");
    assert!(writer.is_err(), "a package path is not a folder name");
    writer = ExportWriter::begin(&mut sim, "Icons");
    drop(writer);
    let mut inside = Sim::of(&[
        ("Portraits/export.json", LIST_NEW),
        ("Portraits/a.png", "old a"),
        ("Portraits/c.png", "old c"),
    ]);
    let mut writer = ExportWriter::begin(&mut inside, "Portraits").unwrap();
    writer.write("a.png", b"new a").unwrap();
    writer.finish(LIST_NEW.as_bytes()).unwrap();
    assert_eq!(inside.files()["Portraits/a.png"], "new a");
    assert!(!inside.files().contains_key("Portraits/c.png"));
}

/// The export folder on disk had no write permission, so the folder it was moved aside to keeps that and its files
/// cannot be removed. The export itself is in place and good; the leftover is hidden junk beside it.
fn stuck_leftover() -> Sim {
    let mut sim = Sim::of(&[OLD, &[(".hero.old/export.json", LIST_OLD), (".hero.old/a.png", "old a")]].concat());
    sim.locked = Some(".hero.old".into());
    sim
}

#[test]
fn a_leftover_that_cannot_be_cleared_does_not_stop_the_next_export() {
    let mut sim = stuck_leftover();
    export(&mut sim).unwrap();
    let files = sim.files();
    assert_eq!(files["hero/a.png"], "new a");
    assert_eq!(files["hero/c.png"], "new c");
    assert_eq!(files["hero/export.json"], LIST_NEW);
    assert!(sim.has_dir(".hero.stuck"), "the leftover was moved aside: {:?}", sim.dirs());
    // Exporting again is not stopped by it either.
    export(&mut sim).unwrap();
    assert_eq!(sim.files()["hero/a.png"], "new a");
    // Once the folder can be written again, the next export clears the leftover away.
    sim.locked = None;
    export(&mut sim).unwrap();
    assert_eq!(tidy(&mut sim), new_files());
}

#[test]
fn a_package_it_may_not_delete_does_not_stop_the_index() {
    // The canvas was dropped from the project, but its folder on disk cannot be written. Every package already
    // swapped in is good, so the index has to go down naming them.
    let mut sim = Sim::of(FOLDER);
    sim.locked = Some("Forest/Icons".into());
    begin_folder(&mut sim, "Forest").unwrap();
    finish_folder(&mut sim, "Forest", b"new index", &keep(&["Wren/Portraits"])).unwrap();
    assert_eq!(sim.files()["Forest/export.json"], "new index");
    // The folder it could not take away is still the app's, not something a later export calls foreign.
    assert_eq!(unlisted_in_folder(&sim, "Forest").unwrap(), Vec::<String>::new());
    // And the next export takes it away, once the folder can be written.
    sim.locked = None;
    finish_folder(&mut sim, "Forest", b"new index", &keep(&["Wren/Portraits"])).unwrap();
    let files = sim.files();
    assert!(!files.keys().any(|f| f.starts_with("Forest/Icons")), "{files:?}");
    assert_eq!(files["Forest/Wren/Portraits/a.png"], "a");
}
