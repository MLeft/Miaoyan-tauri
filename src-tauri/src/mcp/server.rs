use std::sync::Arc;

use axum::extract::{Request, State};
use axum::http::{header, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::Router;
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use tokio_util::sync::CancellationToken;

use crate::mcp::context::McpContext;
use crate::mcp::service::MiaoyanMcp;

pub struct Running {
    pub cancel: CancellationToken,
    pub handle: tokio::task::JoinHandle<()>,
}

#[derive(Clone)]
struct Auth {
    token: String,
}

pub fn authorized(supplied: Option<&str>, expected: &str) -> bool {
    let Some(supplied) = supplied else {
        return false;
    };
    if supplied.len() != expected.len() {
        return false;
    }
    let mut diff = 0u8;
    for (left, right) in supplied.bytes().zip(expected.bytes()) {
        diff |= left ^ right;
    }
    diff == 0
}

fn bearer(header: Option<&str>) -> Option<&str> {
    let value = header?;
    let (scheme, token) = value.split_once(' ')?;
    if scheme.eq_ignore_ascii_case("bearer") {
        Some(token.trim())
    } else {
        None
    }
}

async fn require_token(State(auth): State<Auth>, request: Request, next: Next) -> Response {
    let supplied = bearer(
        request
            .headers()
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok()),
    );
    if !authorized(supplied, &auth.token) {
        return (StatusCode::UNAUTHORIZED, "Unauthorized").into_response();
    }
    next.run(request).await
}

pub fn spawn(listener: std::net::TcpListener, token: String, context: Arc<McpContext>) -> std::io::Result<Running> {
    listener.set_nonblocking(true)?;
    let listener = tokio::net::TcpListener::from_std(listener)?;
    let cancel = CancellationToken::new();
    let service = StreamableHttpService::<MiaoyanMcp, LocalSessionManager>::new(
        move || Ok(MiaoyanMcp::new(context.clone())),
        Arc::new(LocalSessionManager::default()),
        StreamableHttpServerConfig::default().with_cancellation_token(cancel.child_token()),
    );
    let router = Router::new()
        .nest_service("/mcp", service)
        .layer(middleware::from_fn_with_state(Auth { token }, require_token));
    let shutdown = cancel.clone();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, router)
            .with_graceful_shutdown(async move { shutdown.cancelled_owned().await })
            .await;
    });
    Ok(Running { cancel, handle })
}

#[cfg(test)]
mod tests {
    use super::authorized;

    #[test]
    fn bearer_scheme_is_case_insensitive() {
        assert_eq!(super::bearer(Some("Bearer abc")), Some("abc"));
        assert_eq!(super::bearer(Some("bearer abc")), Some("abc"));
        assert_eq!(super::bearer(Some("BEARER  abc ")), Some("abc"));
        assert_eq!(super::bearer(Some("Basic abc")), None);
        assert_eq!(super::bearer(Some("Bearer")), None);
    }

    #[test]
    fn bearer_token_comparison_is_exact() {
        assert!(authorized(Some("abc"), "abc"));
        assert!(!authorized(Some("abd"), "abc"));
        assert!(!authorized(Some("ab"), "abc"));
        assert!(!authorized(None, "abc"));
        assert!(!authorized(Some(""), "abc"));
    }

    #[tokio::test]
    async fn serves_tools_over_http_and_enforces_bearer() {
        use rmcp::model::{CallToolRequestParams, ClientConfig};
        use rmcp::transport::streamable_http_client::{StreamableHttpClientTransport, StreamableHttpClientTransportConfig};
        use rmcp::ServiceExt;

        use crate::mcp::ops::fixtures::context;
        use crate::mcp::test_support::TempDir;

        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".to_string();
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let addr = listener.local_addr().unwrap();
        let running = super::spawn(listener, token.clone(), std::sync::Arc::new(context)).unwrap();
        let url = format!("http://{addr}/mcp");

        let unauthorized = reqwest::Client::new()
            .post(&url)
            .json(&serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }))
            .send()
            .await
            .unwrap();
        assert_eq!(unauthorized.status(), 401);

        let transport = StreamableHttpClientTransport::from_config(
            StreamableHttpClientTransportConfig::with_uri(url).auth_header(token.clone()),
        );
        let client = ClientConfig::default().serve(transport).await.unwrap();

        let tools = client.list_tools(None).await.unwrap();
        assert_eq!(tools.tools.len(), 18);

        let folder = library.to_string_lossy().to_string();
        let created = client
            .call_tool(
                CallToolRequestParams::new("note_create").with_arguments(
                    serde_json::json!({ "folder": folder, "title": "mcp-note", "content": "hello" })
                        .as_object()
                        .unwrap()
                        .clone(),
                ),
            )
            .await
            .unwrap();
        assert_ne!(created.is_error, Some(true));
        let text = created.content[0].as_text().unwrap().text.clone();
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        let path = value["path"].as_str().unwrap().to_string();
        let version = value["disk_version"].as_str().unwrap().to_string();

        let edited = client
            .call_tool(
                CallToolRequestParams::new("note_edit").with_arguments(
                    serde_json::json!({ "path": path, "old_text": "hello", "new_text": "world" })
                        .as_object()
                        .unwrap()
                        .clone(),
                ),
            )
            .await
            .unwrap();
        assert_ne!(edited.is_error, Some(true));

        let settings = client
            .call_tool(
                CallToolRequestParams::new("settings_update").with_arguments(
                    serde_json::json!({ "patch": { "editor_font_size": 17 } })
                        .as_object()
                        .unwrap()
                        .clone(),
                ),
            )
            .await
            .unwrap();
        assert_ne!(settings.is_error, Some(true));

        let theme = client
            .call_tool(
                CallToolRequestParams::new("theme_apply").with_arguments(
                    serde_json::json!({ "theme_id": "apple" })
                        .as_object()
                        .unwrap()
                        .clone(),
                ),
            )
            .await
            .unwrap();
        assert_ne!(theme.is_error, Some(true));

        let stale = client
            .call_tool(
                CallToolRequestParams::new("note_write").with_arguments(
                    serde_json::json!({ "path": path, "content": "final", "expected_version": version })
                        .as_object()
                        .unwrap()
                        .clone(),
                ),
            )
            .await
            .unwrap();
        assert_eq!(stale.is_error, Some(true));

        let _ = client.cancel().await;
        running.cancel.cancel();
        running.handle.abort();
    }
}