use serde_json::{json, Value};

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::theme_catalog::{self, ThemeDefinition};
use crate::mcp::McpContext;

fn validate(theme: &ThemeDefinition) -> Result<(), ToolError> {
    if theme.id.trim().is_empty() || theme.name.trim().is_empty() {
        return Err(ToolError::new("InvalidArgument", "theme id and name must not be empty"));
    }
    if theme_catalog::find(&theme.id).is_some() {
        return Err(ToolError::new("InvalidArgument", format!("theme id {} is reserved for a built-in theme", theme.id)));
    }
    for (scope, tokens) in [("shared", &theme.shared), ("light", &theme.light), ("dark", &theme.dark)] {
        if tokens.is_empty() {
            return Err(ToolError::new("InvalidArgument", format!("theme {scope} tokens must not be empty")));
        }
        for (key, value) in tokens {
            if !key.starts_with("--") || value.trim().is_empty() {
                return Err(ToolError::new(
                    "InvalidArgument",
                    format!("theme token {key} in {scope} must start with `--` and have a non-empty value"),
                ));
            }
        }
    }
    Ok(())
}

pub fn list(ctx: &McpContext) -> ToolResult {
    let config = ctx.config()?;
    let custom = ctx.custom_themes(&config)?;
    Ok(json!({
        "mode": config.theme,
        "theme_id": config.theme_id,
        "built_in": theme_catalog::builtin(),
        "custom": custom,
    }))
}

pub fn get(ctx: &McpContext, id: &str) -> ToolResult {
    if let Some(theme) = theme_catalog::find(id) {
        return serde_json::to_value(theme).map_err(|error| ToolError::new("Internal", error.to_string()));
    }
    let config = ctx.config()?;
    ctx.custom_themes(&config)?
        .into_iter()
        .find(|theme| theme.id == id)
        .and_then(|theme| serde_json::to_value(theme).ok())
        .ok_or_else(|| ToolError::new("NotFound", format!("unknown theme id: {id}")))
}

pub fn apply(ctx: &McpContext, mode: Option<&str>, theme_id: Option<&str>) -> ToolResult {
    if mode.is_none() && theme_id.is_none() {
        return Err(ToolError::new("InvalidArgument", "provide mode and/or theme_id"));
    }
    let mut config = ctx.config()?;
    if let Some(mode) = mode {
        if !matches!(mode, "system" | "light" | "dark") {
            return Err(ToolError::new("InvalidArgument", "mode must be system, light or dark"));
        }
        config.theme = mode.to_string();
    }
    if let Some(theme_id) = theme_id {
        let custom = ctx.custom_themes(&config)?;
        let ids: Vec<String> = custom.into_iter().map(|theme| theme.id).collect();
        if let Err(error) = crate::mcp::settings_spec::validate_theme_id(theme_id, &ids) {
            return Err(ToolError::new("InvalidArgument", error));
        }
        config.theme_id = theme_id.to_string();
    }
    ctx.save_config(&config)?;
    Ok(json!({ "mode": config.theme, "theme_id": config.theme_id }))
}

pub fn save(ctx: &McpContext, mut theme: ThemeDefinition) -> ToolResult {
    validate(&theme)?;
    theme.built_in = false;
    let mut config = ctx.config()?;
    let mut custom = ctx.custom_themes(&config)?;
    match custom.iter_mut().find(|existing| existing.id == theme.id) {
        Some(existing) => *existing = theme.clone(),
        None => custom.push(theme.clone()),
    }
    ctx.set_custom_themes(&mut config, &custom)?;
    ctx.save_config(&config)?;
    Ok(json!({ "theme": theme, "theme_id": config.theme_id, "custom_themes": custom }))
}

pub fn delete(ctx: &McpContext, id: &str) -> ToolResult {
    let mut config = ctx.config()?;
    let mut custom = ctx.custom_themes(&config)?;
    if !custom.iter().any(|theme| theme.id == id) {
        return Err(ToolError::new("NotFound", format!("unknown custom theme id: {id}")));
    }
    custom.retain(|theme| theme.id != id);
    if config.theme_id == id {
        config.theme_id = "paper-ink".to_string();
    }
    ctx.set_custom_themes(&mut config, &custom)?;
    ctx.save_config(&config)?;
    Ok(json!({ "theme_id": config.theme_id, "custom_themes": custom }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    fn custom_theme() -> crate::mcp::theme_catalog::ThemeDefinition {
        crate::mcp::theme_catalog::ThemeDefinition {
            id: "custom-ocean".to_string(),
            name: "Ocean".to_string(),
            description: None,
            built_in: false,
            shared: [("--font-sans".to_string(), "sans-serif".to_string())].into_iter().collect(),
            light: [("--bg-primary".to_string(), "#ffffff".to_string())].into_iter().collect(),
            dark: [("--bg-primary".to_string(), "#000000".to_string())].into_iter().collect(),
        }
    }

    #[test]
    fn lists_builtins_and_custom_themes() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let listed = list(&context).unwrap();
        assert_eq!(listed["built_in"].as_array().unwrap().len(), 3);
        assert_eq!(listed["theme_id"], "paper-ink");
    }

    #[test]
    fn applies_builtin_and_rejects_unknown_ids() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let applied = apply(&context, Some("dark"), Some("apple")).unwrap();
        assert_eq!(applied["mode"], "dark");
        assert_eq!(applied["theme_id"], "apple");
        assert!(apply(&context, None, Some("nope")).is_err());
        assert!(apply(&context, None, None).is_err());
    }

    #[test]
    fn saves_and_deletes_custom_themes_with_fallback() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let saved = save(&context, custom_theme()).unwrap();
        assert_eq!(saved["theme"]["id"], "custom-ocean");
        assert!(apply(&context, None, Some("custom-ocean")).is_ok());
        let deleted = delete(&context, "custom-ocean").unwrap();
        assert_eq!(deleted["theme_id"], "paper-ink");
        assert!(get(&context, "custom-ocean").is_err());
    }

    #[test]
    fn rejects_builtin_id_collision_and_bad_tokens() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let mut theme = custom_theme();
        theme.id = "paper-ink".to_string();
        assert!(save(&context, theme).is_err());
        let mut theme = custom_theme();
        theme.light.insert("bg-primary".to_string(), "x".to_string());
        assert!(save(&context, theme).is_err());
    }
}