use std::path::PathBuf;
use std::sync::Arc;

use rmcp::model::CallToolResult;
use serde::Serialize;

use crate::models::AppConfig;
use crate::services::persistence::Persistence;
use crate::services::persistence::PersistenceError;
use crate::services::storage;

#[derive(Debug, Clone, Serialize)]
pub struct ToolError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub paths: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovery_id: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<crate::services::persistence::Warning>,
}

impl ToolError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            paths: Vec::new(),
            recovery_id: None,
            warnings: Vec::new(),
        }
    }

    pub fn to_result(&self) -> CallToolResult {
        let text = serde_json::to_string_pretty(self).unwrap_or_else(|_| self.message.clone());
        CallToolResult::error(vec![rmcp::model::ContentBlock::text(text)])
    }
}

impl From<PersistenceError> for ToolError {
    fn from(error: PersistenceError) -> Self {
        Self {
            code: if error.code == "DiskConflict" { "VersionConflict".to_string() } else { error.code },
            message: error.message,
            paths: error.paths,
            recovery_id: error.recovery_id,
            warnings: error.warnings,
        }
    }
}

pub type ToolResult = Result<serde_json::Value, ToolError>;

pub fn ok(value: serde_json::Value) -> CallToolResult {
    CallToolResult::success(vec![rmcp::model::ContentBlock::text(
        serde_json::to_string_pretty(&value).unwrap_or_default(),
    )])
}

pub type ConfigListener = Arc<dyn Fn(&AppConfig) + Send + Sync>;

#[derive(Clone)]
pub struct McpContext {
    pub persistence: Arc<Persistence>,
    pub config_dir: PathBuf,
    pub listener: Option<ConfigListener>,
}

impl McpContext {
    pub fn config_path(&self) -> PathBuf {
        self.config_dir.join("config.json")
    }

    pub fn config(&self) -> Result<AppConfig, ToolError> {
        storage::load_config(&self.config_path())
            .map_err(|error| ToolError::new("ConfigUnavailable", error))
    }

    pub fn save_config(&self, config: &AppConfig) -> Result<(), ToolError> {
        let content = serde_json::to_string_pretty(config)
            .map_err(|error| ToolError::new("ConfigUnavailable", error.to_string()))?;
        storage::write_atomic(&self.config_path(), content)
            .map_err(|error| ToolError::new("ConfigUnavailable", error.to_string()))?;
        if let Some(listener) = &self.listener {
            listener(config);
        }
        Ok(())
    }

    pub fn custom_themes(
        &self,
        config: &AppConfig,
    ) -> Result<Vec<crate::mcp::theme_catalog::ThemeDefinition>, ToolError> {
        serde_json::from_value(config.custom_themes.clone())
            .map_err(|error| ToolError::new("InvalidConfig", format!("custom_themes is invalid: {error}")))
    }

    pub fn set_custom_themes(
        &self,
        config: &mut AppConfig,
        themes: &[crate::mcp::theme_catalog::ThemeDefinition],
    ) -> Result<(), ToolError> {
        config.custom_themes = serde_json::to_value(themes)
            .map_err(|error| ToolError::new("InvalidConfig", error.to_string()))?;
        Ok(())
    }

    pub fn trash(&self) -> crate::services::trash::TrashStore {
        crate::services::trash::TrashStore::new(self.config_dir.join("trash"))
    }

    #[cfg(not(test))]
    pub fn from_app(app: &tauri::AppHandle) -> Self {
        use tauri::Manager;
        let persistence = app.state::<Arc<Persistence>>().inner().clone();
        let handle = app.clone();
        let listener: ConfigListener = Arc::new(move |config| {
            let _ = tauri::Emitter::emit(&handle, "miaoyan://config-changed", config);
        });
        Self {
            persistence,
            config_dir: storage::get_config_dir(),
            listener: Some(listener),
        }
    }
}