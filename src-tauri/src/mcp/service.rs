use std::sync::Arc;

use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ServerCapabilities, ServerConfig};
use rmcp::{schemars, tool, tool_handler, tool_router, ErrorData as McpError, ServerHandler};
use serde::Deserialize;

use crate::mcp::context::{ok, McpContext, ToolError, ToolResult};
use crate::mcp::ops::{notes, search as search_ops, settings as settings_ops, theme as theme_ops};
use crate::mcp::theme_catalog::ThemeDefinition;

const INSTRUCTIONS: &str = "\
MiaoYan is a local Markdown notebook. Notes are plain Markdown files inside the library roots returned by library_info.\n\
- Every path must be absolute and inside those roots; other paths are rejected.\n\
- Before changing a note, call note_read to obtain disk_version, then pass it to note_write / note_edit / note_append. Writes with a stale version fail instead of overwriting user edits.\n\
- note_edit replaces exact text and requires a unique match unless replace_all is true.\n\
- Deletions go to the app trash (recoverable), never permanent.\n\
- Encrypted notes and PDFs are not supported by these tools.\n\
- Theme and settings changes apply immediately in the running app.";

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteListArgs {
    #[schemars(description = "Absolute folder inside the library; defaults to the library root")]
    pub folder: Option<String>,
    #[serde(default)]
    #[schemars(description = "Walk subfolders when true")]
    pub recursive: bool,
    #[schemars(description = "Maximum entries (default 200, max 1000)")]
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NotePathArgs {
    #[schemars(description = "Absolute note path inside the library")]
    pub path: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteSearchArgs {
    pub query: String,
    #[schemars(description = "Absolute folder to limit the search; defaults to all library roots")]
    pub folder: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteCreateArgs {
    #[schemars(description = "Absolute folder inside the library")]
    pub folder: String,
    pub title: String,
    pub content: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteWriteArgs {
    pub path: String,
    pub content: String,
    #[schemars(description = "disk_version from note_read")]
    pub expected_version: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteEditArgs {
    pub path: String,
    pub old_text: String,
    pub new_text: String,
    #[serde(default)]
    pub replace_all: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteAppendArgs {
    pub path: String,
    pub text: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteMoveArgs {
    pub path: String,
    pub target_folder: String,
    #[serde(default)]
    #[schemars(description = "Confirm moves that report unverifiable attachment references")]
    pub allow_warnings: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteRenameArgs {
    pub path: String,
    pub new_title: String,
    #[serde(default)]
    #[schemars(description = "Confirm renames that report unverifiable attachment references")]
    pub allow_warnings: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ThemeGetArgs {
    pub id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ThemeApplyArgs {
    #[schemars(description = "system, light or dark")]
    pub mode: Option<String>,
    pub theme_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ThemeSaveArgs {
    pub theme: ThemeDefinition,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ThemeDeleteArgs {
    pub id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SettingsUpdateArgs {
    #[schemars(description = "Whitelisted settings patch; unknown keys are rejected")]
    pub patch: serde_json::Value,
}

#[derive(Clone)]
pub struct MiaoyanMcp {
    tool_router: ToolRouter<Self>,
    context: Arc<McpContext>,
}

impl MiaoyanMcp {
    pub fn new(context: Arc<McpContext>) -> Self {
        Self { tool_router: Self::tool_router(), context }
    }

    async fn blocking(&self, run: impl FnOnce(&McpContext) -> ToolResult + Send + 'static) -> Result<CallToolResult, McpError> {
        let context = self.context.clone();
        match tokio::task::spawn_blocking(move || run(&context)).await {
            Ok(Ok(value)) => Ok(ok(value)),
            Ok(Err(error)) => Ok(error.to_result()),
            Err(error) => Ok(ToolError::new("Internal", format!("worker failed: {error}")).to_result()),
        }
    }
}

#[tool_router]
impl MiaoyanMcp {
    #[tool(name = "library_info", description = "Describe the library roots, extra folders and note count", annotations(title = "Library info", read_only_hint = true))]
    async fn library_info(&self) -> Result<CallToolResult, McpError> {
        self.blocking(|context| notes::library_info(context)).await
    }

    #[tool(name = "note_list", description = "List folders and Markdown notes under a library folder", annotations(title = "List notes", read_only_hint = true))]
    async fn note_list(&self, Parameters(args): Parameters<NoteListArgs>) -> Result<CallToolResult, McpError> {
        let limit = args.limit.unwrap_or(200).clamp(1, 1000);
        self.blocking(move |context| notes::list(context, args.folder.as_deref(), args.recursive, limit)).await
    }

    #[tool(name = "note_read", description = "Read a Markdown note and its disk_version", annotations(title = "Read note", read_only_hint = true))]
    async fn note_read(&self, Parameters(args): Parameters<NotePathArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::read(context, &args.path)).await
    }

    #[tool(name = "note_search", description = "Search note titles and contents across the library", annotations(title = "Search notes", read_only_hint = true))]
    async fn note_search(&self, Parameters(args): Parameters<NoteSearchArgs>) -> Result<CallToolResult, McpError> {
        let limit = args.limit.unwrap_or(20).clamp(1, 100);
        self.blocking(move |context| search_ops::search(context, &args.query, args.folder.as_deref(), limit)).await
    }

    #[tool(name = "note_create", description = "Create a Markdown note inside a library folder", annotations(title = "Create note", destructive_hint = false, idempotent_hint = false))]
    async fn note_create(&self, Parameters(args): Parameters<NoteCreateArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::create(context, &args.folder, &args.title, args.content.as_deref())).await
    }

    #[tool(name = "note_write", description = "Overwrite a note. Requires disk_version from note_read; stale versions are rejected", annotations(title = "Write note", destructive_hint = true, idempotent_hint = true))]
    async fn note_write(&self, Parameters(args): Parameters<NoteWriteArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::write(context, &args.path, &args.content, &args.expected_version)).await
    }

    #[tool(name = "note_edit", description = "Replace exact text in a note; requires a unique match unless replace_all is true", annotations(title = "Edit note", destructive_hint = true, idempotent_hint = false))]
    async fn note_edit(&self, Parameters(args): Parameters<NoteEditArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::edit(context, &args.path, &args.old_text, &args.new_text, args.replace_all)).await
    }

    #[tool(name = "note_append", description = "Append text to the end of a note", annotations(title = "Append note", destructive_hint = false, idempotent_hint = false))]
    async fn note_append(&self, Parameters(args): Parameters<NoteAppendArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::append(context, &args.path, &args.text)).await
    }

    #[tool(name = "note_move", description = "Move a note to another library folder", annotations(title = "Move note", destructive_hint = true, idempotent_hint = true))]
    async fn note_move(&self, Parameters(args): Parameters<NoteMoveArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::move_note(context, &args.path, &args.target_folder, args.allow_warnings)).await
    }

    #[tool(name = "note_rename", description = "Rename a note while keeping its extension", annotations(title = "Rename note", destructive_hint = true, idempotent_hint = true))]
    async fn note_rename(&self, Parameters(args): Parameters<NoteRenameArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::rename(context, &args.path, &args.new_title, args.allow_warnings)).await
    }

    #[tool(name = "note_delete", description = "Delete a note into the app trash (recoverable)", annotations(title = "Delete note", destructive_hint = true, idempotent_hint = false))]
    async fn note_delete(&self, Parameters(args): Parameters<NotePathArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::delete(context, &args.path)).await
    }

    #[tool(name = "theme_list", description = "List built-in and custom themes plus the active theme", annotations(title = "List themes", read_only_hint = true))]
    async fn theme_list(&self) -> Result<CallToolResult, McpError> {
        self.blocking(|context| theme_ops::list(context)).await
    }

    #[tool(name = "theme_get", description = "Get one built-in or custom theme definition", annotations(title = "Get theme", read_only_hint = true))]
    async fn theme_get(&self, Parameters(args): Parameters<ThemeGetArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| theme_ops::get(context, &args.id)).await
    }

    #[tool(name = "theme_apply", description = "Switch theme mode and/or active theme id", annotations(title = "Apply theme", destructive_hint = false, idempotent_hint = true))]
    async fn theme_apply(&self, Parameters(args): Parameters<ThemeApplyArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| theme_ops::apply(context, args.mode.as_deref(), args.theme_id.as_deref())).await
    }

    #[tool(name = "theme_save", description = "Create or update a custom theme from a full ThemeDefinition", annotations(title = "Save theme", destructive_hint = false, idempotent_hint = true))]
    async fn theme_save(&self, Parameters(args): Parameters<ThemeSaveArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| theme_ops::save(context, args.theme)).await
    }

    #[tool(name = "theme_delete", description = "Delete a custom theme; falls back to paper-ink when it was active", annotations(title = "Delete theme", destructive_hint = true, idempotent_hint = false))]
    async fn theme_delete(&self, Parameters(args): Parameters<ThemeDeleteArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| theme_ops::delete(context, &args.id)).await
    }

    #[tool(name = "settings_get", description = "Read the current app settings with S3 fields redacted", annotations(title = "Get settings", read_only_hint = true))]
    async fn settings_get(&self) -> Result<CallToolResult, McpError> {
        self.blocking(|context| settings_ops::get(context)).await
    }

    #[tool(name = "settings_update", description = "Update whitelisted app settings; blocked keys (storage paths, S3, shortcuts) are rejected", annotations(title = "Update settings", destructive_hint = false, idempotent_hint = true))]
    async fn settings_update(&self, Parameters(args): Parameters<SettingsUpdateArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| settings_ops::update(context, &args.patch)).await
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for MiaoyanMcp {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_instructions(INSTRUCTIONS)
    }
}

#[cfg(test)]
mod tests {
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn exposes_eighteen_tools_with_expected_names() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let server = super::MiaoyanMcp::new(std::sync::Arc::new(context));
        let tools = server.tool_router.list_all();
        assert_eq!(tools.len(), 18);
        let names: Vec<String> = tools.iter().map(|tool| tool.name.to_string()).collect();
        for name in [
            "library_info", "note_list", "note_read", "note_search", "note_create", "note_write",
            "note_edit", "note_append", "note_move", "note_rename", "note_delete", "theme_list",
            "theme_get", "theme_apply", "theme_save", "theme_delete", "settings_get", "settings_update",
        ] {
            assert!(names.iter().any(|tool| tool == name), "missing tool {name}");
        }
        let read = tools.iter().find(|tool| tool.name == "note_read").unwrap();
        assert_eq!(read.annotations.as_ref().unwrap().read_only_hint, Some(true));
    }
}