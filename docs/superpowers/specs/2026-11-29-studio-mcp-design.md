# MiaoYan Studio MCP 设计

> 日期：2026-11-29
> 状态：已与用户确认（形态/写权限/设置范围/开启与鉴权）
> 目标版本：v1.0.46

## 1. 背景与目标

MiaoYan 已经具备 `miao` CLI 与 Agent Skill，但 CLI 只能做只读浏览与新建，无法覆盖应用内持久化（版本历史、冲突检测、回收站）、主题工作室与系统设置。

本特性在 MiaoYan 应用进程内提供**本地 Studio MCP 服务**，通过标准 Model Context Protocol（Streamable HTTP）把以下能力暴露给 Agent：

- 笔记库的文件读写、搜索与精确编辑；
- 主题的查看、切换与自定义主题 CRUD；
- 系统设置的白名单读写（语言、字体排版、布局、行尾、自动保存等）。

Agent 通过 `http://127.0.0.1:27123/mcp` + Bearer token 接入；服务默认关闭，由用户在设置中开启。

## 2. 非目标（v1 不做）

- stdio 形态的 MCP 命令 / Rust sidecar；
- 可配置端口；
- 附件、图片、S3/R2 上传工具；
- 加密笔记的读写（需要密码的能力）；
- 永久删除（删除一律进应用回收站）；
- 在应用内打开/定位笔记的导航工具；
- 库外临时笔记的 MCP 权限；
- 资源（resources）与提示（prompts）能力，仅提供 tools。

## 3. 架构

### 3.1 进程与模块

```
Agent (Qoder / Claude Desktop / Cursor …)
  │  POST/GET/DELETE http://127.0.0.1:27123/mcp
  │  Authorization: Bearer <token>
  ▼
hyper 1 + rmcp 3.9 StreamableHttpService（LocalSessionManager，会话模式）
  ▼
src-tauri/src/mcp/service.rs  MiaoyanMcp（ServerHandler + #[tool_router]）
  ├─ tools/notes.rs      笔记：Persistence（与 UI 共用同一受管实例）
  ├─ tools/search.rs     services::search + scan::note_roots
  ├─ tools/theme.rs      theme_catalog（内置）+ config.custom_themes
  ├─ tools/settings.rs   config.json 原子写 + 事件推送
  ├─ scope.rs            路径越界校验
  └─ settings_spec.rs    设置白名单/范围/枚举校验（shared/settings-spec.json）
```

新增文件：

```
src-tauri/src/mcp/mod.rs             生命周期、状态、token、端口常量
src-tauri/src/mcp/server.rs          hyper 监听、认证中间件、请求分发
src-tauri/src/mcp/service.rs         MiaoyanMcp + tool router + instructions
src-tauri/src/mcp/tools/mod.rs
src-tauri/src/mcp/tools/notes.rs
src-tauri/src/mcp/tools/search.rs
src-tauri/src/mcp/tools/theme.rs
src-tauri/src/mcp/tools/settings.rs
src-tauri/src/mcp/scoped.rs          库内路径校验
src-tauri/src/mcp/settings_spec.rs   设置契约
src-tauri/src/mcp/theme_catalog.rs   内置主题目录
src-tauri/assets/theme-catalog.json  由 TS presets 生成
shared/settings-spec.json            前后端共享设置契约
src/components/settings/AgentSettings.tsx
```

### 3.2 依赖

- `rmcp = "3.9"`，features：`server`、`macros`、`transport-streamable-http-server`（默认 features 已含 server/macros）。
- `axum = "0.8"`（基于 hyper 1，提供 `serve`、路由与 `middleware::from_fn_with_state`），其传递依赖 hyper/tower 已存在于 `Cargo.lock`。
- `tokio-util` 已在 `Cargo.lock` 中（`CancellationToken`）。
- 无新增 npm 依赖。

### 3.3 数据与状态

- `config_dir/mcp.json`：`{ "enabled": true }`，由 MCP 专属 Tauri 命令读写，**不进入 AppConfig**，避免前端整体回写配置时冲掉 MCP 状态。
- `config_dir/mcp-token`：32 字节随机 hex，首次启用时生成；Unix 下以 0600 写入（Windows 依赖用户目录 ACL）。
- `config_dir/config.json`：仍是系统设置的唯一事实源；MCP 写入后 emit `miaoyan://config-changed`。
- 端口固定 `127.0.0.1:27123`（常量 `DEFAULT_PORT`）。端口占用时服务状态为 error，可在设置页重试。

### 3.4 生命周期

- 应用启动（`setup`）读取 `mcp.json`，`enabled=true` 时自动启动服务。
- `mcp_set_enabled(true)`：确保 token 存在 → 绑定端口 → 启动 axum 任务 → 写 `mcp.json`；启动失败时回退 `enabled=false` 并返回错误，用户可一键重试。
- `mcp_set_enabled(false)`：取消 `CancellationToken`、等待监听任务退出、写 `mcp.json` 并清除错误状态。
- `mcp_rotate_token`：等待旧监听退出、短暂延时后生成新 token 并重启服务（旧会话全部失效）；重启失败时回退 `enabled=false`。
- 应用退出即进程退出，无需额外清理。

### 3.5 并发与一致性

- MCP 笔记写入**必须**复用 Tauri 管理的同一个 `Persistence` 实例（通过 `AppHandle::state::<Persistence>()` 获取），与 UI 命令共享内部 Mutex，避免 `document-catalog.json` 的丢失更新。
- 工具执行放在 `spawn_blocking` 中，`Persistence` 的同步磁盘操作不阻塞 Tokio worker。
- 配置写入使用 `storage::write_atomic`。

## 4. 工具契约

命名使用 snake_case；结果统一为 JSON 文本（`content[0].text`），失败时 `isError=true` 且文本为 `{"code","message","paths"}`（Persistence 错误）或 `{"code":"InvalidArgument","message"}`。

工具注解：
- 只读：`readOnlyHint=true`；
- 删除：`destructiveHint=true`；
- 写后结果幂等或至少可安全重试的（列表/读取/移动目标确定）标注 `idempotentHint`。

### 4.1 笔记工具

| 工具 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `library_info` | 无 | `{ storage_path, extra_folders, note_count, roots }` | 只读；`roots = [storage_path, ...extra_folders]` |
| `note_list` | `{ folder?: string, recursive?: boolean=false, limit?: number=200 }` | `{ entries: [{ kind: "folder"\|"note", path, title?, size?, modified_at? }], truncated }` | `folder` 缺省为库根；跳过隐藏目录；只列 `.md/.markdown/.txt` |
| `note_read` | `{ path }` | `NoteContent { id, content, disk_version, encoding, read_only }` | 加密/PDF 返回结构化错误 |
| `note_search` | `{ query, folder?: string, limit?: number=20 }` | `{ results: [{ title, path, modified_at, snippet? }] }` | 复用 `services::search`；snippet 为命中处前后约 80 字符，读取失败时省略 |
| `note_create` | `{ folder, title, content?: string }` | `{ path, disk_version }` | 文件夹必须在库内；标题经 Persistence 校验；有内容时创建后立即写入 |
| `note_write` | `{ path, content, expected_version }` | `{ path, disk_version }` | **必须**携带从 `note_read` 得到的版本；冲突返回 `VersionConflict`，禁止静默覆盖 |
| `note_edit` | `{ path, old_text, new_text, replace_all?: boolean=false }` | `{ path, disk_version, replacements }` | `old_text` 必须唯一命中（`replace_all=false` 时），否则报错并给出出现次数；基于读取版本 CAS 写入 |
| `note_append` | `{ path, text }` | `{ path, disk_version }` | 若原文不以换行结尾且追加内容非空，先补一个 `\n` |
| `note_move` | `{ path, target_folder, allow_warnings?: boolean }` | `{ path }` | 目标文件夹必须已存在且在库内；`allow_warnings` 用于确认有无法核验附件引用的移动 |
| `note_rename` | `{ path, new_title, allow_warnings?: boolean }` | `{ path }` | 保留原扩展名规则由 Persistence 处理 |
| `note_delete` | `{ path }` | `{ path, trashed: true, trash_id }` | 仅接受文件；必须成功 capture 到应用回收站才删除，目录/超过回收站上限的文件拒绝 |

### 4.2 主题工具

| 工具 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `theme_list` | 无 | `{ mode, theme_id, built_in: ThemeDefinition[], custom: ThemeDefinition[] }` | 只读；内置主题返回完整 token 定义，与 `theme_get` 一致 |
| `theme_get` | `{ id }` | `ThemeDefinition` | 内置来自 `theme-catalog.json`；自定义来自 `config.custom_themes` |
| `theme_apply` | `{ mode?: "system"\|"light"\|"dark", theme_id?: string }` | `{ mode, theme_id }` | 至少提供一个参数；`theme_id` 必须是内置或自定义 id |
| `theme_save` | `{ theme: ThemeDefinition }` | `{ theme, theme_id, custom_themes }` | upsert；`id` 不得与内置冲突；校验 `shared/light/dark` 为非空字符串映射且 key 以 `--` 开头；若 id 为当前主题则自动生效 |
| `theme_delete` | `{ id }` | `{ theme_id, custom_themes }` | 仅自定义；删除的是当前主题时回退 `paper-ink`（与 ThemeSettings 一致） |

`ThemeDefinition` 结构沿用 `src/theme/types.ts`：`{ id, name, description?, builtIn?, shared, light, dark }`。

### 4.3 设置工具

| 工具 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `settings_get` | 无 | 脱敏后的 AppConfig | 排除 `s3_endpoint/s3_bucket/s3_region/s3_public_base` |
| `settings_update` | `{ patch: object }` | 脱敏后的 AppConfig | 仅接受白名单键；未知或禁止键整体拒绝并列出；校验通过后原子写 config.json 并 emit 事件 |

可写白名单（v1）：

```
theme, theme_id, language,
editor_font_family, editor_font_size, preview_font_family, preview_font_size,
code_font_family, show_sidebar, show_notes_list, split_mode,
auto_save_interval, button_display, preview_width, line_ending,
title_font_size, presentation_font_size, line_height, line_spacing, letter_spacing
```

禁止：

```
storage_path, extra_folders, debug_log,
s3_endpoint, s3_bucket, s3_region, s3_public_base,
quick_launch_shortcut, always_on_top, custom_themes
```

`custom_themes` 只能通过主题工具修改；`theme`/`theme_id` 通过 `settings_update` 修改时使用与 `theme_apply` 相同的校验。

### 4.4 服务说明（instructions）

MCP `initialize` 返回的 instructions 包含：

- 笔记库是纯 Markdown；路径必须是绝对路径且位于 `library_info.roots` 内；
- 修改前先 `note_read` 获取 `disk_version`，再 `note_write`/`note_edit`；
- 删除进入回收站，不是永久删除；
- 加密笔记与 PDF 不支持；
- 主题/设置修改会立即在应用中生效。

## 5. 安全模型

- **监听**：仅 `127.0.0.1`。rmcp 默认 `allowed_hosts` 只接受 loopback，阻断 DNS rebinding；不配置浏览器 `allowed_origins`（Agent 不是浏览器）。
- **认证**：所有请求必须携带 `Authorization: Bearer <token>`；token 为 hex 字符串，校验采用逐字节 XOR 累积的常量时间比较。失败返回 HTTP 401，不进入 MCP 处理。
- **路径**：所有笔记路径 canonicalize 后在 `storage_path` 或 `extra_folders` 前缀内；新建文件校验其父目录；越界返回 `{"code":"OutOfScope"}`。
- **写入**：全部经 `Persistence`，继承版本历史、文件锁、目录事务与回收站。
- **冲突**：`note_write`/`note_edit`/`note_append` 一律 CAS；不提供 force 覆盖。
- **不支持文档**：加密笔记、PDF、旧编码不可写文档统一返回结构化错误，提示用户在应用中处理。
- **设置**：白名单 + 范围/枚举校验；不暴露 S3 与路径类字段。
- **开关**：默认关闭；token 可轮换；设置页展示安全说明。

## 6. 前端改动

### 6.1 设置页「Agent 集成」

`SettingsDialog` 新增 tab `agent`，组件 `AgentSettings.tsx`：

- 开关「启用本地 MCP 服务」→ `mcp_set_enabled`；
- 状态行：运行中（端点）/ 已停止 / 启动失败（错误信息）；组件挂载与操作后刷新；
- Token 不直接展示（避免肩窥），只通过「复制 MCP 客户端配置」提供；支持「重新生成」。
- 「复制 MCP 客户端配置」：写入剪贴板

```json
{
  "mcpServers": {
    "miaoyan": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:27123/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

（Qoder / Claude Code 使用 `streamable-http`；Cursor 等客户端若要求 `http`，仅替换 `type` 值。）

- 安全说明：仅本机监听；笔记写入进回收站；设置仅白名单。
- 新增 i18n key（en / zh-Hans / zh-Hant / es / ja 同步，`i18n-parity` 测试约束）。

### 6.2 配置热更新

- 新增监听 `miaoyan://config-changed`（payload 为完整 AppConfig）。
- `settings-store` 新增 `applyExternalConfig(config)`：更新 `config` 与 `storageRevision`（storage_path 不变，无需重扫），不触发保存；主题/语言/布局由现有 effect 自动生效。
- 若设置对话框正打开且存在未保存的主题草稿，保留草稿（`dirty` 优先），仅更新已保存基线。

### 6.3 笔记热更新

无需新增事件：MCP 写入触发既有文件 watcher → `fs-change` → `UnifiedTree` 防抖 → `notes-store.reloadOpenTabs`；dirty 会话不被覆盖（保持现有 CAS 保护）。

## 7. 共享契约与防漂移

### 7.1 `shared/settings-spec.json`

```json
{
  "numeric": {
    "editor_font_size": [8, 96],
    "preview_font_size": [8, 96],
    "auto_save_interval": [0, 3600000],
    "title_font_size": [12, 48],
    "presentation_font_size": [16, 72],
    "line_height": [1, 3],
    "line_spacing": [0.5, 10],
    "letter_spacing": [0, 2]
  },
  "integer": ["auto_save_interval"],
  "choices": {
    "theme": ["system", "light", "dark"],
    "language": ["en", "zh-Hans", "zh-Hant", "es", "ja"],
    "split_mode": ["editor", "preview", "split"],
    "button_display": ["always", "hover", "hide"],
    "preview_width": ["600", "800", "1000", "1200", "1400", "full"],
    "line_ending": ["lf", "crlf"],
    "image_upload_service": ["none", "picgo", "upic", "picsee", "piclist", "s3"]
  },
  "mcpWritable": ["theme", "theme_id", "language", "editor_font_family", "editor_font_size", "preview_font_family", "preview_font_size", "code_font_family", "show_sidebar", "show_notes_list", "split_mode", "auto_save_interval", "button_display", "preview_width", "line_ending", "title_font_size", "presentation_font_size", "line_height", "line_spacing", "letter_spacing"],
  "mcpBlocked": ["storage_path", "extra_folders", "debug_log", "s3_endpoint", "s3_bucket", "s3_region", "s3_public_base", "quick_launch_shortcut", "always_on_top", "custom_themes"]
}
```

- 前端 `settings-store.ts` 改为从该 JSON 派生 `numericSettings`、`choiceSettings`（行为不变，逐步用 `invalidSetting` 校验）。
- Rust `settings_spec.rs` 用 `include_str!("../../../shared/settings-spec.json")` 解析；两端各自做类型化封装。
- 新增 Node 测试 `tests/settings-spec.test.mjs`：JSON 中的 `numeric`/`choices` 键必须与前端 `defaultConfig` 键一致；`mcpWritable` 与 `mcpBlocked` 不重叠；Rust 侧另用 cargo 测试断言同一 JSON 的键都能在 `AppConfig` 上反序列化。

### 7.2 内置主题目录 `src-tauri/assets/theme-catalog.json`

- 生成脚本 `scripts/theme-catalog.mjs`：用 esbuild（随 Vite 安装）打包 `src/theme/presets.ts` 为 ESM → 动态 import → 取 `BUILTIN_THEMES` → 写 JSON `{ generated_from: "...", themes: [...] }`。
- Rust `theme_catalog.rs`：`include_str!` + `serde_json` 解析，进程内 `OnceLock` 缓存。
- 新增 Node 测试 `tests/theme-catalog.test.mjs`：重新生成并与仓库内资产深比较，防止 TS 侧新增/修改主题后 Rust 侧漂移。
- 生成物必须提交；测试失败时运行 `node scripts/theme-catalog.mjs` 更新。

## 8. 错误处理

- `PersistenceError` 序列化为 `{code,message,paths,recovery_id?,warnings?}`（`ToolError` 保留 `recovery_id` 与 `warnings`，Agent 可据此提示用户或带 `allow_warnings` 重试 move/rename）。
- 参数校验错误统一 `code: "InvalidArgument"`，消息给出可操作提示（例如「先调用 note_read 获取 disk_version」）。
- 越界 `code: "OutOfScope"`，消息包含允许的根路径。
- 端口绑定失败：`mcp_status.error` 返回可读原因（含端口号）。
- 工具 panic 不应发生；`spawn_blocking` 的 JoinError 映射为 `code: "Internal"`。

## 9. 测试计划

### 9.1 Rust 单元测试

- `settings_spec`：合法/非法数值、枚举、整数约束、白名单/禁止键。
- `scoped`：库内、额外根、`..` 越界、Windows 大小写、非存在路径父目录校验。
- `tools::notes`（直接调用内部函数 + 临时 `Persistence`）：create→read→edit→append→write→move→rename→delete 全链路；版本冲突报错；唯一匹配失败报出现次数；加密/PDF 拒绝。
- 主题：内置 id 校验、内置 id 冲突拒绝、删除回退、token 映射校验。
- 认证：正确 token 通过、缺失/错误 token 401。

### 9.2 Rust 集成测试

- 临时目录作为 config_dir 与库根，起服务于随机端口（测试专用端口参数），用 `rmcp` client（dev-dependency 开启 client + reqwest 传输）完成：initialize → tools/list 数量与名称 → 401 拒绝 → `note_create` + `note_read` + `note_edit` → `settings_update(language)` → `theme_apply`。

### 9.3 Node 测试

- `tests/theme-catalog.test.mjs`（生成物 parity）。
- `tests/settings-spec.test.mjs`（JSON 键覆盖 AppConfig 默认值键；禁止键不重叠可写键）。
- 既有 `i18n-parity`、`settings-store` 测试保持通过。

### 9.4 真机验收（必须）

1. `npm run tauri dev` 启动应用；设置页开启 MCP，复制配置。
2. 用脚本以 Bearer token 调 `initialize`、`tools/list`。
3. `note_create` 新建一篇 → UI 树 400ms 内出现；打开该笔记后 `note_edit` → 编辑器自动刷新（非 dirty）。
4. `settings_update` 切语言/字号 → UI 立即生效且无需重启。
5. `theme_apply` 切内置主题 → 界面配色立即变化。
6. `note_delete` → 笔记进应用回收站，可在回收站恢复。
7. 错误路径：错误 token 401；越界路径拒绝；旧版本写冲突报错。

## 10. 验收标准

- [ ] 设置页可开关 MCP、显示状态、复制可直接使用的客户端配置、轮换 token。
- [ ] 18 个工具在 `tools/list` 中可见，描述包含路径/版本/安全约束。
- [ ] 所有笔记写入经过 `Persistence`，版本历史、冲突检测、回收站行为与 UI 一致。
- [ ] 主题与白名单设置修改后，运行中的应用即时生效。
- [ ] 仅 loopback 监听；所有请求校验 token；库外路径拒绝。
- [ ] `cargo test`、`npm test` 全绿；新增 parity 测试通过。
- [ ] 真机验收 7 步全部通过并记录证据。

## 11. 风险与后续

- **配置写竞争**：前端设置保存与 MCP 写 config 可能交错。通过 `config-changed` 立即回灌 store 缩小窗口；不做文件级锁（保持简单）。若后续出现丢失更新，再引入版本号。
- **Watcher 时效**：笔记热更新依赖 watcher 防抖（约 400ms），可接受；若未来要求即时，再补 MCP 专用事件。
- **跨平台**：Windows 大小写与 UNC 路径需在 `scoped` 单测覆盖；macOS/Windows 真机各验一次。
- **后续可加**：加密笔记密码参数、附件工具、可配置端口、stdio 桥接、应用内打开笔记的工具。