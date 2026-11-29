use std::path::Path;

use serde_json::{json, Value};

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::{scoped, McpContext};
use crate::services::search::{search as run_search, SearchState};
use crate::services::storage;

fn snippet(path: &Path, query: &str) -> Option<String> {
    if storage::is_pdf_file(path) {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    if bytes.len() > 2_000_000 {
        return None;
    }
    let text = String::from_utf8_lossy(&bytes);
    let haystack: Vec<char> = text.chars().collect();
    let needle: Vec<char> = query.trim().chars().collect();
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    let index = haystack.windows(needle.len()).position(|window| {
        window
            .iter()
            .zip(needle.iter())
            .all(|(left, right)| left.eq_ignore_ascii_case(right) || left.to_lowercase().eq(right.to_lowercase()))
    })?;
    let start = index.saturating_sub(40);
    let end = (index + needle.len() + 40).min(haystack.len());
    let body: String = haystack[start..end].iter().collect();
    let mut snippet = body.split_whitespace().collect::<Vec<_>>().join(" ");
    if start > 0 {
        snippet.insert(0, '…');
    }
    if end < haystack.len() {
        snippet.push('…');
    }
    Some(snippet)
}

pub fn search(ctx: &McpContext, query: &str, folder: Option<&str>, limit: usize) -> ToolResult {
    if query.trim().is_empty() {
        return Err(ToolError::new("InvalidArgument", "query must not be empty"));
    }
    let config = ctx.config()?;
    let roots = match folder {
        Some(folder) => vec![scoped::resolve(folder, &config).map_err(|error| ToolError::new("OutOfScope", error))?],
        None => scoped::roots(&config),
    };
    if roots.is_empty() {
        return Err(ToolError::new("ConfigUnavailable", "library roots are unavailable"));
    }
    let state = SearchState::default();
    let session = state.open("mcp");
    let run = state
        .begin("mcp", &session, 0)
        .ok_or_else(|| ToolError::new("Internal", "search session is unavailable"))?;
    let mut notes = run_search(&roots, query, &run);
    drop(run);
    let total = notes.len();
    notes.truncate(limit);
    let results: Vec<Value> = notes
        .into_iter()
        .map(|note| {
            let path = scoped::clean(Path::new(&note.path));
            json!({
                "title": note.title,
                "path": path.display().to_string(),
                "modified_at": note.modified_at.to_rfc3339(),
                "snippet": snippet(&path, query),
            })
        })
        .collect();
    Ok(json!({ "results": results, "truncated": total > limit }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn finds_titles_and_content_with_snippet() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        std::fs::write(library.join("alpha.md"), "# Alpha\n\nproject alpha hits here\n").unwrap();
        std::fs::write(library.join("other.md"), "nothing relevant\n").unwrap();
        let found = search(&context, "alpha", None, 10).unwrap();
        let results = found["results"].as_array().unwrap();
        assert_eq!(results.len(), 1);
        assert!(results[0]["snippet"].as_str().unwrap().contains("alpha"));
    }

    #[test]
    fn folder_filter_limits_scope_and_limit_is_enforced() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let extra = library.join("extra");
        std::fs::create_dir_all(&extra).unwrap();
        std::fs::write(library.join("one.md"), "needle\n").unwrap();
        std::fs::write(extra.join("two.md"), "needle\n").unwrap();
        let scoped = search(&context, "needle", Some(extra.to_string_lossy().as_ref()), 10).unwrap();
        assert_eq!(scoped["results"].as_array().unwrap().len(), 1);
        let limited = search(&context, "needle", None, 1).unwrap();
        assert_eq!(limited["results"].as_array().unwrap().len(), 1);
        assert_eq!(limited["truncated"], true);
    }
}