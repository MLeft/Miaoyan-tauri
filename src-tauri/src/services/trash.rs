//! Lightweight in-app note trash. Deleted notes keep a snapshot in the config
//! directory so an accidental delete can be undone without relying on the OS
//! recycle bin. Folder deletes continue to use the OS trash.

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf}};
use uuid::Uuid;

const MAX_ENTRIES: usize = 50;
const MAX_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrashEntry {
    pub id: String,
    pub title: String,
    pub original_path: String,
    pub deleted_at: String,
    pub bytes: u64,
    #[serde(default)]
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrashMeta {
    pub id: String,
    pub title: String,
    pub original_path: String,
    pub deleted_at: String,
    pub bytes: u64,
}

impl From<&TrashEntry> for TrashMeta {
    fn from(entry: &TrashEntry) -> Self {
        Self { id: entry.id.clone(), title: entry.title.clone(), original_path: entry.original_path.clone(), deleted_at: entry.deleted_at.clone(), bytes: entry.bytes }
    }
}

pub struct TrashStore { dir: PathBuf }
impl TrashStore {
    pub fn new(dir: PathBuf) -> Self { Self { dir } }
    pub fn default_store() -> Self { Self::new(super::storage::get_config_dir().join("trash")) }

    fn entry_path(&self, id: &str) -> PathBuf { self.dir.join(format!("{id}.json")) }

    fn entries(&self) -> Vec<TrashEntry> {
        let mut entries: Vec<TrashEntry> = fs::read_dir(&self.dir).into_iter().flatten().flatten()
            .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "json"))
            .filter_map(|entry| fs::read(entry.path()).ok())
            .filter_map(|bytes| serde_json::from_slice::<TrashEntry>(&bytes).ok())
            .collect();
        entries.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
        entries
    }

    pub fn list(&self) -> Vec<TrashMeta> { self.entries().iter().map(TrashMeta::from).collect() }

    pub fn capture(&self, path: &Path) -> Result<Option<TrashMeta>, String> {
        if !path.is_file() { return Ok(None); }
        let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
        if metadata.len() > MAX_BYTES { return Ok(None); }
        let bytes = fs::read(path).map_err(|error| error.to_string())?;
        let entry = TrashEntry {
            id: Uuid::new_v4().to_string(),
            title: path.file_name().and_then(|name| name.to_str()).unwrap_or("Note").to_string(),
            original_path: path.to_string_lossy().into_owned(),
            deleted_at: chrono::Utc::now().to_rfc3339(),
            bytes: bytes.len() as u64,
            content: STANDARD.encode(bytes),
        };
        fs::create_dir_all(&self.dir).map_err(|error| error.to_string())?;
        let body = serde_json::to_vec(&entry).map_err(|error| error.to_string())?;
        super::storage::write_atomic(&self.entry_path(&entry.id), &body).map_err(|error| error.to_string())?;
        let mut entries = self.entries();
        while entries.len() > MAX_ENTRIES {
            if let Some(oldest) = entries.pop() { let _ = fs::remove_file(self.entry_path(&oldest.id)); }
        }
        Ok(Some(TrashMeta::from(&entry)))
    }

    pub fn restore(&self, id: &str) -> Result<String, String> {
        let entry: TrashEntry = serde_json::from_slice(&fs::read(self.entry_path(id)).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
        let target = PathBuf::from(&entry.original_path);
        if target.exists() { return Err(format!("Cannot restore: {} already exists", target.display())); }
        if let Some(parent) = target.parent() { fs::create_dir_all(parent).map_err(|error| error.to_string())?; }
        let bytes = STANDARD.decode(&entry.content).map_err(|error| error.to_string())?;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&target).map_err(|error| error.to_string())?;
        file.write_all(&bytes).map_err(|error| error.to_string())?;
        fs::remove_file(self.entry_path(id)).map_err(|error| error.to_string())?;
        Ok(target.to_string_lossy().into_owned())
    }

    pub fn empty(&self) -> Result<usize, String> {
        let mut removed = 0;
        for entry in self.entries() {
            fs::remove_file(self.entry_path(&entry.id)).map_err(|error| error.to_string())?;
            removed += 1;
        }
        Ok(removed)
    }

    pub fn discard(&self, id: &str) { let _ = fs::remove_file(self.entry_path(id)); }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn captures_lists_restores_and_empties_notes() {
        let root = std::env::temp_dir().join(format!("miaoyan-trash-{}", Uuid::new_v4()));
        fs::create_dir_all(root.join("library")).unwrap();
        let note = root.join("library/note.md");
        fs::write(&note, "# hello").unwrap();
        let store = TrashStore::new(root.join("trash"));
        let entry = store.capture(&note).unwrap().unwrap();
        fs::remove_file(&note).unwrap();
        assert_eq!(store.list().len(), 1);
        assert_eq!(store.restore(&entry.id).unwrap(), note.to_string_lossy());
        assert_eq!(fs::read_to_string(&note).unwrap(), "# hello");
        assert!(store.list().is_empty());
        let entry = store.capture(&note).unwrap().unwrap();
        assert_eq!(store.empty().unwrap(), 1);
        assert!(store.list().is_empty());
        assert!(!store.entry_path(&entry.id).exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_to_restore_over_an_existing_file() {
        let root = std::env::temp_dir().join(format!("miaoyan-trash-{}", Uuid::new_v4()));
        fs::create_dir_all(root.join("library")).unwrap();
        let note = root.join("library/note.md");
        fs::write(&note, "old").unwrap();
        let store = TrashStore::new(root.join("trash"));
        let entry = store.capture(&note).unwrap().unwrap();
        assert!(store.restore(&entry.id).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
