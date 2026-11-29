//! Batch import of Markdown files and folders. Copies bytes; never overwrites.

use serde::Serialize;
use std::{fs, path::{Path, PathBuf}};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct ImportIssue { pub path: String, pub message: String }

#[derive(Debug, Clone, Serialize, Default)]
pub struct ImportReport {
    pub imported: Vec<String>,
    pub skipped: Vec<String>,
    pub errors: Vec<ImportIssue>,
}

fn markdown(path: &Path) -> bool {
    path.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| {
        matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown" | "txt")
    })
}

fn split_name(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(index) if index > 0 => (&name[..index], &name[index..]),
        _ => (name, ""),
    }
}

fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() { return candidate; }
    let (stem, ext) = split_name(name);
    for index in 2..10_000 {
        let candidate = dir.join(format!("{stem} ({index}){ext}"));
        if !candidate.exists() { return candidate; }
    }
    dir.join(format!("{stem} ({}){ext}", uuid::Uuid::new_v4()))
}

fn copy_file(source: &Path, target: &Path) -> Result<(), String> {
    if target.exists() { return Err(format!("Refusing to overwrite {}", target.display())); }
    fs::copy(source, target).map(|_| ()).map_err(|error| error.to_string())
}

/// Import files (Markdown only) and folders (all regular files, preserving the
/// folder tree) beneath `target_dir`.
pub fn import_markdown(target_dir: &Path, sources: &[String]) -> Result<ImportReport, String> {
    if !target_dir.is_dir() { return Err(format!("Target folder is not available: {}", target_dir.display())); }
    let mut report = ImportReport::default();

    for raw in sources {
        let source = PathBuf::from(raw);
        if !source.exists() {
            report.errors.push(ImportIssue { path: raw.clone(), message: "Source does not exist".into() });
            continue;
        }
        if source.is_file() {
            if !markdown(&source) {
                report.skipped.push(raw.clone());
                continue;
            }
            let name = source.file_name().and_then(|name| name.to_str()).unwrap_or("note.md");
            let target = unique_path(target_dir, name);
            match copy_file(&source, &target) {
                Ok(()) => report.imported.push(target.to_string_lossy().into_owned()),
                Err(message) => report.errors.push(ImportIssue { path: raw.clone(), message }),
            }
            continue;
        }

        // Folder import: a unique top-level folder keeps sibling imports and
        // the user's own folders intact.
        let base = source.file_name().and_then(|name| name.to_str()).unwrap_or("Imported");
        let root = unique_path(target_dir, base);
        if let Err(error) = fs::create_dir(&root) {
            report.errors.push(ImportIssue { path: raw.clone(), message: error.to_string() });
            continue;
        }
        let mut copied_any = false;
        for entry in WalkDir::new(&source).follow_links(false).into_iter().filter_map(Result::ok) {
            if !entry.file_type().is_file() { continue; }
            let relative = match entry.path().strip_prefix(&source) {
                Ok(relative) => relative,
                Err(_) => continue,
            };
            let target = root.join(relative);
            if let Some(parent) = target.parent() {
                if let Err(error) = fs::create_dir_all(parent) {
                    report.errors.push(ImportIssue { path: entry.path().display().to_string(), message: error.to_string() });
                    continue;
                }
            }
            if let Err(message) = copy_file(entry.path(), &target) {
                report.errors.push(ImportIssue { path: entry.path().display().to_string(), message });
            } else if markdown(&target) {
                report.imported.push(target.to_string_lossy().into_owned());
                copied_any = true;
            }
        }
        if !copied_any {
            let _ = fs::remove_dir_all(&root);
            report.skipped.push(raw.clone());
        }
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("miaoyan-import-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(root.join("source/sub")).unwrap();
            fs::create_dir_all(root.join("target")).unwrap();
            fs::write(root.join("source/a.md"), "# A").unwrap();
            fs::write(root.join("source/sub/b.markdown"), "# B").unwrap();
            fs::write(root.join("source/cover.png"), b"png").unwrap();
            Self(root)
        }
    }
    impl Drop for Fixture { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    #[test]
    fn imports_a_folder_tree_and_counts_markdown() {
        let f = Fixture::new();
        let report = import_markdown(&f.0.join("target"), &[f.0.join("source").to_string_lossy().into_owned()]).unwrap();
        assert_eq!(report.imported.len(), 2);
        assert!(f.0.join("target/source/a.md").exists());
        assert!(f.0.join("target/source/sub/b.markdown").exists());
        assert!(f.0.join("target/source/cover.png").exists());
    }

    #[test]
    fn duplicate_file_names_are_numbered_not_overwritten() {
        let f = Fixture::new();
        let source = f.0.join("source/a.md").to_string_lossy().into_owned();
        let first = import_markdown(&f.0.join("target"), &[source.clone()]).unwrap();
        let second = import_markdown(&f.0.join("target"), &[source]).unwrap();
        assert_eq!(first.imported.len(), 1);
        assert_eq!(second.imported.len(), 1);
        assert!(f.0.join("target/a.md").exists());
        assert!(f.0.join("target/a (2).md").exists());
    }

    #[test]
    fn unsupported_files_are_skipped_without_copying() {
        let f = Fixture::new();
        let report = import_markdown(&f.0.join("target"), &[f.0.join("source/cover.png").to_string_lossy().into_owned()]).unwrap();
        assert_eq!(report.imported.len(), 0);
        assert_eq!(report.skipped.len(), 1);
        assert!(!f.0.join("target/cover.png").exists());
    }
}
