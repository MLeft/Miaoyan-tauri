pub mod notes;
pub mod search;
pub mod settings;
pub mod theme;

#[cfg(test)]
pub mod fixtures {
    use std::sync::Arc;

    use crate::mcp::context::McpContext;
    use crate::mcp::test_support::TempDir;
    use crate::services::persistence::Persistence;

    pub fn context(dir: &TempDir) -> (McpContext, std::path::PathBuf) {
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        let mut config = crate::models::AppConfig::default();
        config.storage_path = library.display().to_string();
        std::fs::write(dir.path().join("config.json"), serde_json::to_string_pretty(&config).unwrap()).unwrap();
        let context = McpContext {
            persistence: Arc::new(Persistence::new(dir.path().join("persistence"))),
            config_dir: dir.path().to_path_buf(),
            listener: None,
        };
        (context, library)
    }
}