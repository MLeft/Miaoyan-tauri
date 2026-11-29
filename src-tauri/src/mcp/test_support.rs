use std::path::{Path, PathBuf};

pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        let path = std::env::temp_dir().join(format!("miaoyan-mcp-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn config_with_library(library: &Path, extras: &[PathBuf]) -> crate::models::AppConfig {
    let mut config = crate::models::AppConfig::default();
    config.storage_path = library.display().to_string();
    config.extra_folders = extras.iter().map(|path| path.display().to_string()).collect();
    config
}