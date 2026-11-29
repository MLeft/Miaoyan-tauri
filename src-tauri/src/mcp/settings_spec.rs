use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::sync::LazyLock;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SettingsSpec {
    pub numeric: BTreeMap<String, [f64; 2]>,
    pub integer: Vec<String>,
    pub choices: BTreeMap<String, Vec<String>>,
    #[serde(rename = "mcpWritable")]
    pub mcp_writable: Vec<String>,
    #[serde(rename = "mcpBlocked")]
    pub mcp_blocked: Vec<String>,
}

pub static SPEC: LazyLock<SettingsSpec> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../shared/settings-spec.json"))
        .expect("valid settings spec")
});

pub fn is_writable(key: &str) -> bool {
    SPEC.mcp_writable.iter().any(|item| item == key)
        && !SPEC.mcp_blocked.iter().any(|item| item == key)
}

pub fn validate_patch(patch: &Map<String, Value>) -> Result<(), String> {
    if patch.is_empty() {
        return Err("patch is empty".to_string());
    }
    let mut rejected = Vec::new();
    for (key, value) in patch {
        if !is_writable(key) {
            rejected.push(key.clone());
            continue;
        }
        if let Some([min, max]) = SPEC.numeric.get(key) {
            let Some(number) = value.as_f64() else {
                return Err(format!("`{key}` must be a number"));
            };
            if number < *min || number > *max {
                return Err(format!("`{key}` must be between {min} and {max}"));
            }
            if SPEC.integer.iter().any(|item| item == key) && number.fract() != 0.0 {
                return Err(format!("`{key}` must be an integer"));
            }
        } else if let Some(choices) = SPEC.choices.get(key) {
            let Some(text) = value.as_str() else {
                return Err(format!("`{key}` must be a string"));
            };
            if !choices.iter().any(|choice| choice == text) {
                return Err(format!("`{key}` must be one of {choices:?}"));
            }
        } else if matches!(key.as_str(), "editor_font_family" | "preview_font_family" | "code_font_family" | "theme_id") {
            match value.as_str() {
                Some(text) if !text.trim().is_empty() => {}
                _ => return Err(format!("`{key}` must be a non-empty string")),
            }
        }
    }
    if !rejected.is_empty() {
        return Err(format!("settings not writable: {}", rejected.join(", ")));
    }
    Ok(())
}

pub fn validate_theme_id(theme_id: &str, custom: &[String]) -> Result<(), String> {
    let builtin = crate::mcp::theme_catalog::builtin();
    if builtin.iter().any(|theme| theme.id == theme_id) || custom.iter().any(|id| id == theme_id) {
        Ok(())
    } else {
        Err(format!("unknown theme id: {theme_id}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn patch(value: serde_json::Value) -> serde_json::Map<String, serde_json::Value> {
        value.as_object().unwrap().clone()
    }

    #[test]
    fn accepts_whitelisted_values_and_rejects_out_of_range() {
        assert!(validate_patch(&patch(json!({ "language": "zh-Hans" }))).is_ok());
        assert!(validate_patch(&patch(json!({ "editor_font_size": 15 }))).is_ok());
        assert!(validate_patch(&patch(json!({ "editor_font_size": 200 }))).is_err());
        assert!(validate_patch(&patch(json!({ "auto_save_interval": 1.5 }))).is_err());
    }

    #[test]
    fn rejects_blocked_and_unknown_keys() {
        for key in ["storage_path", "extra_folders", "s3_bucket", "custom_themes", "not_a_setting"] {
            assert!(validate_patch(&patch(json!({ (key): "x" }))).is_err(), "{key} must be rejected");
        }
    }

    #[test]
    fn rejects_empty_patch_and_bad_values() {
        assert!(validate_patch(&serde_json::Map::new()).is_err());
        // `show_sidebar` is a boolean key; the basic validator only checks
        // whitelist/type families, serde rejects "yes" in settings_update.
        assert!(validate_patch(&patch(json!({ "show_sidebar": "yes" }))).is_ok());
        assert!(validate_patch(&patch(json!({ "language": "klingon" }))).is_err());
        assert!(validate_patch(&patch(json!({ "editor_font_family": "  " }))).is_err());
    }
}