//! Find files in a library's i/ and files/ folders that no Markdown note links.

use serde::Serialize;
use std::{fs, path::{Path, PathBuf}, time::{Duration, SystemTime}};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct UnusedAttachment {
    pub path: String,
    pub relative: String,
    pub bytes: u64,
    pub modified: u64,
}

fn normalized(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").to_lowercase()
}

fn referenced_paths(root: &Path) -> std::collections::HashSet<String> {
    let link = regex::Regex::new(r#"!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?"#).expect("link regex");
    let html = regex::Regex::new(r#"(?:src|href|poster)\s*=\s*["']([^"']+)["']"#).expect("html regex");
    let mut set = std::collections::HashSet::new();
    for entry in WalkDir::new(root).follow_links(false).into_iter().filter_map(Result::ok) {
        if !entry.file_type().is_file() { continue; }
        let path = entry.path();
        let ext = path.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
        if !matches!(ext.as_str(), "md" | "markdown") { continue; }
        let text = match fs::read_to_string(path) { Ok(text) => text, Err(_) => continue };
        let dir = path.parent().unwrap_or(root);
        for capture in link.captures_iter(&text).chain(html.captures_iter(&text)) {
            let url = capture.get(1).map(|value| value.as_str()).unwrap_or("");
            if url.starts_with('#') || url.contains("://") || url.starts_with("data:") || url.starts_with("asset:") { continue; }
            let clean = url.split(['?', '#']).next().unwrap_or(url);
            let decoded = percent_decode(clean);
            let resolved = if decoded.starts_with('/') { root.join(decoded.trim_start_matches('/')) } else { dir.join(decoded) };
            set.insert(normalized(&resolved));
        }
    }
    set
}

fn percent_decode(value: &str) -> String {
    let mut bytes = Vec::with_capacity(value.len());
    let raw = value.as_bytes();
    let mut index = 0;
    while index < raw.len() {
        if raw[index] == b'%' && index + 2 < raw.len() {
            if let Ok(byte) = u8::from_str_radix(&value[index + 1..index + 3], 16) { bytes.push(byte); index += 3; continue; }
        }
        bytes.push(raw[index]);
        index += 1;
    }
    String::from_utf8(bytes).unwrap_or_else(|_| value.to_string())
}

fn asset_file(path: &Path) -> bool {
    path.parent().and_then(|parent| parent.file_name()).and_then(|name| name.to_str())
        .is_some_and(|name| matches!(name.to_ascii_lowercase().as_str(), "i" | "files"))
}

pub fn scan(root: &Path) -> Result<Vec<UnusedAttachment>, String> {
    if !root.is_dir() { return Err(format!("Library not available: {}", root.display())); }
    let referenced = referenced_paths(root);
    let now = SystemTime::now();
    let mut unused = Vec::new();
    for entry in WalkDir::new(root).follow_links(false).into_iter().filter_map(Result::ok) {
        if !entry.file_type().is_file() || !asset_file(entry.path()) { continue; }
        let path = entry.path();
        if referenced.contains(&normalized(path)) { continue; }
        let metadata = match fs::metadata(path) { Ok(value) => value, Err(_) => continue };
        let modified = metadata.modified().ok();
        // A file written moments ago may still be waiting for its note to save.
        if modified.is_some_and(|time| now.duration_since(time).unwrap_or(Duration::ZERO) < Duration::from_secs(3600)) { continue; }
        let relative = path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/");
        unused.push(UnusedAttachment {
            path: path.to_string_lossy().into_owned(),
            relative,
            bytes: metadata.len(),
            modified: modified.and_then(|time| time.duration_since(SystemTime::UNIX_EPOCH).ok()).map(|value| value.as_secs()).unwrap_or(0),
        });
    }
    unused.sort_by(|a, b| a.relative.cmp(&b.relative));
    Ok(unused)
}

/// Re-scans before deleting so a path can never be removed after it became
/// referenced. Moves files to the OS recycle bin.
pub fn trash_unused(root: &Path, paths: &[String]) -> Result<usize, String> {
    let current = scan(root)?;
    let allowed: std::collections::HashSet<String> = current.into_iter().map(|item| item.path).collect();
    let mut removed = 0;
    for path in paths {
        if !allowed.contains(path) { continue; }
        let path_ref = std::path::Path::new(path);
        if !path_ref.starts_with(root) || !asset_file(path_ref) { continue; }
        trash::delete(path_ref).map_err(|error| error.to_string())?;
        removed += 1;
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_only_unreferenced_old_assets() {
        let root = std::env::temp_dir().join(format!("miaoyan-clean-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("notes/i")).unwrap();
        fs::create_dir_all(root.join("notes/files")).unwrap();
        fs::write(root.join("notes/a.md"), "![x](i/used.png)\n[pdf](files/doc.pdf)").unwrap();
        fs::write(root.join("notes/i/used.png"), b"used").unwrap();
        fs::write(root.join("notes/i/orphan.png"), b"orphan").unwrap();
        fs::write(root.join("notes/files/doc.pdf"), b"doc").unwrap();
        let old = SystemTime::now() - Duration::from_secs(7200);
        for name in ["notes/i/orphan.png", "notes/i/used.png"] {
            fs::File::options().write(true).open(root.join(name)).unwrap().set_modified(old).unwrap();
        }
        let found = scan(&root).unwrap();
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].relative.ends_with("notes/i/orphan.png"));
        assert!(scan(&root).is_ok());
        let _ = fs::remove_dir_all(&root);
    }
}
