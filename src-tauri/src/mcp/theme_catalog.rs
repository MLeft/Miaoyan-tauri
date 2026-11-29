use std::collections::BTreeMap;
use std::sync::LazyLock;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, schemars::JsonSchema)]
pub struct ThemeDefinition {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(rename = "builtIn", default)]
    pub built_in: bool,
    pub shared: BTreeMap<String, String>,
    pub light: BTreeMap<String, String>,
    pub dark: BTreeMap<String, String>,
}

#[derive(Deserialize)]
struct Catalog {
    themes: Vec<ThemeDefinition>,
}

static CATALOG: LazyLock<Vec<ThemeDefinition>> = LazyLock::new(|| {
    serde_json::from_str::<Catalog>(include_str!("../../assets/theme-catalog.json"))
        .expect("valid theme catalog")
        .themes
});

pub fn builtin() -> &'static [ThemeDefinition] {
    CATALOG.as_slice()
}

pub fn find(id: &str) -> Option<&'static ThemeDefinition> {
    CATALOG.iter().find(|theme| theme.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_has_three_builtins_with_tokens() {
        let themes = builtin();
        assert_eq!(themes.len(), 3);
        assert!(find("paper-ink").is_some());
        for theme in themes {
            assert!(theme.built_in);
            assert!(!theme.shared.is_empty() && !theme.light.is_empty() && !theme.dark.is_empty());
        }
    }
}