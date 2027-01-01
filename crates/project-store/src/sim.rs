//! A pretend disk that keeps only what was flushed. On a power cut, anything else may be kept, lost, cut short or
//! scrambled.
use std::collections::{BTreeMap, BTreeSet};
use std::io::{Error, Result};
use std::time::{Duration, UNIX_EPOCH};

use crate::journal::JOURNAL;
use crate::{Fs, SAVE_DIR, Stamp, parent};

pub struct Rng(pub u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    pub fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
}

#[derive(Clone)]
struct Node {
    now: Vec<u8>,
    flushed: Option<Vec<u8>>,
    changed: u64,
}

#[derive(Clone)]
enum Op {
    Link(String, usize),
    Move(String, String),
    MoveDir(String, String),
    Unlink(String),
    MakeDir(String),
    RemoveDir(String),
}

#[derive(Clone, Default, PartialEq)]
struct Names {
    files: BTreeMap<String, usize>,
    dirs: BTreeSet<String>,
}
impl Names {
    fn run(&mut self, op: &Op) {
        match op {
            Op::Link(p, i) => drop(self.files.insert(p.clone(), *i)),
            Op::Move(a, b) => {
                if let Some(i) = self.files.remove(a) {
                    self.files.insert(b.clone(), i);
                }
            }
            Op::MoveDir(a, b) => {
                let moved = |p: &String| p == a || p.starts_with(&format!("{a}/"));
                let renamed = |p: &String| format!("{b}{}", &p[a.len()..]);
                let files: Vec<_> = self.files.keys().filter(|p| moved(p)).cloned().collect();
                for p in files {
                    let i = self.files.remove(&p).expect("listed");
                    self.files.insert(renamed(&p), i);
                }
                let dirs: Vec<_> = self.dirs.iter().filter(|p| moved(p)).cloned().collect();
                for p in dirs {
                    self.dirs.remove(&p);
                    self.dirs.insert(renamed(&p));
                }
            }
            Op::Unlink(p) => drop(self.files.remove(p)),
            Op::MakeDir(p) => drop(self.dirs.insert(p.clone())),
            Op::RemoveDir(p) => drop(self.dirs.remove(p)),
        }
    }
}

/// The flushes a save makes, by purpose.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Flush {
    SaveFolder,
    NewFile,
    NewFolder,
    Journal,
    NewNames,
    Commit,
    Moves,
}

#[derive(Clone, Default)]
pub struct Sim {
    nodes: Vec<Node>,
    now: Names,
    flushed: Names,
    pending: Vec<Op>,
    clock: u64,
    /// How many changes were asked for so far.
    pub ops: usize,
    /// The change that fails. Later ones fail too unless `fail_once` is set.
    pub stop: Option<usize>,
    pub fail_once: bool,
    /// A folder the app may not write in, as a folder with no write permission on disk. Changes to what is inside
    /// it fail, while the folder itself can still be renamed: that is the folder above it granting the move.
    pub locked: Option<String>,
    /// Pretend this kind of flush works while doing nothing.
    pub skip: Option<Flush>,
}

impl Sim {
    pub fn of(files: &[(&str, &str)]) -> Self {
        let mut s = Sim::default();
        for (path, text) in files {
            let mut dir = parent(path);
            while !dir.is_empty() {
                s.now.dirs.insert(dir.into());
                dir = parent(dir);
            }
            s.put(path, text);
        }
        s.flushed = s.now.clone();
        s
    }
    /// Changes a file the way another program would.
    pub fn put(&mut self, path: &str, text: &str) {
        self.clock += 1;
        self.nodes.push(Node { now: text.into(), flushed: Some(text.into()), changed: self.clock });
        let op = Op::Link(path.into(), self.nodes.len() - 1);
        self.now.run(&op);
        self.flushed.run(&op);
    }
    /// The project's files, without anything a save is still working on.
    pub fn files(&self) -> BTreeMap<String, String> {
        let text = |i: &usize| String::from_utf8_lossy(&self.nodes[*i].now).into_owned();
        self.now.files.iter().filter(|(p, _)| !p.starts_with(".save/")).map(|(p, i)| (p.clone(), text(i))).collect()
    }
    pub fn dirs(&self) -> Vec<String> {
        self.now.dirs.iter().cloned().collect()
    }
    fn step(&mut self) -> Result<()> {
        let at = self.ops;
        self.ops += 1;
        match self.stop {
            Some(stop) if at == stop || (at > stop && !self.fail_once) => Err(Error::other("stopped")),
            _ => Ok(()),
        }
    }
    /// Refuses a change inside a locked folder, the way a folder with no write permission does.
    fn writable(&self, path: &str) -> Result<()> {
        match &self.locked {
            Some(dir) if path.starts_with(&format!("{dir}/")) => Err(Error::from_raw_os_error(13)),
            _ => Ok(()),
        }
    }
    fn change(&mut self, op: Op) {
        self.now.run(&op);
        self.pending.push(op);
    }
    pub fn power_cut(&self, r: &mut Rng) -> Sim {
        let mut names = self.flushed.clone();
        let (mode, cut) = (r.below(4), r.below(self.pending.len() + 1));
        for (i, op) in self.pending.iter().enumerate() {
            let kept = match mode {
                0 => false,
                1 => true,
                2 => i < cut,
                _ => r.below(2) == 0,
            };
            if kept {
                names.run(op);
            }
        }
        let dirs = names.dirs.clone();
        let reachable = |p: &str| {
            let mut dir = p;
            while !dir.is_empty() {
                if !dirs.contains(dir) {
                    return false;
                }
                dir = parent(dir);
            }
            true
        };
        names.dirs.retain(|d| reachable(d));
        names.files.retain(|p, _| reachable(parent(p)));
        let mut nodes = self.nodes.clone();
        for n in &mut nodes {
            if n.flushed.as_ref() != Some(&n.now) {
                n.now = match r.below(5) {
                    0 => vec![],
                    1 => n.now[..r.below(n.now.len() + 1)].to_vec(),
                    2 => vec![0; n.now.len()],
                    3 => n.flushed.clone().unwrap_or_default(),
                    _ => n.now.clone(),
                };
                n.flushed = Some(n.now.clone());
            }
        }
        Sim { nodes, now: names.clone(), flushed: names, clock: self.clock, ..Sim::default() }
    }
}

impl Fs for Sim {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>> {
        Ok(self.now.files.get(path).map(|i| self.nodes[*i].now.clone()))
    }
    fn stamp(&self, path: &str) -> Result<Option<Stamp>> {
        Ok(self.now.files.get(path).map(|i| {
            let n = &self.nodes[*i];
            Stamp(n.now.len() as u64, Some(UNIX_EPOCH + Duration::from_secs(n.changed)))
        }))
    }
    fn list(&self, dir: &str) -> Result<Vec<String>> {
        Ok(self.now.files.keys().filter(|p| p.starts_with(&format!("{dir}/"))).cloned().collect())
    }
    fn has_dir(&self, path: &str) -> bool {
        path.is_empty() || self.now.dirs.contains(path)
    }
    fn write(&mut self, path: &str, data: &[u8]) -> Result<()> {
        assert!(self.has_dir(parent(path)), "no folder for {path}");
        self.writable(path)?;
        let done = self.step();
        let data = if done.is_err() { &data[..data.len() / 2] } else { data };
        self.clock += 1;
        if let Some(i) = self.now.files.get(path) {
            self.nodes[*i].now = data.to_vec();
            self.nodes[*i].changed = self.clock;
        } else {
            self.nodes.push(Node { now: data.to_vec(), flushed: None, changed: self.clock });
            self.change(Op::Link(path.into(), self.nodes.len() - 1));
        }
        done
    }
    fn sync(&mut self, path: &str) -> Result<()> {
        self.step()?;
        let kind = if path.contains("journal") { Flush::Journal } else { Flush::NewFile };
        if self.skip != Some(kind) {
            let node = &mut self.nodes[self.now.files[path]];
            node.flushed = Some(node.now.clone());
        }
        Ok(())
    }
    fn sync_dir(&mut self, path: &str) -> Result<()> {
        self.step()?;
        let kind = match (path, self.now.files.contains_key(JOURNAL)) {
            (SAVE_DIR, false) => Flush::NewNames,
            (SAVE_DIR, true) => Flush::Commit,
            ("", false) => Flush::SaveFolder,
            (_, false) => Flush::NewFolder,
            (_, true) => Flush::Moves,
        };
        if self.skip == Some(kind) {
            return Ok(());
        }
        let here = |op: &Op| match op {
            Op::Link(p, _) | Op::Unlink(p) | Op::MakeDir(p) | Op::RemoveDir(p) => parent(p) == path,
            Op::Move(a, b) | Op::MoveDir(a, b) => parent(a) == path || parent(b) == path,
        };
        let (done, rest): (Vec<_>, Vec<_>) = std::mem::take(&mut self.pending).into_iter().partition(here);
        done.iter().for_each(|op| self.flushed.run(op));
        self.pending = rest;
        Ok(())
    }
    fn rename(&mut self, from: &str, to: &str) -> Result<()> {
        self.writable(from)?;
        self.writable(to)?;
        self.step()?;
        assert!(self.now.files.contains_key(from) && self.has_dir(parent(to)));
        self.change(Op::Move(from.into(), to.into()));
        Ok(())
    }
    fn rename_dir(&mut self, from: &str, to: &str) -> Result<()> {
        self.writable(from)?;
        self.writable(to)?;
        self.step()?;
        assert!(self.now.dirs.contains(from) && self.has_dir(parent(to)));
        if self.now.dirs.contains(to) {
            return Err(Error::other("already there"));
        }
        // A permission belongs to the folder, so it goes with it.
        if self.locked.as_deref() == Some(from) {
            self.locked = Some(to.into());
        }
        self.change(Op::MoveDir(from.into(), to.into()));
        Ok(())
    }
    fn remove(&mut self, path: &str) -> Result<()> {
        self.writable(path)?;
        self.step()?;
        assert!(self.now.files.contains_key(path));
        self.change(Op::Unlink(path.into()));
        Ok(())
    }
    fn make_dir(&mut self, path: &str) -> Result<()> {
        self.writable(path)?;
        self.step()?;
        self.change(Op::MakeDir(path.into()));
        Ok(())
    }
    fn remove_empty_dir(&mut self, path: &str) -> Result<()> {
        self.writable(path)?;
        self.step()?;
        let inside = format!("{path}/");
        if self.now.files.keys().chain(&self.now.dirs).any(|p| p.starts_with(&inside)) {
            return Err(Error::other("not empty"));
        }
        self.change(Op::RemoveDir(path.into()));
        Ok(())
    }
}
