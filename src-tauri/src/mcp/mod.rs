pub mod context;
pub mod ops;
pub mod scoped;
pub mod server;
pub mod service;
pub mod settings_spec;
pub mod theme_catalog;

pub use context::McpContext;

#[cfg(not(test))]
use crate::services::storage;

#[cfg(test)]
pub mod test_support;

#[cfg(not(test))]
mod lifecycle {
    use std::path::{Path, PathBuf};
    use std::sync::{Arc, Mutex};

    use serde::Serialize;
    use tauri::Manager;

    use crate::services::storage;

    pub const PORT: u16 = 27123;
    const ENABLED_FILE: &str = "mcp.json";
    const TOKEN_FILE: &str = "mcp-token";

    #[derive(Default)]
    pub struct McpState {
        pub running: Mutex<Option<super::server::Running>>,
        pub error: Mutex<Option<String>>,
    }

    #[derive(Debug, Clone, Serialize)]
    pub struct McpStatus {
        pub enabled: bool,
        pub running: bool,
        pub port: u16,
        pub endpoint: String,
        pub error: Option<String>,
    }

    fn enabled_path(config_dir: &Path) -> PathBuf {
        config_dir.join(ENABLED_FILE)
    }

    fn token_path(config_dir: &Path) -> PathBuf {
        config_dir.join(TOKEN_FILE)
    }

    pub fn is_enabled(config_dir: &Path) -> bool {
        std::fs::read_to_string(enabled_path(config_dir))
            .ok()
            .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
            .and_then(|value| value.get("enabled").and_then(|flag| flag.as_bool()))
            .unwrap_or(false)
    }

    pub(crate) fn write_enabled(config_dir: &Path, enabled: bool) -> Result<(), String> {
        let text = serde_json::to_string_pretty(&serde_json::json!({ "enabled": enabled }))
            .map_err(|error| error.to_string())?;
        storage::write_atomic(enabled_path(config_dir), text).map_err(|error| error.to_string())
    }

    pub fn ensure_token(config_dir: &Path, rotate: bool) -> Result<String, String> {
        let path = token_path(config_dir);
        if !rotate {
            if let Ok(token) = std::fs::read_to_string(&path) {
                let token = token.trim().to_string();
                if token.len() == 64 && token.chars().all(|character| character.is_ascii_hexdigit()) {
                    return Ok(token);
                }
            }
        }
        use rand::RngCore;
        let mut bytes = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut bytes);
        let token: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
        std::fs::create_dir_all(config_dir).map_err(|error| error.to_string())?;
        std::fs::write(&path, &token).map_err(|error| error.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(token)
    }

    pub async fn start(app: &tauri::AppHandle, state: &McpState) -> Result<(), String> {
        {
            let guard = state.running.lock().map_err(|_| "MCP state lock poisoned".to_string())?;
            if guard.is_some() {
                return Ok(());
            }
        }
        let config_dir = storage::get_config_dir();
        let token = ensure_token(&config_dir, false)?;
        let listener = std::net::TcpListener::bind(("127.0.0.1", PORT))
            .map_err(|error| format!("port {PORT} is unavailable: {error}"))?;
        let context = Arc::new(super::context::McpContext::from_app(app));
        let running = super::server::spawn(listener, token, context).map_err(|error| error.to_string())?;
        *state.running.lock().map_err(|_| "MCP state lock poisoned".to_string())? = Some(running);
        *state.error.lock().map_err(|_| "MCP state lock poisoned".to_string())? = None;
        Ok(())
    }

    pub async fn stop_and_wait(state: &McpState) {
        let running = state.running.lock().ok().and_then(|mut guard| guard.take());
        if let Some(running) = running {
            running.cancel.cancel();
            running.handle.abort();
            let _ = running.handle.await;
        }
        if let Ok(mut slot) = state.error.lock() {
            *slot = None;
        }
    }

    pub fn status(state: &McpState) -> McpStatus {
        let config_dir = storage::get_config_dir();
        let running = state.running.lock().map(|guard| guard.is_some()).unwrap_or(false);
        let error = state.error.lock().ok().and_then(|guard| guard.clone());
        McpStatus {
            enabled: is_enabled(&config_dir),
            running,
            port: PORT,
            endpoint: format!("http://127.0.0.1:{PORT}/mcp"),
            error,
        }
    }

    pub fn autostart(app: tauri::AppHandle) {
        if !is_enabled(&storage::get_config_dir()) {
            return;
        }
        tauri::async_runtime::spawn(async move {
            let state = app.state::<McpState>();
            if let Err(error) = start(&app, &state).await {
                if let Ok(mut slot) = state.error.lock() {
                    *slot = Some(error);
                }
            }
        });
    }

}

#[cfg(not(test))]
#[tauri::command]
pub fn mcp_status(state: tauri::State<'_, McpState>) -> McpStatus {
    lifecycle::status(&state)
}

#[cfg(not(test))]
#[tauri::command]
pub async fn mcp_set_enabled(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
    enabled: bool,
) -> Result<McpStatus, String> {
    let config_dir = storage::get_config_dir();
    lifecycle::write_enabled(&config_dir, enabled)?;
    if enabled {
        if let Err(error) = lifecycle::start(&app, &state).await {
            let _ = lifecycle::write_enabled(&config_dir, false);
            if let Ok(mut slot) = state.error.lock() {
                *slot = Some(error.clone());
            }
            return Err(error);
        }
    } else {
        lifecycle::stop_and_wait(&state).await;
    }
    Ok(lifecycle::status(&state))
}

#[cfg(not(test))]
#[tauri::command]
pub fn mcp_get_client_config() -> Result<String, String> {
    let config_dir = storage::get_config_dir();
    let token = lifecycle::ensure_token(&config_dir, false)?;
    let value = serde_json::json!({
        "mcpServers": {
            "miaoyan": {
                "type": "streamable-http",
                "url": format!("http://127.0.0.1:{}/mcp", lifecycle::PORT),
                "headers": { "Authorization": format!("Bearer {token}") }
            }
        }
    });
    serde_json::to_string_pretty(&value).map_err(|error| error.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn mcp_rotate_token(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
) -> Result<McpStatus, String> {
    let config_dir = storage::get_config_dir();
    lifecycle::stop_and_wait(&state).await;
    lifecycle::ensure_token(&config_dir, true)?;
    if lifecycle::is_enabled(&config_dir) {
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        if let Err(error) = lifecycle::start(&app, &state).await {
            let _ = lifecycle::write_enabled(&config_dir, false);
            if let Ok(mut slot) = state.error.lock() {
                *slot = Some(error.clone());
            }
            return Err(error);
        }
    }
    Ok(lifecycle::status(&state))
}

#[cfg(not(test))]
pub use lifecycle::{autostart, McpState, McpStatus};

