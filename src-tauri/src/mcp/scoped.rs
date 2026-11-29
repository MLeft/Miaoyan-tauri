use std::path::{Component, Path, PathBuf};

use crate::models::AppConfig;

pub fn clean(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let text = path.to_string_lossy();
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path.to_path_buf()
}

fn lexical(path: &Path) -> PathBuf {
    let mut output = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                output.pop();
            }
            Component::CurDir => {}
            other => output.push(other.as_os_str()),
        }
    }
    output
}

fn canonical_allow_missing(path: &Path) -> std::io::Result<PathBuf> {
    let mut existing = path.to_path_buf();
    let mut suffix = Vec::new();
    while !existing.exists() {
        let name = existing
            .file_name()
            .map(|name| name.to_owned())
            .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "path has no parent"))?;
        suffix.push(name);
        existing = existing
            .parent()
            .map(|parent| parent.to_path_buf())
            .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "path has no root"))?;
    }
    let mut result = std::fs::canonicalize(existing)?;
    for name in suffix.into_iter().rev() {
        result.push(name);
    }
    Ok(result)
}

pub fn roots(config: &AppConfig) -> Vec<PathBuf> {
    std::iter::once(config.storage_path.clone())
        .chain(config.extra_folders.clone())
        .filter(|path| !path.trim().is_empty())
        .filter_map(|path| std::fs::canonicalize(path).ok())
        .collect()
}

fn path_key(path: &Path) -> String {
    #[cfg(windows)]
    {
        return path.to_string_lossy().replace('\\', "/").to_lowercase();
    }
    #[cfg(not(windows))]
    {
        path.to_string_lossy().to_string()
    }
}

fn inside(candidate: &Path, root: &Path) -> bool {
    let candidate = path_key(candidate);
    let root = path_key(root);
    let root = root.trim_end_matches('/');
    candidate == root || candidate.starts_with(&format!("{root}/"))
}

pub fn resolve(input: &str, config: &AppConfig) -> Result<PathBuf, String> {
    if config.storage_path.trim().is_empty() {
        return Err("library is not configured".to_string());
    }
    let path = Path::new(input);
    if !path.is_absolute() {
        return Err(format!("path must be absolute: {input}"));
    }
    let allowed = roots(config);
    if allowed.is_empty() {
        return Err("library roots are unavailable".to_string());
    }
    let candidate = canonical_allow_missing(&lexical(path)).map_err(|error| format!("invalid path: {error}"))?;
    if !allowed.iter().any(|root| inside(&candidate, root)) {
        return Err(format!("path is outside the library: {input}"));
    }
    Ok(clean(&candidate))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::test_support::{config_with_library, TempDir};

    #[test]
    fn accepts_library_and_extra_roots_and_rejects_escapes() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(library.join("nested")).unwrap();
        std::fs::write(library.join("nested/note.md"), "x").unwrap();
        let config = config_with_library(&library, &[]);
        let inside = resolve(library.join("nested/note.md").to_string_lossy().as_ref(), &config).unwrap();
        assert!(inside.ends_with("note.md"));
        assert!(resolve(library.join("nested/missing.md").to_string_lossy().as_ref(), &config).is_ok());
        assert!(resolve(library.join("../escape.md").to_string_lossy().as_ref(), &config).is_err());
        assert!(resolve(library.join("nested/../../escape.md").to_string_lossy().as_ref(), &config).is_err());
    }

    #[test]
    fn extra_folders_are_in_scope() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        let extra = dir.path().join("extra");
        std::fs::create_dir_all(&library).unwrap();
        std::fs::create_dir_all(&extra).unwrap();
        let config = config_with_library(&library, &[extra.clone()]);
        assert!(resolve(extra.join("a.md").to_string_lossy().as_ref(), &config).is_ok());
        assert!(resolve(dir.path().join("outside.md").to_string_lossy().as_ref(), &config).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn windows_path_comparison_ignores_case() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        let config = config_with_library(&library, &[]);
        let uppercase = library.to_string_lossy().to_uppercase();
        assert!(resolve(format!("{uppercase}\\note.md").as_str(), &config).is_ok());
    }

    #[test]
    fn relative_paths_are_rejected() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        let config = config_with_library(&library, &[]);
        assert!(resolve("note.md", &config).is_err());
    }
}