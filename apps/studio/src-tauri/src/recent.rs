//! The projects opened lately, kept in the app's settings folder.
use std::fs;
use std::path::{Path, PathBuf};

const KEEP: usize = 12;

pub struct Recent {
    file: PathBuf,
}

impl Recent {
    pub fn new(config_dir: &Path) -> Self {
        Recent { file: config_dir.join("recent-projects.json") }
    }

    /// Newest first. A missing or damaged list counts as empty.
    pub fn list(&self) -> Vec<PathBuf> {
        fs::read(&self.file).ok().and_then(|d| serde_json::from_slice(&d).ok()).unwrap_or_default()
    }

    pub fn add(&self, path: &Path) -> Result<(), String> {
        let mut all = self.list();
        all.retain(|p| p != path);
        all.insert(0, path.into());
        all.truncate(KEEP);
        self.store(&all)
    }

    pub fn forget(&self, path: &Path) -> Result<(), String> {
        let mut all = self.list();
        all.retain(|p| p != path);
        self.store(&all)
    }

    fn store(&self, all: &[PathBuf]) -> Result<(), String> {
        let write = || {
            fs::create_dir_all(self.file.parent().expect("the list is in a folder"))?;
            let new = self.file.with_extension("new");
            fs::write(&new, serde_json::to_vec_pretty(all)?)?;
            fs::rename(new, &self.file)
        };
        write().map_err(|e| format!("Could not update the list of recent projects. {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn newest_first_without_repeats() {
        let dir = std::env::temp_dir().join(format!("kinda-sketchy-recent-{}", std::process::id()));
        let recent = Recent::new(&dir);
        assert!(recent.list().is_empty());
        for n in 0..KEEP + 3 {
            recent.add(Path::new(&format!("/p/{n}"))).unwrap();
        }
        recent.add(Path::new("/p/9")).unwrap();
        recent.forget(Path::new("/p/10")).unwrap();
        let list = recent.list();
        assert_eq!(list[..2], [PathBuf::from("/p/9"), PathBuf::from(format!("/p/{}", KEEP + 2))]);
        assert_eq!(list.len(), KEEP - 1);
        fs::write(dir.join("recent-projects.json"), "nonsense").unwrap();
        assert!(recent.list().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
