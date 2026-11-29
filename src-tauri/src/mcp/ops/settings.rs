use serde_json::Value;

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::{settings_spec, McpContext};
use crate::models::AppConfig;

const REDACTED: [&str; 4] = ["s3_endpoint", "s3_bucket", "s3_region", "s3_public_base"];

fn redacted(config: &AppConfig) -> Value {
    let mut value = serde_json::to_value(config).unwrap_or(Value::Null);
    if let Some(map) = value.as_object_mut() {
        for key in REDACTED {
            map.remove(key);
        }
    }
    value
}

pub fn get(ctx: &McpContext) -> ToolResult {
    Ok(redacted(&ctx.config()?))
}

pub fn update(ctx: &McpContext, patch: &Value) -> ToolResult {
    let Some(patch) = patch.as_object() else {
        return Err(ToolError::new("InvalidArgument", "patch must be an object"));
    };
    settings_spec::validate_patch(patch).map_err(|error| ToolError::new("InvalidArgument", error))?;
    let config = ctx.config()?;
    if let Some(theme_id) = patch.get("theme_id").and_then(Value::as_str) {
        let custom = ctx.custom_themes(&config)?;
        let ids: Vec<String> = custom.into_iter().map(|theme| theme.id).collect();
        settings_spec::validate_theme_id(theme_id, &ids)
            .map_err(|error| ToolError::new("InvalidArgument", error))?;
    }
    let mut value = serde_json::to_value(&config)
        .map_err(|error| ToolError::new("Internal", error.to_string()))?;
    let map = value.as_object_mut().ok_or_else(|| ToolError::new("Internal", "config is not an object"))?;
    for (key, entry) in patch {
        map.insert(key.clone(), entry.clone());
    }
    let next: AppConfig = serde_json::from_value(value)
        .map_err(|error| ToolError::new("InvalidArgument", format!("invalid settings: {error}")))?;
    ctx.save_config(&next)?;
    Ok(redacted(&next))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    fn patch(value: serde_json::Value) -> serde_json::Value {
        value
    }

    #[test]
    fn updates_whitelisted_settings_and_persists_config() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let updated = update(&context, &patch(serde_json::json!({ "language": "zh-Hans", "editor_font_size": 18 }))).unwrap();
        assert_eq!(updated["language"], "zh-Hans");
        let stored: crate::models::AppConfig =
            serde_json::from_str(&std::fs::read_to_string(context.config_path()).unwrap()).unwrap();
        assert_eq!(stored.language, "zh-Hans");
        assert_eq!(stored.editor_font_size, 18);
    }

    #[test]
    fn rejects_blocked_keys_and_wrong_types() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        assert!(update(&context, &patch(serde_json::json!({ "storage_path": "C:/evil" }))).is_err());
        assert!(update(&context, &patch(serde_json::json!({ "show_sidebar": "yes" }))).is_err());
    }

    #[test]
    fn redacts_s3_settings() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let mut config = context.config().unwrap();
        config.s3_bucket = "secret-bucket".to_string();
        context.save_config(&config).unwrap();
        let visible = get(&context).unwrap();
        assert!(visible.get("s3_bucket").is_none());
        assert!(visible.get("storage_path").is_some());
    }
}