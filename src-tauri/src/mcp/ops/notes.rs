use std::path::{Path, PathBuf};

use serde_json::json;
use walkdir::WalkDir;

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::{scoped, McpContext};
use crate::services::storage;

const NOTE_EXTENSIONS: [&str; 3] = ["md", "markdown", "txt"];

fn is_note(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| NOTE_EXTENSIONS.iter().any(|known| ext.eq_ignore_ascii_case(known)))
        .unwrap_or(false)
}

fn is_hidden(entry: &walkdir::DirEntry) -> bool {
    entry.file_name().to_string_lossy().starts_with('.')
}

fn scoped_note(ctx: &McpContext, input: &str) -> Result<PathBuf, ToolError> {
    let config = ctx.config()?;
    scoped::resolve(input, &config).map_err(|error| ToolError::new("OutOfScope", error))
}

fn guard_supported(path: &Path) -> Result<(), ToolError> {
    if storage::is_pdf_file(path) {
        return Err(ToolError::new("UnsupportedDocument", "PDF files are preview-only and cannot be read or edited through MCP"));
    }
    Ok(())
}

fn path_text(path: &Path) -> String {
    scoped::clean(path).display().to_string()
}

pub fn library_info(ctx: &McpContext) -> ToolResult {
    let config = ctx.config()?;
    let roots = scoped::roots(&config);
    let mut note_count = 0usize;
    for root in &roots {
        note_count += WalkDir::new(root)
            .into_iter()
            .filter_entry(|entry| entry.depth() == 0 || !is_hidden(entry))
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file() && is_note(entry.path()))
            .count();
    }
    Ok(json!({
        "storage_path": config.storage_path,
        "extra_folders": config.extra_folders,
        "roots": roots.iter().map(|root| path_text(root)).collect::<Vec<_>>(),
        "note_count": note_count,
    }))
}

pub fn list(ctx: &McpContext, folder: Option<&str>, recursive: bool, limit: usize) -> ToolResult {
    let config = ctx.config()?;
    let folder = match folder {
        Some(folder) => scoped::resolve(folder, &config).map_err(|error| ToolError::new("OutOfScope", error))?,
        None => scoped::roots(&config)
            .into_iter()
            .next()
            .ok_or_else(|| ToolError::new("ConfigUnavailable", "library roots are unavailable"))?,
    };
    let depth = if recursive { usize::MAX } else { 1 };
    let mut entries = Vec::new();
    for entry in WalkDir::new(&folder)
        .min_depth(1)
        .max_depth(depth)
        .into_iter()
        .filter_entry(|entry| entry.depth() == 0 || !is_hidden(entry))
        .filter_map(Result::ok)
    {
        let path = entry.path();
        if entry.file_type().is_dir() {
            entries.push(json!({ "kind": "folder", "path": path_text(path) }));
        } else if entry.file_type().is_file() && is_note(path) {
            let metadata = entry.metadata().ok();
            let modified = metadata
                .as_ref()
                .and_then(|meta| meta.modified().ok())
                .map(|time| chrono::DateTime::<chrono::Utc>::from(time).to_rfc3339());
            let size = metadata.map(|meta| meta.len());
            entries.push(json!({
                "kind": "note",
                "path": path_text(path),
                "title": path.file_stem().unwrap_or_default().to_string_lossy(),
                "size": size,
                "modified_at": modified,
            }));
        }
    }
    entries.sort_by(|left, right| {
        let left_key = (left["kind"].as_str().unwrap_or(""), left["path"].as_str().unwrap_or(""));
        let right_key = (right["kind"].as_str().unwrap_or(""), right["path"].as_str().unwrap_or(""));
        left_key.cmp(&right_key)
    });
    let total = entries.len();
    let truncated = total > limit;
    entries.truncate(limit);
    Ok(json!({ "entries": entries, "truncated": truncated }))
}

pub fn read(ctx: &McpContext, path: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let mut document = ctx.persistence.read_document(&path)?;
    document.id = path_text(&path);
    Ok(serde_json::to_value(document).map_err(|error| ToolError::new("Internal", error.to_string()))?)
}

pub fn create(ctx: &McpContext, folder: &str, title: &str, content: Option<&str>) -> ToolResult {
    let folder = scoped_note(ctx, folder)?;
    let mut outcome = ctx.persistence.create_note(&folder, title)?;
    let snapshot = outcome
        .snapshot
        .take()
        .ok_or_else(|| ToolError::new("Internal", "create returned no snapshot"))?;
    let path = PathBuf::from(&outcome.path);
    let mut disk_version = snapshot.disk_version;
    if let Some(text) = content {
        if !text.is_empty() {
            disk_version = ctx.persistence.write_document(&path, text.as_bytes(), &disk_version)?;
        }
    }
    Ok(json!({
        "path": path_text(&path),
        "disk_version": disk_version,
        "warnings": outcome.warnings,
    }))
}

pub fn write(ctx: &McpContext, path: &str, content: &str, expected_version: &str) -> ToolResult {
    if expected_version.trim().is_empty() {
        return Err(ToolError::new("InvalidArgument", "expected_version is required; call note_read first"));
    }
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let disk_version = ctx.persistence.write_document(&path, content.as_bytes(), expected_version)?;
    Ok(json!({ "path": path_text(&path), "disk_version": disk_version }))
}

pub fn edit(ctx: &McpContext, path: &str, old_text: &str, new_text: &str, replace_all: bool) -> ToolResult {
    if old_text.is_empty() {
        return Err(ToolError::new("InvalidArgument", "old_text must not be empty"));
    }
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let document = ctx.persistence.read_document(&path)?;
    let occurrences = document.content.matches(old_text).count();
    if occurrences == 0 {
        return Err(ToolError::new("InvalidArgument", "old_text not found in the note"));
    }
    if !replace_all && occurrences > 1 {
        return Err(ToolError::new(
            "InvalidArgument",
            format!("old_text matched {occurrences} times; pass replace_all=true or use a longer unique snippet"),
        ));
    }
    let next = if replace_all {
        document.content.replace(old_text, new_text)
    } else {
        document.content.replacen(old_text, new_text, 1)
    };
    let disk_version = ctx.persistence.write_document(&path, next.as_bytes(), &document.disk_version)?;
    Ok(json!({
        "path": path_text(&path),
        "disk_version": disk_version,
        "replacements": if replace_all { occurrences } else { 1 },
    }))
}

pub fn append(ctx: &McpContext, path: &str, text: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let document = ctx.persistence.read_document(&path)?;
    let mut next = document.content;
    if !text.is_empty() {
        if !next.is_empty() && !next.ends_with('\n') {
            next.push('\n');
        }
        next.push_str(text);
    }
    let disk_version = ctx.persistence.write_document(&path, next.as_bytes(), &document.disk_version)?;
    Ok(json!({ "path": path_text(&path), "disk_version": disk_version }))
}

pub fn move_note(ctx: &McpContext, path: &str, target_folder: &str, allow_warnings: bool) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let target = scoped_note(ctx, target_folder)?;
    if !target.is_dir() {
        return Err(ToolError::new("InvalidArgument", format!("target folder does not exist: {}", target.display())));
    }
    let outcome = ctx.persistence.move_note(&path, &target, allow_warnings)?;
    Ok(json!({ "path": path_text(Path::new(&outcome.path)), "warnings": outcome.warnings }))
}

pub fn rename(ctx: &McpContext, path: &str, new_title: &str, allow_warnings: bool) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let outcome = ctx.persistence.rename(&path, new_title, allow_warnings)?;
    Ok(json!({ "path": path_text(Path::new(&outcome.path)), "warnings": outcome.warnings }))
}

pub fn delete(ctx: &McpContext, path: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let metadata = std::fs::metadata(&path)
        .map_err(|error| ToolError::new("NotFound", format!("note is not readable: {error}")))?;
    if !metadata.is_file() {
        return Err(ToolError::new("InvalidArgument", "note_delete only accepts files; manage folders in the app"));
    }
    let store = ctx.trash();
    let captured = store
        .capture(&path)
        .map_err(|error| ToolError::new("TrashUnavailable", error))?
        .ok_or_else(|| ToolError::new("TrashUnavailable", "note is too large for the app trash; delete it in the app"))?;
    match ctx.persistence.delete(&path) {
        Ok(outcome) => Ok(json!({
            "path": path_text(&path),
            "trashed": true,
            "trash_id": captured.id,
            "warnings": outcome.warnings,
        })),
        Err(error) => {
            store.discard(&captured.id);
            Err(error.into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn create_read_edit_append_write_move_rename_delete_roundtrip() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "first", Some("hello")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        assert!(read(&context, &path).unwrap()["content"].as_str().unwrap().contains("hello"));

        let edited = edit(&context, &path, "hello", "world", false).unwrap();
        assert_eq!(edited["replacements"], 1);
        let appended = append(&context, &path, "tail").unwrap();
        assert!(appended["disk_version"].is_string());

        let document = read(&context, &path).unwrap();
        let version = document["disk_version"].as_str().unwrap().to_string();
        let written = write(&context, &path, "final", &version).unwrap();
        assert!(written["disk_version"].as_str().unwrap() != version);

        let sub = library.join("sub");
        std::fs::create_dir_all(&sub).unwrap();
        let moved = move_note(&context, &path, sub.to_string_lossy().as_ref(), false).unwrap();
        let moved_path = moved["path"].as_str().unwrap().to_string();
        assert!(moved_path.contains("sub"));
        let renamed = rename(&context, &moved_path, "renamed", false).unwrap();
        assert!(renamed["path"].as_str().unwrap().ends_with("renamed.md"));

        let deleted = delete(&context, renamed["path"].as_str().unwrap()).unwrap();
        assert_eq!(deleted["trashed"], true);
        assert!(read(&context, renamed["path"].as_str().unwrap()).is_err());
    }

    #[test]
    fn stale_versions_are_rejected_without_writing() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "conflict", Some("one")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        let version = context.persistence.read_document(std::path::Path::new(&path)).unwrap().disk_version;
        context.persistence.write_document(std::path::Path::new(&path), b"two", &version).unwrap();
        let error = write(&context, &path, "three", &version).unwrap_err();
        assert_eq!(error.code, "VersionConflict");
        assert_eq!(context.persistence.read_document(std::path::Path::new(&path)).unwrap().content, "two");
    }

    #[test]
    fn edit_requires_unique_match_unless_replace_all() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "dup", Some("aa aa")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        let error = edit(&context, &path, "aa", "bb", false).unwrap_err();
        assert_eq!(error.code, "InvalidArgument");
        assert!(error.message.contains("2"));
        let replaced = edit(&context, &path, "aa", "bb", true).unwrap();
        assert_eq!(replaced["replacements"], 2);
    }

    #[test]
    fn pdf_and_out_of_scope_are_rejected() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let pdf = library.join("doc.pdf");
        std::fs::write(&pdf, b"%PDF-1.7").unwrap();
        assert_eq!(read(&context, pdf.to_string_lossy().as_ref()).unwrap_err().code, "UnsupportedDocument");
        assert_eq!(read(&context, dir.path().join("outside.md").to_string_lossy().as_ref()).unwrap_err().code, "OutOfScope");
    }

    #[test]
    fn list_is_bounded_and_skips_hidden_folders() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        std::fs::create_dir_all(library.join(".secret")).unwrap();
        std::fs::write(library.join(".secret/hidden.md"), "x").unwrap();
        std::fs::write(library.join("visible.md"), "x").unwrap();
        let listed = list(&context, None, true, 10).unwrap();
        let paths = serde_json::to_string(&listed["entries"]).unwrap();
        assert!(paths.contains("visible.md"));
        assert!(!paths.contains("hidden.md"));
    }

    #[test]
    fn delete_rejects_directories_and_move_rejects_missing_folders() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let folder = library.join("keep");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("a.md"), "x").unwrap();
        assert_eq!(delete(&context, folder.to_string_lossy().as_ref()).unwrap_err().code, "InvalidArgument");
        assert!(folder.join("a.md").exists());
        let note = folder.join("a.md");
        let error = move_note(&context, note.to_string_lossy().as_ref(), library.join("missing").to_string_lossy().as_ref(), false).unwrap_err();
        assert_eq!(error.code, "InvalidArgument");
    }
}
