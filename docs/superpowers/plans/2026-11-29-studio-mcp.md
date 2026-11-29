# MiaoYan Studio MCP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 MiaoYan 应用进程内提供本地 Streamable HTTP MCP 服务（127.0.0.1:27123），向 Agent 暴露笔记读写/搜索编辑、主题与白名单设置，写入统一经过应用 `Persistence`。

**Architecture:** Rust 侧新增 `src-tauri/src/mcp/` 模块：`rmcp 3.9` 实现 MCP 协议，`axum 0.8` 提供 HTTP 与 Bearer 认证；工具层调用 `Persistence`（与 UI 共享同一 `Arc` 实例）与 `config.json` 原子写，配置变更通过 `miaoyan://config-changed` 事件即时回灌前端。设置契约与内置主题目录作为前后端共享资产，分别由 Node 测试与生成脚本防漂移。

**Tech Stack:** Rust（Tauri 2、tokio、rmcp 3.9、axum 0.8、serde/schemars）、React 19 + TypeScript + Zustand、Node 测试（node:test、esbuild）。

**Spec:** `docs/superpowers/specs/2026-11-29-studio-mcp-design.md`

## Global Constraints

- 服务只监听 `127.0.0.1:27123`；每个请求必须携带 `Authorization: Bearer <token>`；默认关闭。
- 所有笔记写入必须经应用管理的同一个 `Persistence` 实例（本计划先把它改为 `Arc<Persistence>` 管理）。
- 笔记路径必须 canonicalize 后位于 `storage_path` 或 `extra_folders` 内；返回给客户端的路径必须剥离 Windows `\\?\` 前缀。
- `note_write`/`note_edit`/`note_append` 一律 CAS（`expected_version`）；冲突不得静默覆盖。
- 删除必须进应用回收站（`TrashStore::capture` + `Persistence::delete`），失败回滚 capture。
- 设置只允许 `shared/settings-spec.json` 的 `mcpWritable`，且不得与 `mcpBlocked` 重叠；读取时剔除 `s3_*`。
- 内置主题只能来自 `src-tauri/assets/theme-catalog.json`（由脚本生成，不手改）；自定义主题 id 不得与内置冲突。
- 加密笔记、PDF 写入返回结构化错误，不尝试绕过。
- 新增 UI 文案必须五语言（en / zh-Hans / zh-Hant / es / ja）齐全，`tests/i18n-parity.test.mjs` 必须通过。
- 验证命令：`cargo test --manifest-path src-tauri/Cargo.toml`、`npm test`、`npm run build`。
- 仓库基线存在大量未提交 WIP：**只提交本任务纯新增文件**；对既有文件的修改随用户 WIP 保留，收尾时列出清单，不整批提交。

---

## Task 1: 共享设置契约与前端派生

**Files:**
- Create: `shared/settings-spec.json`
- Modify: `src/stores/settings-store.ts:62-74`
- Modify: `tests/helpers/load-typescript.mjs:36-42`
- Test: `tests/settings-spec.test.mjs`

**Interfaces:**
- Consumes: 现有 `defaultConfig`（键集合以 store 初始状态为准）。
- Produces: `shared/settings-spec.json`（Rust `include_str!` 直接读取）；`numericSettings`/`choiceSettings` 从该文件派生。

- [ ] **Step 1: 写失败测试**

Create `tests/settings-spec.test.mjs`:

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const spec = JSON.parse(readFileSync(fileURLToPath(new URL('../shared/settings-spec.json', import.meta.url)), 'utf8'));

function defaults() {
  const load = createTypeScriptLoader({ invoke: async () => { throw new Error('unexpected invoke'); }, setTimeout, clearTimeout, window: { dispatchEvent() {} } });
  const { useSettingsStore } = load(fileURLToPath(new URL('../src/stores/settings-store.ts', import.meta.url)));
  return useSettingsStore.getState().config;
}

test('numeric and choice rules only reference real settings keys', () => {
  const config = defaults();
  for (const key of [...Object.keys(spec.numeric), ...Object.keys(spec.choices)]) {
    assert.ok(key in config, `unknown settings key: ${key}`);
  }
  for (const key of spec.integer) assert.ok(key in spec.numeric, `integer key without range: ${key}`);
});

test('choice defaults are always allowed values', () => {
  const config = defaults();
  for (const [key, choices] of Object.entries(spec.choices)) {
    assert.ok(choices.length > 0, `${key} has no choices`);
    assert.ok(choices.includes(config[key]), `${key} default is not a valid choice`);
  }
});

test('mcp writable and blocked lists are disjoint and refer to real keys', () => {
  const config = defaults();
  const writable = new Set(spec.mcpWritable);
  for (const key of spec.mcpBlocked) {
    assert.ok(key in config, `unknown blocked key: ${key}`);
    assert.ok(!writable.has(key), `${key} is both writable and blocked`);
  }
  for (const key of spec.mcpWritable) assert.ok(key in config, `unknown writable key: ${key}`);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/settings-spec.test.mjs`
Expected: FAIL（`shared/settings-spec.json` 不存在，读取抛错）。

- [ ] **Step 3: 创建共享契约**

Create `shared/settings-spec.json`:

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
  "mcpWritable": [
    "theme", "theme_id", "language",
    "editor_font_family", "editor_font_size", "preview_font_family", "preview_font_size",
    "code_font_family", "show_sidebar", "show_notes_list", "split_mode",
    "auto_save_interval", "button_display", "preview_width", "line_ending",
    "title_font_size", "presentation_font_size", "line_height", "line_spacing", "letter_spacing"
  ],
  "mcpBlocked": [
    "storage_path", "extra_folders", "debug_log",
    "s3_endpoint", "s3_bucket", "s3_region", "s3_public_base",
    "quick_launch_shortcut", "always_on_top", "custom_themes"
  ]
}
```

- [ ] **Step 4: 前端改为从契约派生**

在 `src/stores/settings-store.ts` 顶部加入：

```ts
import settingsSpec from '../../shared/settings-spec.json';
```

把现有 `const numericSettings ...` 与 `const choiceSettings ...` 两个字面量（约 62-74 行）替换为：

```ts
const numericSettings = settingsSpec.numeric as Partial<Record<keyof AppConfig, [number, number]>>;
const choiceSettings = settingsSpec.choices as Partial<Record<keyof AppConfig, string[]>>;
```

- [ ] **Step 5: 测试加载器支持 JSON 导入**

在 `tests/helpers/load-typescript.mjs` 的 `require` 相对路径分支中，`.ts` 候选之前加入：

```js
      if (id.startsWith('.')) {
        const target = resolve(dirname(filename), id);
        if (target.endsWith('.json')) return JSON.parse(readFileSync(target, 'utf8'));
        for (const candidate of [target, `${target}.ts`, resolve(target, 'index.ts')]) {
          if (existsSync(candidate) && candidate.endsWith('.ts')) return load(candidate);
        }
      }
```

（保持原有 `if (id.startsWith('.'))` 结构时，把 JSON 分支插到其第一行。）

- [ ] **Step 6: 运行测试确认通过**

Run: `node --test tests/settings-spec.test.mjs tests/settings-store.test.mjs`
Expected: PASS（两组测试都通过）。

- [ ] **Step 7: 提交（仅纯新增文件）**

```bash
git add shared/settings-spec.json tests/settings-spec.test.mjs
git commit -m "test: share settings spec between store and MCP"
```

`src/stores/settings-store.ts` 与 `tests/helpers/load-typescript.mjs` 已有基线 WIP，本任务不提交它们。

---

## Task 2: 内置主题目录资产

**Files:**
- Create: `scripts/theme-catalog.mjs`
- Create: `src-tauri/assets/theme-catalog.json`（生成物）
- Test: `tests/theme-catalog.test.mjs`

**Interfaces:**
- Consumes: `src/theme/presets.ts` 的 `BUILTIN_THEMES`。
- Produces: `src-tauri/assets/theme-catalog.json`，结构 `{ "generated_from": "src/theme/presets.ts", "themes": ThemeDefinition[] }`；Rust 侧 `include_str!` 读取。

- [ ] **Step 1: 写失败测试**

Create `tests/theme-catalog.test.mjs`:

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalog } from '../scripts/theme-catalog.mjs';

test('committed theme catalog matches the TypeScript presets', async () => {
  const asset = JSON.parse(readFileSync(fileURLToPath(new URL('../src-tauri/assets/theme-catalog.json', import.meta.url)), 'utf8'));
  assert.deepEqual(await catalog(), asset);
});

test('catalog carries the three built-in themes with full token maps', async () => {
  const data = await catalog();
  assert.deepEqual(data.themes.map(theme => theme.id).sort(), ['apple', 'liquid-glass', 'paper-ink'].sort());
  for (const theme of data.themes) {
    assert.equal(theme.builtIn, true);
    for (const scope of ['shared', 'light', 'dark']) {
      assert.ok(Object.keys(theme[scope]).length > 0, `${theme.id} ${scope} is empty`);
    }
  }
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/theme-catalog.test.mjs`
Expected: FAIL（`scripts/theme-catalog.mjs` 不存在）。

- [ ] **Step 3: 实现生成脚本**

Create `scripts/theme-catalog.mjs`:

```js
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function loadBuiltinThemes() {
  const result = await build({
    entryPoints: ['src/theme/presets.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return module.BUILTIN_THEMES;
}

export async function catalog() {
  return { generated_from: 'src/theme/presets.ts', themes: await loadBuiltinThemes() };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const data = await catalog();
  writeFileSync('src-tauri/assets/theme-catalog.json', `${JSON.stringify(data, null, 2)}\n`);
  console.log(`wrote src-tauri/assets/theme-catalog.json (${data.themes.length} themes)`);
}
```

- [ ] **Step 4: 生成资产**

Run: `node scripts/theme-catalog.mjs`
Expected: 输出 `wrote src-tauri/assets/theme-catalog.json (3 themes)`。

- [ ] **Step 5: 运行测试确认通过**

Run: `node --test tests/theme-catalog.test.mjs`
Expected: PASS。

- [ ] **Step 6: 提交（纯新增）**

```bash
git add scripts/theme-catalog.mjs src-tauri/assets/theme-catalog.json tests/theme-catalog.test.mjs
git commit -m "feat: generate built-in theme catalog for MCP"
```

---

## Task 3: Persistence 改为 Arc 共享

**Files:**
- Modify: `src-tauri/src/lib.rs:31`
- Modify: `src-tauri/src/commands/mod.rs:214-312,939-944,1014-1016,1055`

**Interfaces:**
- Consumes: 现有 `Persistence`（`services::persistence`）。
- Produces: 受管状态类型 `Arc<Persistence>`；此后 MCP 通过 `app.state::<Arc<Persistence>>().inner().clone()` 共享同一实例。命令签名对外不变（invoke 参数不变）。

- [ ] **Step 1: 写失败测试（编译级约束）**

在 `src-tauri/src/mcp/` 尚未创建前，先在 `src-tauri/src/lib.rs` 的同级新增测试不方便；改为用一个临时断言测试验证受管类型：

在 `src-tauri/src/services/persistence_tests.rs` 末尾追加（该文件已能访问 crate 内部）：

```rust
#[test]
fn persistence_is_send_and_sync_for_shared_state() {
    fn assert_shared<T: Send + Sync + 'static>() {}
    assert_shared::<std::sync::Arc<crate::services::persistence::Persistence>>();
}
```

- [ ] **Step 2: 运行确认基线通过（此测试是编译约束，不是 RED）**

Run: `cargo test --manifest-path src-tauri/Cargo.toml persistence_is_send_and_sync_for_shared_state`
Expected: PASS（若失败说明 `Persistence` 不能跨线程共享，整个方案需要回退设计）。

- [ ] **Step 3: lib.rs 改为管理 Arc**

将：

```rust
        .manage(services::persistence::Persistence::new(services::storage::get_config_dir()))
```

改为：

```rust
        .manage(std::sync::Arc::new(services::persistence::Persistence::new(services::storage::get_config_dir())))
```

- [ ] **Step 4: commands 状态类型改为 Arc**

把 `src-tauri/src/commands/mod.rs` 中 13 处 `tauri::State<'_, Persistence>` 全部替换为 `tauri::State<'_, std::sync::Arc<Persistence>>`（方法调用依靠 Deref 自动解引用，无需改方法体）。

把 `run_persistence` 的闭包调用：

```rust
    tauri::async_runtime::spawn_blocking(move || operation(&app.state::<Persistence>()))
```

改为：

```rust
    tauri::async_runtime::spawn_blocking(move || operation(app.state::<std::sync::Arc<Persistence>>().as_ref()))
```

- [ ] **Step 5: 编译并跑 Rust 测试**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: 全部 PASS（编译通过，现有测试不回归）。

- [ ] **Step 6: 提交**

本任务只改既有文件且这些文件带有基线 WIP，不提交；在收尾清单中记录 `lib.rs`、`commands/mod.rs` 的本次改动。

---

## Task 4: MCP 契约模块（settings_spec / scoped / theme_catalog / context）

**Files:**
- Create: `src-tauri/src/mcp/mod.rs`
- Create: `src-tauri/src/mcp/context.rs`
- Create: `src-tauri/src/mcp/settings_spec.rs`
- Create: `src-tauri/src/mcp/scoped.rs`
- Create: `src-tauri/src/mcp/theme_catalog.rs`
- Create: `src-tauri/src/mcp/test_support.rs`
- Modify: `src-tauri/src/lib.rs:1-4`（`mod mcp;`）
- Modify: `src-tauri/Cargo.toml`（依赖）
- Test: 各模块内 `#[cfg(test)] mod tests`

**Interfaces:**
- Produces:
  - `mcp::context::McpContext { persistence: Arc<Persistence>, config_dir: PathBuf, emitter: Option<tauri::AppHandle> }`，方法 `config() -> Result<AppConfig, ToolError>`、`save_config(&AppConfig) -> Result<(), ToolError>`、`config_path()`。
  - `mcp::context::ToolError { code: String, message: String, paths: Vec<String> }` + `to_result()`、`From<PersistenceError>`。
  - `mcp::settings_spec::{SPEC, is_writable, validate_patch}`。
  - `mcp::scoped::{roots, resolve, clean}`。
  - `mcp::theme_catalog::{ThemeDefinition, builtin, find}`。

- [ ] **Step 1: 加依赖并创建模块骨架**

`src-tauri/Cargo.toml` 的 `[dependencies]` 追加：

```toml
rmcp = { version = "3.9", features = ["server", "macros", "transport-streamable-http-server"] }
axum = "0.8"
tokio-util = "0.7"
```

`[dev-dependencies]` 追加：

```toml
[dev-dependencies]
rmcp = { version = "3.9", features = ["client", "transport-streamable-http-client-reqwest", "reqwest"] }
```

`src-tauri/src/lib.rs` 顶部加入 `mod mcp;`。

Create `src-tauri/src/mcp/mod.rs`:

```rust
pub mod context;
pub mod scoped;
pub mod settings_spec;
pub mod theme_catalog;

#[cfg(test)]
pub mod test_support;
```

- [ ] **Step 2: 写失败测试（settings_spec）**

Create `src-tauri/src/mcp/settings_spec.rs` 仅含测试与占位签名，随后运行确认 RED：

```rust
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
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::settings_spec`
Expected: FAIL（`validate_patch` 未定义）。

- [ ] **Step 3: 实现 settings_spec**

在测试模块前加入：

```rust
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
    serde_json::from_str(include_str!("../../../shared/settings-spec.json")).expect("valid settings spec")
});

pub fn is_writable(key: &str) -> bool {
    SPEC.mcp_writable.iter().any(|item| item == key) && !SPEC.mcp_blocked.iter().any(|item| item == key)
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
```

注意：`show_sidebar` 是布尔键，不在 numeric/choices 中；`validate_patch` 只做类型与白名单基础校验，布尔类型由 Task 7 的 `settings_update` 用 serde 反序列化兜底（本测试里 `"show_sidebar": "yes"` 的断言通过 `== false` 表达“允许过基础校验、后续 serde 拒绝”）。

- [ ] **Step 4: 写 scoped/theme_catalog/context 的失败测试**

Create `src-tauri/src/mcp/scoped.rs` 占位 + 测试：

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::test_support::{TempDir, config_with_library};

    #[test]
    fn accepts_library_and_extra_roots_and_rejects_escapes() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(library.join("nested")).unwrap();
        std::fs::write(library.join("nested/note.md"), "x").unwrap();
        let config = config_with_library(&library, &[]);
        let inside = resolve(library.join("nested/note.md").to_string_lossy().as_ref(), &config).unwrap();
        assert!(inside.ends_with("note.md"));
        assert!(resolve(library.join("nested/missing.md").to_string_lossy().as_ref(), &config).is_ok());
        assert!(resolve(library.join("../escape.md").to_string_lossy().as_ref(), &config).is_err());
        assert!(resolve(library.join("nested/../../escape.md").to_string_lossy().as_ref(), &config).is_err());
    }

    #[test]
    fn extra_folders_are_in_scope() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        let extra = dir.path().join("extra");
        std::fs::create_dir_all(&library).unwrap();
        std::fs::create_dir_all(&extra).unwrap();
        let config = config_with_library(&library, &[extra.clone()]);
        assert!(resolve(extra.join("a.md").to_string_lossy().as_ref(), &config).is_ok());
        assert!(resolve(dir.path().join("outside.md").to_string_lossy().as_ref(), &config).is_err());
    }

    #[test]
    fn relative_paths_are_rejected() {
        let dir = TempDir::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        let config = config_with_library(&library, &[]);
        assert!(resolve("note.md", &config).is_err());
    }
}
```

Create `src-tauri/src/mcp/theme_catalog.rs` 占位 + 测试：

```rust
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
```

Create `src-tauri/src/mcp/test_support.rs`:

```rust
use std::path::{Path, PathBuf};

pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        let path = std::env::temp_dir().join(format!("miaoyan-mcp-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn config_with_library(library: &Path, extras: &[PathBuf]) -> crate::models::AppConfig {
    let mut config = crate::models::AppConfig::default();
    config.storage_path = library.display().to_string();
    config.extra_folders = extras.iter().map(|path| path.display().to_string()).collect();
    config
}
```

Create `src-tauri/src/mcp/context.rs` 占位（仅类型，供后续任务）：

```rust
use std::path::{Path, PathBuf};
use std::sync::Arc;

use rmcp::model::CallToolResult;
use serde::Serialize;

use crate::models::AppConfig;
use crate::services::{persistence::Persistence, persistence::PersistenceError, storage};

#[derive(Debug, Clone, Serialize)]
pub struct ToolError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub paths: Vec<String>,
}

impl ToolError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.to_string(), message: message.into(), paths: Vec::new() }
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
        }
    }
}

pub type ToolResult = Result<serde_json::Value, ToolError>;

pub fn ok(value: serde_json::Value) -> CallToolResult {
    CallToolResult::success(vec![rmcp::model::ContentBlock::text(
        serde_json::to_string_pretty(&value).unwrap_or_default(),
    )])
}

#[derive(Clone)]
pub struct McpContext {
    pub persistence: Arc<Persistence>,
    pub config_dir: PathBuf,
    pub emitter: Option<tauri::AppHandle>,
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
        if let Some(app) = &self.emitter {
            let _ = tauri::Emitter::emit(app, "miaoyan://config-changed", config);
        }
        Ok(())
    }

    pub fn custom_themes(&self, config: &AppConfig) -> Result<Vec<crate::mcp::theme_catalog::ThemeDefinition>, ToolError> {
        serde_json::from_value(config.custom_themes.clone())
            .map_err(|error| ToolError::new("InvalidConfig", format!("custom_themes is invalid: {error}")))
    }

    pub fn set_custom_themes(&self, config: &mut AppConfig, themes: &[crate::mcp::theme_catalog::ThemeDefinition]) -> Result<(), ToolError> {
        config.custom_themes = serde_json::to_value(themes)
            .map_err(|error| ToolError::new("InvalidConfig", error.to_string()))?;
        Ok(())
    }

    pub fn trash(&self) -> crate::services::trash::TrashStore {
        crate::services::trash::TrashStore::new(self.config_dir.join("trash"))
    }

    pub fn from_app(app: &tauri::AppHandle) -> Self {
        use tauri::Manager;
        let persistence = app.state::<Arc<Persistence>>().inner().clone();
        Self {
            persistence,
            config_dir: storage::get_config_dir(),
            emitter: Some(app.clone()),
        }
    }
}
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::`
Expected: 编译失败（`resolve`/`builtin`/`ThemeDefinition` 未定义）→ 属于 RED。

- [ ] **Step 5: 实现 scoped / theme_catalog**

`src-tauri/src/mcp/scoped.rs` 实现（放在测试前）：

```rust
use std::path::{Component, Path, PathBuf};

use crate::models::AppConfig;

pub fn clean(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let text = path.to_string_lossy();
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path.to_path_buf()
}

fn lexical(path: &Path) -> PathBuf {
    let mut output = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                output.pop();
            }
            Component::CurDir => {}
            other => output.push(other.as_os_str()),
        }
    }
    output
}

fn canonical_allow_missing(path: &Path) -> std::io::Result<PathBuf> {
    let mut existing = path.to_path_buf();
    let mut suffix = Vec::new();
    while !existing.exists() {
        let name = existing
            .file_name()
            .map(|name| name.to_owned())
            .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "path has no parent"))?;
        suffix.push(name);
        existing = existing
            .parent()
            .map(|parent| parent.to_path_buf())
            .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "path has no root"))?;
    }
    let mut result = std::fs::canonicalize(existing)?;
    for name in suffix.into_iter().rev() {
        result.push(name);
    }
    Ok(result)
}

pub fn roots(config: &AppConfig) -> Vec<PathBuf> {
    std::iter::once(config.storage_path.clone())
        .chain(config.extra_folders.clone())
        .filter(|path| !path.trim().is_empty())
        .filter_map(|path| std::fs::canonicalize(path).ok())
        .collect()
}

pub fn resolve(input: &str, config: &AppConfig) -> Result<PathBuf, String> {
    if config.storage_path.trim().is_empty() {
        return Err("library is not configured".to_string());
    }
    let path = Path::new(input);
    if !path.is_absolute() {
        return Err(format!("path must be absolute: {input}"));
    }
    let allowed = roots(config);
    if allowed.is_empty() {
        return Err("library roots are unavailable".to_string());
    }
    let candidate = canonical_allow_missing(&lexical(path)).map_err(|error| format!("invalid path: {error}"))?;
    if !allowed.iter().any(|root| candidate == *root || candidate.starts_with(root)) {
        return Err(format!("path is outside the library: {input}"));
    }
    Ok(clean(&candidate))
}
```

`src-tauri/src/mcp/theme_catalog.rs` 实现：

```rust
use std::collections::BTreeMap;
use std::sync::LazyLock;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, rmcp::schemars::JsonSchema)]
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
    &CATALOG
}

pub fn find(id: &str) -> Option<&'static ThemeDefinition> {
    CATALOG.iter().find(|theme| theme.id == id)
}
```

注意 `builtin()` 返回 `&'static [ThemeDefinition]` 依赖 LazyLock deref；如编译器要求显式切片，写 `CATALOG.as_slice()`。

- [ ] **Step 6: 运行测试确认通过**

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::`
Expected: PASS（settings_spec / scoped / theme_catalog 全部通过）。

- [ ] **Step 7: 提交（纯新增文件）**

```bash
git add src-tauri/src/mcp/mod.rs src-tauri/src/mcp/context.rs src-tauri/src/mcp/settings_spec.rs src-tauri/src/mcp/scoped.rs src-tauri/src/mcp/theme_catalog.rs src-tauri/src/mcp/test_support.rs
git commit -m "feat: add MCP contracts for settings, paths and themes"
```

`Cargo.toml`、`lib.rs`、`Cargo.lock` 因含基线 WIP 不提交。

---

## Task 5: 笔记操作核心（CRUD + 冲突 + 回收站）

**Files:**
- Create: `src-tauri/src/mcp/ops/mod.rs`
- Create: `src-tauri/src/mcp/ops/notes.rs`
- Modify: `src-tauri/src/mcp/mod.rs`（`pub mod ops;`）
- Test: `src-tauri/src/mcp/ops/notes.rs` 内 `#[cfg(test)]`

**Interfaces:**
- Consumes: `McpContext`、`scoped::resolve`、`Persistence::{read_document, write_document, create_note, delete, move_note, rename}`、`TrashStore`。
- Produces: `ops::notes::{library_info, list, read, create, write, edit, append, move_note, rename, delete}`，签名均为 `(&McpContext, ...) -> ToolResult`；后续 service 任务直接调用。

- [ ] **Step 1: 写失败测试**

Create `src-tauri/src/mcp/ops/mod.rs`:

```rust
pub mod notes;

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
            emitter: None,
        };
        (context, library)
    }
}
```

Create `src-tauri/src/mcp/ops/notes.rs` 仅含测试：

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn create_read_edit_append_write_move_rename_delete_roundtrip() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "first", Some("hello")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        assert!(read(&context, &path).unwrap()["content"].as_str().unwrap().contains("hello"));

        let edited = edit(&context, &path, "hello", "world", false).unwrap();
        assert_eq!(edited["replacements"], 1);
        let appended = append(&context, &path, "tail").unwrap();
        assert!(appended["disk_version"].is_string());

        let document = read(&context, &path).unwrap();
        let version = document["disk_version"].as_str().unwrap().to_string();
        let written = write(&context, &path, "final", &version).unwrap();
        assert!(written["disk_version"].as_str().unwrap() != version);

        let sub = library.join("sub");
        std::fs::create_dir_all(&sub).unwrap();
        let moved = move_note(&context, &path, sub.to_string_lossy().as_ref()).unwrap();
        let moved_path = moved["path"].as_str().unwrap().to_string();
        assert!(moved_path.contains("sub"));
        let renamed = rename(&context, &moved_path, "renamed").unwrap();
        assert!(renamed["path"].as_str().unwrap().ends_with("renamed.md"));

        let deleted = delete(&context, renamed["path"].as_str().unwrap()).unwrap();
        assert_eq!(deleted["trashed"], true);
        assert!(read(&context, renamed["path"].as_str().unwrap()).is_err());
    }

    #[test]
    fn stale_versions_are_rejected_without_writing() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "conflict", Some("one")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        let version = context.persistence.read_document(std::path::Path::new(&path)).unwrap().disk_version;
        context.persistence.write_document(std::path::Path::new(&path), b"two", &version).unwrap();
        let error = write(&context, &path, "three", &version).unwrap_err();
        assert_eq!(error.code, "VersionConflict");
        assert_eq!(context.persistence.read_document(std::path::Path::new(&path)).unwrap().content, "two");
    }

    #[test]
    fn edit_requires_unique_match_unless_replace_all() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let created = create(&context, library.to_string_lossy().as_ref(), "dup", Some("aa aa")).unwrap();
        let path = created["path"].as_str().unwrap().to_string();
        let error = edit(&context, &path, "aa", "bb", false).unwrap_err();
        assert_eq!(error.code, "InvalidArgument");
        assert!(error.message.contains("2"));
        let replaced = edit(&context, &path, "aa", "bb", true).unwrap();
        assert_eq!(replaced["replacements"], 2);
    }

    #[test]
    fn pdf_and_out_of_scope_are_rejected() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let pdf = library.join("doc.pdf");
        std::fs::write(&pdf, b"%PDF-1.7").unwrap();
        assert_eq!(read(&context, pdf.to_string_lossy().as_ref()).unwrap_err().code, "UnsupportedDocument");
        assert_eq!(read(&context, dir.path().join("outside.md").to_string_lossy().as_ref()).unwrap_err().code, "OutOfScope");
    }

    #[test]
    fn list_is_bounded_and_skips_hidden_folders() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        std::fs::create_dir_all(library.join(".secret")).unwrap();
        std::fs::write(library.join(".secret/hidden.md"), "x").unwrap();
        std::fs::write(library.join("visible.md"), "x").unwrap();
        let listed = list(&context, None, true, 10).unwrap();
        let paths = serde_json::to_string(&listed["entries"]).unwrap();
        assert!(paths.contains("visible.md"));
        assert!(!paths.contains("hidden.md"));
    }
}
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::ops::notes`
Expected: FAIL（函数未定义）。

- [ ] **Step 2: 实现 notes ops**

在测试模块前写入完整实现：

```rust
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use walkdir::WalkDir;

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::{scoped, McpContext};
use crate::services::storage;

const NOTE_EXTENSIONS: [&str; 3] = ["md", "markdown", "txt"];

fn is_note(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| NOTE_EXTENSIONS.iter().any(|known| ext.eq_ignore_ascii_case(known)))
        .unwrap_or(false)
}

fn is_hidden(entry: &walkdir::DirEntry) -> bool {
    entry.file_name().to_string_lossy().starts_with('.')
}

fn scoped_note(ctx: &McpContext, input: &str) -> Result<PathBuf, ToolError> {
    let config = ctx.config()?;
    scoped::resolve(input, &config).map_err(|error| ToolError::new("OutOfScope", error))
}

fn guard_supported(path: &Path) -> Result<(), ToolError> {
    if storage::is_pdf_file(path) {
        return Err(ToolError::new("UnsupportedDocument", "PDF files are preview-only and cannot be read or edited through MCP"));
    }
    Ok(())
}

fn path_text(path: &Path) -> String {
    scoped::clean(path).display().to_string()
}

pub fn library_info(ctx: &McpContext) -> ToolResult {
    let config = ctx.config()?;
    let roots = scoped::roots(&config);
    let mut note_count = 0usize;
    for root in &roots {
        note_count += WalkDir::new(root)
            .into_iter()
            .filter_entry(|entry| !is_hidden(entry))
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file() && is_note(entry.path()))
            .count();
    }
    Ok(json!({
        "storage_path": config.storage_path,
        "extra_folders": config.extra_folders,
        "roots": roots.iter().map(|root| path_text(root)).collect::<Vec<_>>(),
        "note_count": note_count,
    }))
}

pub fn list(ctx: &McpContext, folder: Option<&str>, recursive: bool, limit: usize) -> ToolResult {
    let config = ctx.config()?;
    let folder = match folder {
        Some(folder) => scoped::resolve(folder, &config).map_err(|error| ToolError::new("OutOfScope", error))?,
        None => scoped::roots(&config)
            .into_iter()
            .next()
            .ok_or_else(|| ToolError::new("ConfigUnavailable", "library roots are unavailable"))?,
    };
    let depth = if recursive { usize::MAX } else { 1 };
    let mut entries = Vec::new();
    for entry in WalkDir::new(&folder)
        .min_depth(1)
        .max_depth(depth)
        .into_iter()
        .filter_entry(|entry| !is_hidden(entry))
        .filter_map(Result::ok)
    {
        let path = entry.path();
        if entry.file_type().is_dir() {
            entries.push(json!({ "kind": "folder", "path": path_text(path) }));
        } else if entry.file_type().is_file() && is_note(path) {
            let metadata = entry.metadata().ok();
            let modified = metadata
                .as_ref()
                .and_then(|meta| meta.modified().ok())
                .map(|time| chrono::DateTime::<chrono::Utc>::from(time).to_rfc3339());
            let size = metadata.as_ref().map(|meta| meta.len());
            entries.push(json!({
                "kind": "note",
                "path": path_text(path),
                "title": path.file_stem().unwrap_or_default().to_string_lossy(),
                "size": size,
                "modified_at": modified,
            }));
        }
    }
    entries.sort_by(|left, right| {
        let left_key = (left["kind"].as_str().unwrap_or(""), left["path"].as_str().unwrap_or(""));
        let right_key = (right["kind"].as_str().unwrap_or(""), right["path"].as_str().unwrap_or(""));
        left_key.cmp(&right_key)
    });
    let total = entries.len();
    let truncated = total > limit;
    entries.truncate(limit);
    Ok(json!({ "entries": entries, "truncated": truncated }))
}

pub fn read(ctx: &McpContext, path: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let mut document = ctx.persistence.read_document(&path)?;
    document.id = path_text(&path);
    Ok(serde_json::to_value(document).map_err(|error| ToolError::new("Internal", error.to_string()))?)
}

pub fn create(ctx: &McpContext, folder: &str, title: &str, content: Option<&str>) -> ToolResult {
    let folder = scoped_note(ctx, folder)?;
    let mut outcome = ctx.persistence.create_note(&folder, title)?;
    let snapshot = outcome
        .snapshot
        .take()
        .ok_or_else(|| ToolError::new("Internal", "create returned no snapshot"))?;
    let path = PathBuf::from(&outcome.path);
    let mut disk_version = snapshot.disk_version;
    if let Some(text) = content {
        if !text.is_empty() {
            disk_version = ctx.persistence.write_document(&path, text.as_bytes(), &disk_version)?;
        }
    }
    Ok(json!({
        "path": path_text(&path),
        "disk_version": disk_version,
        "warnings": outcome.warnings,
    }))
}

pub fn write(ctx: &McpContext, path: &str, content: &str, expected_version: &str) -> ToolResult {
    if expected_version.trim().is_empty() {
        return Err(ToolError::new("InvalidArgument", "expected_version is required; call note_read first"));
    }
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let disk_version = ctx.persistence.write_document(&path, content.as_bytes(), expected_version)?;
    Ok(json!({ "path": path_text(&path), "disk_version": disk_version }))
}

pub fn edit(ctx: &McpContext, path: &str, old_text: &str, new_text: &str, replace_all: bool) -> ToolResult {
    if old_text.is_empty() {
        return Err(ToolError::new("InvalidArgument", "old_text must not be empty"));
    }
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let document = ctx.persistence.read_document(&path)?;
    let occurrences = document.content.matches(old_text).count();
    if occurrences == 0 {
        return Err(ToolError::new("InvalidArgument", "old_text not found in the note"));
    }
    if !replace_all && occurrences > 1 {
        return Err(ToolError::new(
            "InvalidArgument",
            format!("old_text matched {occurrences} times; pass replace_all=true or use a longer unique snippet"),
        ));
    }
    let next = if replace_all {
        document.content.replace(old_text, new_text)
    } else {
        document.content.replacen(old_text, new_text, 1)
    };
    let disk_version = ctx.persistence.write_document(&path, next.as_bytes(), &document.disk_version)?;
    Ok(json!({
        "path": path_text(&path),
        "disk_version": disk_version,
        "replacements": if replace_all { occurrences } else { 1 },
    }))
}

pub fn append(ctx: &McpContext, path: &str, text: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    guard_supported(&path)?;
    let document = ctx.persistence.read_document(&path)?;
    let mut next = document.content;
    if !text.is_empty() {
        if !next.is_empty() && !next.ends_with('\n') {
            next.push('\n');
        }
        next.push_str(text);
    }
    let disk_version = ctx.persistence.write_document(&path, next.as_bytes(), &document.disk_version)?;
    Ok(json!({ "path": path_text(&path), "disk_version": disk_version }))
}

pub fn move_note(ctx: &McpContext, path: &str, target_folder: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let target = scoped_note(ctx, target_folder)?;
    let outcome = ctx.persistence.move_note(&path, &target, false)?;
    Ok(json!({ "path": path_text(Path::new(&outcome.path)), "warnings": outcome.warnings }))
}

pub fn rename(ctx: &McpContext, path: &str, new_title: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let outcome = ctx.persistence.rename(&path, new_title, false)?;
    Ok(json!({ "path": path_text(Path::new(&outcome.path)), "warnings": outcome.warnings }))
}

pub fn delete(ctx: &McpContext, path: &str) -> ToolResult {
    let path = scoped_note(ctx, path)?;
    let store = ctx.trash();
    let captured = store.capture(&path).ok().flatten();
    match ctx.persistence.delete(&path) {
        Ok(outcome) => Ok(json!({
            "path": path_text(&path),
            "trashed": true,
            "trash_id": captured.map(|meta| meta.id),
            "warnings": outcome.warnings,
        })),
        Err(error) => {
            if let Some(meta) = captured {
                store.discard(&meta.id);
            }
            Err(error.into())
        }
    }
}
```

- [ ] **Step 3: 注册模块并运行测试**

`src-tauri/src/mcp/mod.rs` 增加 `pub mod ops;`。

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::ops::notes`
Expected: PASS（全部 5 个测试）。

- [ ] **Step 4: 提交**

```bash
git add src-tauri/src/mcp/ops/mod.rs src-tauri/src/mcp/ops/notes.rs
git commit -m "feat: add MCP note operations with CAS and trash"
```

---

## Task 6: 搜索工具核心

**Files:**
- Create: `src-tauri/src/mcp/ops/search.rs`
- Modify: `src-tauri/src/mcp/ops/mod.rs`（`pub mod search;`）
- Test: `src-tauri/src/mcp/ops/search.rs` 内 `#[cfg(test)]`

**Interfaces:**
- Consumes: `services::search::{search, SearchState}`、`scoped::{resolve, roots}`。
- Produces: `ops::search::search(ctx, query, folder: Option<&str>, limit: usize) -> ToolResult`，返回 `{ results: [{ title, path, modified_at, snippet? }], truncated }`。

- [ ] **Step 1: 写失败测试**

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn finds_titles_and_content_with_snippet() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        std::fs::write(library.join("alpha.md"), "# Alpha\n\nproject alpha hits here\n").unwrap();
        std::fs::write(library.join("other.md"), "nothing relevant\n").unwrap();
        let found = search(&context, "alpha", None, 10).unwrap();
        let results = found["results"].as_array().unwrap();
        assert_eq!(results.len(), 1);
        assert!(results[0]["snippet"].as_str().unwrap().contains("alpha"));
    }

    #[test]
    fn folder_filter_limits_scope_and_limit_is_enforced() {
        let dir = TempDir::new();
        let (context, library) = context(&dir);
        let extra = library.join("extra");
        std::fs::create_dir_all(&extra).unwrap();
        std::fs::write(library.join("one.md"), "needle\n").unwrap();
        std::fs::write(extra.join("two.md"), "needle\n").unwrap();
        let scoped = search(&context, "needle", Some(extra.to_string_lossy().as_ref()), 10).unwrap();
        assert_eq!(scoped["results"].as_array().unwrap().len(), 1);
        let limited = search(&context, "needle", None, 1).unwrap();
        assert_eq!(limited["results"].as_array().unwrap().len(), 1);
        assert_eq!(limited["truncated"], true);
    }
}
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::ops::search`
Expected: FAIL（未定义）。

- [ ] **Step 2: 实现搜索**

```rust
use std::path::Path;

use serde_json::{json, Value};

use crate::mcp::context::{ToolError, ToolResult};
use crate::mcp::{scoped, McpContext};
use crate::services::search::{search as run_search, SearchState};
use crate::services::storage;

fn snippet(path: &Path, query: &str) -> Option<String> {
    if storage::is_pdf_file(path) {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    if bytes.len() > 2_000_000 {
        return None;
    }
    let text = String::from_utf8_lossy(&bytes);
    let haystack: Vec<char> = text.chars().collect();
    let needle: Vec<char> = query.trim().chars().collect();
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    let index = haystack.windows(needle.len()).position(|window| {
        window
            .iter()
            .zip(needle.iter())
            .all(|(left, right)| left.eq_ignore_ascii_case(right) || left.to_lowercase().eq(right.to_lowercase()))
    })?;
    let start = index.saturating_sub(40);
    let end = (index + needle.len() + 40).min(haystack.len());
    let body: String = haystack[start..end].iter().collect();
    let mut snippet = body.split_whitespace().collect::<Vec<_>>().join(" ");
    if start > 0 {
        snippet.insert(0, '…');
    }
    if end < haystack.len() {
        snippet.push('…');
    }
    Some(snippet)
}

pub fn search(ctx: &McpContext, query: &str, folder: Option<&str>, limit: usize) -> ToolResult {
    if query.trim().is_empty() {
        return Err(ToolError::new("InvalidArgument", "query must not be empty"));
    }
    let config = ctx.config()?;
    let roots = match folder {
        Some(folder) => vec![scoped::resolve(folder, &config).map_err(|error| ToolError::new("OutOfScope", error))?],
        None => scoped::roots(&config),
    };
    if roots.is_empty() {
        return Err(ToolError::new("ConfigUnavailable", "library roots are unavailable"));
    }
    let state = SearchState::default();
    let session = state.open("mcp");
    let run = state
        .begin("mcp", &session, 0)
        .ok_or_else(|| ToolError::new("Internal", "search session is unavailable"))?;
    let mut notes = run_search(&roots, query, &run);
    drop(run);
    let total = notes.len();
    notes.truncate(limit);
    let results: Vec<Value> = notes
        .into_iter()
        .map(|note| {
            let path = scoped::clean(Path::new(&note.path));
            json!({
                "title": note.title,
                "path": path.display().to_string(),
                "modified_at": note.modified_at.to_rfc3339(),
                "snippet": snippet(&path, query),
            })
        })
        .collect();
    Ok(json!({ "results": results, "truncated": total > limit }))
}
```

- [ ] **Step 3: 注册模块并运行测试**

`src-tauri/src/mcp/ops/mod.rs` 增加 `pub mod search;`。

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::ops::search`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add src-tauri/src/mcp/ops/search.rs src-tauri/src/mcp/ops/mod.rs
git commit -m "feat: add MCP note search with snippets"
```

---

## Task 7: 主题与设置操作核心

**Files:**
- Create: `src-tauri/src/mcp/ops/theme.rs`
- Create: `src-tauri/src/mcp/ops/settings.rs`
- Modify: `src-tauri/src/mcp/ops/mod.rs`
- Test: 各文件内 `#[cfg(test)]`

**Interfaces:**
- Produces:
  - `ops::theme::{list, get, apply, save, delete}`，`save` 接收 `ThemeDefinition`。
  - `ops::settings::{get, update}`，`update` 接收 `&serde_json::Map<String, Value>`。

- [ ] **Step 1: 写失败测试（theme）**

```rust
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
```

`src-tauri/src/mcp/ops/theme.rs` 先只放测试并 Run: `cargo test ... mcp::ops::theme` → FAIL。

- [ ] **Step 2: 实现 theme ops**

```rust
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
```

注意 `get` 的 `find(...).and_then(|theme| serde_json::to_value(theme).ok())` 返回 `Option<Value>`；若序列化失败会变成 NotFound，接受。

- [ ] **Step 3: 写失败测试（settings）**

```rust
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
```

- [ ] **Step 4: 实现 settings ops**

```rust
use serde_json::{json, Value};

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
```

- [ ] **Step 5: 注册并运行测试**

`src-tauri/src/mcp/ops/mod.rs` 增加 `pub mod settings; pub mod theme;`。

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::ops`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add src-tauri/src/mcp/ops/theme.rs src-tauri/src/mcp/ops/settings.rs src-tauri/src/mcp/ops/mod.rs
git commit -m "feat: add MCP theme and settings operations"
```---

## Task 8: MCP 服务层与 18 个工具

**Files:**
- Create: `src-tauri/src/mcp/service.rs`
- Modify: `src-tauri/src/mcp/mod.rs`（`pub mod service;`）
- Test: `src-tauri/src/mcp/service.rs` 内 `#[cfg(test)]`

**Interfaces:**
- Consumes: Task 5-7 的 ops、`McpContext`、`theme_catalog::ThemeDefinition`。
- Produces: `service::MiaoyanMcp`（`rmcp::ServerHandler`），构造函数 `new(context: Arc<McpContext>)`；tools：`library_info, note_list, note_read, note_search, note_create, note_write, note_edit, note_append, note_move, note_rename, note_delete, theme_list, theme_get, theme_apply, theme_save, theme_delete, settings_get, settings_update`。

- [ ] **Step 1: 写失败测试**

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::ops::fixtures::context;
    use crate::mcp::test_support::TempDir;

    #[test]
    fn exposes_eighteen_tools_with_expected_names() {
        let dir = TempDir::new();
        let (context, _) = context(&dir);
        let server = MiaoyanMcp::new(std::sync::Arc::new(context));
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
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::service`
Expected: FAIL（`MiaoyanMcp` 未定义）。

- [ ] **Step 2: 实现服务层**

```rust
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
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteRenameArgs {
    pub path: String,
    pub new_title: String,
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
        self.blocking(move |context| notes::move_note(context, &args.path, &args.target_folder)).await
    }

    #[tool(name = "note_rename", description = "Rename a note while keeping its extension", annotations(title = "Rename note", destructive_hint = true, idempotent_hint = true))]
    async fn note_rename(&self, Parameters(args): Parameters<NoteRenameArgs>) -> Result<CallToolResult, McpError> {
        self.blocking(move |context| notes::rename(context, &args.path, &args.new_title)).await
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
```

注意：`ThemeDefinition` 在 Task 4 已派生 `schemars::JsonSchema`；若编译提示缺少该实现，请先回到 `theme_catalog.rs` 补齐。

- [ ] **Step 3: 注册模块并运行测试**

`src-tauri/src/mcp/mod.rs` 增加 `pub mod service;`。

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::service`
Expected: PASS（18 个工具、note_read 只读注解）。

- [ ] **Step 4: 提交**

```bash
git add src-tauri/src/mcp/service.rs src-tauri/src/mcp/mod.rs
git commit -m "feat: register MCP tools for notes, themes and settings"
```

---

## Task 9: HTTP 服务、认证、生命周期与 Tauri 命令

**Files:**
- Create: `src-tauri/src/mcp/server.rs`
- Modify: `src-tauri/src/mcp/mod.rs`（状态、start/stop、token、Tauri 命令、autostart）
- Modify: `src-tauri/src/lib.rs`（manage 状态、setup 自启、注册命令）
- Test: `src-tauri/src/mcp/server.rs` 内 `#[cfg(test)]`

**Interfaces:**
- Produces:
  - `server::{Running, spawn(listener, token, context) -> io::Result<Running>}`；`Running { cancel: CancellationToken, handle: JoinHandle<()> }`。
  - `mcp::{PORT=27123, McpState, McpStatus}` 与命令 `mcp_status / mcp_set_enabled / mcp_get_client_config / mcp_rotate_token`。
  - 状态文件 `config_dir/mcp.json`、`config_dir/mcp-token`。

- [ ] **Step 1: 写失败测试（认证与状态）**

在 `src-tauri/src/mcp/server.rs` 先写测试：

```rust
#[cfg(test)]
mod tests {
    use super::authorized;

    #[test]
    fn bearer_token_comparison_is_exact() {
        assert!(authorized(Some("abc"), "abc"));
        assert!(!authorized(Some("abd"), "abc"));
        assert!(!authorized(Some("ab"), "abc"));
        assert!(!authorized(None, "abc"));
        assert!(!authorized(Some(""), "abc"));
    }
}
```

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::server`
Expected: FAIL（`authorized` 未定义）。

- [ ] **Step 2: 实现 server.rs**

```rust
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

async fn require_token(State(auth): State<Auth>, request: Request, next: Next) -> Response {
    let supplied = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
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
```

- [ ] **Step 3: 实现 mcp/mod.rs 状态与命令**

在 `src-tauri/src/mcp/mod.rs` 现有模块声明之后追加：

```rust
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::Manager;

use crate::services::storage;

pub mod server;

pub const PORT: u16 = 27123;
const ENABLED_FILE: &str = "mcp.json";
const TOKEN_FILE: &str = "mcp-token";

#[derive(Default)]
pub struct McpState {
    pub running: Mutex<Option<server::Running>>,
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

fn write_enabled(config_dir: &Path, enabled: bool) -> Result<(), String> {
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
    let context = Arc::new(context::McpContext::from_app(app));
    let running = server::spawn(listener, token, context).map_err(|error| error.to_string())?;
    *state.running.lock().map_err(|_| "MCP state lock poisoned".to_string())? = Some(running);
    *state.error.lock().map_err(|_| "MCP state lock poisoned".to_string())? = None;
    Ok(())
}

pub fn stop(state: &McpState) {
    if let Ok(mut guard) = state.running.lock() {
        if let Some(running) = guard.take() {
            running.cancel.cancel();
            running.handle.abort();
        }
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

#[tauri::command]
pub fn mcp_status(state: tauri::State<'_, McpState>) -> McpStatus {
    status(&state)
}

#[tauri::command]
pub async fn mcp_set_enabled(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
    enabled: bool,
) -> Result<McpStatus, String> {
    let config_dir = storage::get_config_dir();
    write_enabled(&config_dir, enabled)?;
    if enabled {
        if let Err(error) = start(&app, &state).await {
            if let Ok(mut slot) = state.error.lock() {
                *slot = Some(error.clone());
            }
            return Err(error);
        }
    } else {
        stop(&state);
    }
    Ok(status(&state))
}

#[tauri::command]
pub fn mcp_get_client_config() -> Result<String, String> {
    let config_dir = storage::get_config_dir();
    let token = ensure_token(&config_dir, false)?;
    let value = serde_json::json!({
        "mcpServers": {
            "miaoyan": {
                "type": "streamable-http",
                "url": format!("http://127.0.0.1:{PORT}/mcp"),
                "headers": { "Authorization": format!("Bearer {token}") }
            }
        }
    });
    serde_json::to_string_pretty(&value).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn mcp_rotate_token(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
) -> Result<McpStatus, String> {
    let config_dir = storage::get_config_dir();
    stop(&state);
    ensure_token(&config_dir, true)?;
    if is_enabled(&config_dir) {
        start(&app, &state).await?;
    }
    Ok(status(&state))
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
```

在 `src-tauri/src/mcp/mod.rs` 中，`start()` 通过 `context::McpContext::from_app(app)` 构造上下文（Task 4 已定义）。

- [ ] **Step 4: 接入 lib.rs**

- 在 `.manage(...)` 链中增加 `.manage(mcp::McpState::default())`。
- 在 `setup` 末尾（`Ok(())` 前）加入 `mcp::autostart(app.handle().clone());`。
- 在 `generate_handler!` 列表末尾加入：

```rust
            mcp::mcp_status,
            mcp::mcp_set_enabled,
            mcp::mcp_get_client_config,
            mcp::mcp_rotate_token,
```

- `theme_catalog.rs` 的 `ThemeDefinition` 已在 Task 4 派生 `rmcp::schemars::JsonSchema`，无需重复修改。

- [ ] **Step 5: 编译并运行单测**

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::`
Expected: PASS（含认证测试；此时尚无 HTTP 集成测试）。

- [ ] **Step 6: 提交**

```bash
git add src-tauri/src/mcp/server.rs src-tauri/src/mcp/mod.rs
git commit -m "feat: serve MCP over authenticated localhost HTTP"
```

`lib.rs`、`context.rs`、`theme_catalog.rs` 为修改型文件，随基线 WIP 保留不提交。

---

## Task 10: HTTP 集成测试（initialize / tools / 401 / 写读）

**Files:**
- Modify: `src-tauri/src/mcp/server.rs`（`#[cfg(test)]` 追加一个 `#[tokio::test]`）

**Interfaces:**
- Consumes: Task 9 的 `spawn`、Task 5 的 ops、rmcp client（dev-dependency）。
- Produces: 端到端证明：无 token 401；带 token 可 initialize、list_tools=18、note_create/read/edit、settings_update、theme_apply。

- [ ] **Step 1: 写集成测试**

在 `src-tauri/src/mcp/server.rs` 的测试模块中追加：

```rust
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
        let running = spawn(listener, token.clone(), std::sync::Arc::new(context)).unwrap();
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
```

- [ ] **Step 2: 运行集成测试**

Run: `cargo test --manifest-path src-tauri/Cargo.toml mcp::server`
Expected: PASS（首次编译会拉取 rmcp client 相关依赖）。

- [ ] **Step 3: 提交**

本任务只改 `server.rs`（新文件已在 Task 9 提交），把测试并入同一文件属于修改型文件，不单独提交。

---

## Task 11: 前端桥接与「Agent 集成」设置页

**Files:**
- Create: `src/components/settings/MacButton.tsx`
- Create: `src/components/settings/AgentSettings.tsx`
- Modify: `src/components/settings/SettingsDialog.tsx`（tab、MacButton 导入、正文）
- Modify: `src/services/tauri-bridge.ts`
- Modify: `src/i18n/en.json`、`zh-Hans.json`、`zh-Hant.json`、`es.json`、`ja.json`

**Interfaces:**
- Consumes: Task 9 的四个命令。
- Produces: `getMcpStatus / setMcpEnabled / getMcpClientConfig / rotateMcpToken`；设置页可直接开启、复制配置、轮换 token。

- [ ] **Step 1: 抽出 MacButton**

Create `src/components/settings/MacButton.tsx`：

```tsx
export function MacButton({ onClick, children, disabled = false }: { onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        height: 28,
        paddingLeft: 12,
        paddingRight: 12,
        fontSize: 13,
        border: '0.5px solid var(--hairline)',
        borderRadius: 'var(--radius-field)',
        backgroundColor: 'var(--control-fill)',
        color: 'var(--text-primary)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}
```

在 `SettingsDialog.tsx` 中删除本地 `function MacButton(...)`，改为 `import { MacButton } from './MacButton';`。

- [ ] **Step 2: 桥接函数**

在 `src/services/tauri-bridge.ts` 末尾追加：

```ts
export interface McpStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  endpoint: string;
  error: string | null;
}

export async function getMcpStatus(): Promise<McpStatus> {
  return invoke('mcp_status');
}

export async function setMcpEnabled(enabled: boolean): Promise<McpStatus> {
  return invoke('mcp_set_enabled', { enabled });
}

export async function getMcpClientConfig(): Promise<string> {
  return invoke('mcp_get_client_config');
}

export async function rotateMcpToken(): Promise<McpStatus> {
  return invoke('mcp_rotate_token');
}
```

- [ ] **Step 3: AgentSettings 组件**

Create `src/components/settings/AgentSettings.tsx`：

```tsx
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirm } from '@tauri-apps/plugin-dialog';
import { getMcpClientConfig, getMcpStatus, rotateMcpToken, setMcpEnabled, type McpStatus } from '../../services/tauri-bridge';
import { MacButton } from './MacButton';

export function AgentSettings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getMcpStatus());
    } catch (cause) {
      setError(String(cause));
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggle = async (enabled: boolean) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await setMcpEnabled(enabled));
    } catch (cause) {
      setError(String(cause));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setError('');
    try {
      const config = await getMcpClientConfig();
      await navigator.clipboard.writeText(config);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (cause) {
      setError(String(cause));
    }
  };

  const rotate = async () => {
    if (!(await confirm(t('settings.agentRotateConfirm'), { title: t('settings.agentToken') }))) return;
    setBusy(true);
    setError('');
    try {
      setStatus(await rotateMcpToken());
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  };

  const running = status?.running === true;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 4 }}>
      <div>
        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{t('settings.agentIntro')}</div>
        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>{t('settings.agentSecurity')}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <MacButton onClick={() => void toggle(!(status?.enabled ?? false))} disabled={busy}>
          {status?.enabled ? t('settings.agentDisable') : t('settings.agentEnable')}
        </MacButton>
        <span style={{ fontSize: 12, color: running ? 'var(--accent)' : 'var(--text-secondary)' }}>
          {running ? t('settings.agentRunning') : t('settings.agentStopped')}
        </span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        {t('settings.agentEndpoint')}: <code>{status?.endpoint ?? 'http://127.0.0.1:27123/mcp'}</code>
      </div>
      {(status?.error || error) && (
        <div role="alert" style={{ fontSize: 12, color: 'var(--danger-color)' }}>{status?.error || error}</div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <MacButton onClick={() => void copy()}>{copied ? t('settings.agentCopied') : t('settings.agentCopyConfig')}</MacButton>
        <MacButton onClick={() => void rotate()} disabled={busy}>{t('settings.agentRotate')}</MacButton>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.5 }}>{t('settings.agentTools')}</div>
    </div>
  );
}
```

- [ ] **Step 4: 接入设置对话框**

`SettingsDialog.tsx`：

1. 顶部加入 `import { AgentSettings } from './AgentSettings';`
2. `type Tab` 增加 `'agent'`。
3. `tabs` 数组在 `about` 前加入 `{ id: 'agent', label: t('settings.agentIntegration') }`。
4. 正文区域加入 `{activeTab === 'agent' && <AgentSettings />}`。
5. `activeTab !== 'theme' && activeTab !== 'about'` 的条件改为同时排除 `'agent'`。

- [ ] **Step 5: 五语言文案**

在五个 `src/i18n/*.json` 的 `settings` 对象内加入同名键（值按语言本地化）：

```json
"agentIntegration": "Agent 集成",
"agentIntro": "通过仅本机可访问的 MCP 服务连接 AI Agent。",
"agentEnable": "启用 MCP",
"agentDisable": "停用 MCP",
"agentRunning": "运行中",
"agentStopped": "已停止",
"agentEndpoint": "端点",
"agentToken": "MCP Token",
"agentCopyConfig": "复制 MCP 配置",
"agentCopied": "已复制",
"agentRotate": "重新生成 Token",
"agentRotateConfirm": "重新生成会让已配置的 Agent 失效，需要更新为新 Token。继续？",
"agentSecurity": "仅监听 127.0.0.1 并校验 Bearer Token；笔记删除进入应用回收站，设置只开放安全白名单。",
"agentTools": "暴露 18 个工具：笔记读取/写入/编辑/搜索、主题与白名单设置。"
```

其他语言示例：
- en: "Agent integration" / "Connect AI agents through a local-only MCP server." / "Enable MCP" / "Disable MCP" / "Running" / "Stopped" / "Endpoint" / "MCP token" / "Copy MCP config" / "Copied" / "Rotate token" / "Rotating the token disconnects configured agents until they use the new one. Continue?" / "Listens on 127.0.0.1 only and requires a bearer token. Deletions go to the app trash; settings are limited to a safe whitelist." / "18 tools: note read/write/edit/search, themes and whitelisted settings."
- zh-Hant: "Agent 整合" / "透過僅限本機存取的 MCP 服務連接 AI Agent。" / "啟用 MCP" / "停用 MCP" / "執行中" / "已停止" / "端點" / "MCP Token" / "複製 MCP 設定" / "已複製" / "重新產生 Token" / "重新產生會讓已設定的 Agent 失效，需要更新為新 Token。繼續？" / "僅監聽 127.0.0.1 並驗證 Bearer Token；筆記刪除會進入應用程式回收筒，設定只開放安全白名單。" / "提供 18 個工具：筆記讀取/寫入/編輯/搜尋、主題與白名單設定。"
- es: "Integración de agentes" / "Conecta agentes de IA mediante un servidor MCP solo local." / "Activar MCP" / "Desactivar MCP" / "En ejecución" / "Detenido" / "Extremo" / "Token MCP" / "Copiar configuración MCP" / "Copiado" / "Regenerar token" / "Regenerar el token desconecta a los agentes configurados. ¿Continuar?" / "Solo escucha en 127.0.0.1 y exige un token Bearer. Las eliminaciones van a la papelera de la app; los ajustes se limitan a una lista segura." / "18 herramientas: lectura/escritura/edición/búsqueda de notas, temas y ajustes permitidos."
- ja: "エージェント連携" / "ローカル専用の MCP サーバーで AI エージェントを接続します。" / "MCP を有効化" / "MCP を無効化" / "稼働中" / "停止中" / "エンドポイント" / "MCP トークン" / "MCP 設定をコピー" / "コピーしました" / "トークンを再生成" / "再生成すると設定済みのエージェントは新しいトークンが必要になります。続行しますか？" / "127.0.0.1 のみで待ち受け、Bearer トークンを検証します。削除はアプリのゴミ箱に入り、設定は安全なホワイトリストに限定されます。" / "18 個のツール：ノートの読み取り/書き込み/編集/検索、テーマ、ホワイトリスト設定。"

- [ ] **Step 6: 运行前端测试与构建**

Run: `npm test`
Expected: PASS（i18n parity、settings store 等）。

Run: `npm run build`
Expected: PASS（TypeScript 与 Vite 构建通过）。

- [ ] **Step 7: 提交（仅纯新增组件）**

```bash
git add src/components/settings/MacButton.tsx src/components/settings/AgentSettings.tsx
git commit -m "feat: add Agent integration settings panel"
```

`SettingsDialog.tsx`、`tauri-bridge.ts`、i18n JSON 为修改型文件，随基线 WIP 保留。

---

## Task 12: 配置热更新、文档与真机验收

**Files:**
- Modify: `src/stores/settings-store.ts`（`applyExternalConfig`）
- Modify: `src/App.tsx`（监听 `miaoyan://config-changed`）
- Test: `tests/settings-store.test.mjs` 追加用例
- Modify: `skills/miaoyan/SKILL.md`
- Modify: `dev_note/CHANGES.md`
- Create: `scripts/mcp-smoke.mjs`

**Interfaces:**
- Consumes: Task 9 的事件 payload（完整 `AppConfig`）。
- Produces: `applyExternalConfig(config)`；运行中的应用即时应用 Agent 的主题/设置修改。

- [ ] **Step 1: 写失败测试**

在 `tests/settings-store.test.mjs` 追加：

```js
test('external config updates apply without saving or resetting drafts', async () => {
  const writes = [];
  const { store } = createSettings(async (command, args) => { writes.push([command, args]); });
  store.setState({ draftConfig: { ...store.getState().config, theme: 'dark' } });
  store.getState().applyExternalConfig({ ...store.getState().config, language: 'ja', theme_id: 'apple' });
  assert.equal(store.getState().config.language, 'ja');
  assert.equal(store.getState().config.theme_id, 'apple');
  assert.equal(store.getState().draftConfig.theme, 'dark');
  const saves = writes.filter(([command]) => command === 'save_config');
  assert.equal(saves.length, 0);
});
```

Run: `node --test tests/settings-store.test.mjs`
Expected: FAIL（`applyExternalConfig` 未定义）。

- [ ] **Step 2: 实现 store action**

`src/stores/settings-store.ts`：

1. 接口加入 `applyExternalConfig: (config: AppConfig) => void;`
2. 实现（放在 `updateConfig` 之后）：

```ts
    applyExternalConfig: (config) => {
      const current = get().config;
      if (pathIdentity(current.storage_path) !== pathIdentity(config.storage_path)) return;
      set({ config, loaded: true, loadError: null });
    },
```

（MCP 不允许修改库路径；若外部事件携带不同 storage_path 视为异常并忽略。）

- [ ] **Step 3: App 监听事件**

`src/App.tsx` 在 `useEffect` 中与 `miaoyan://open-files` 监听并列加入：

```ts
  useEffect(() => {
    const unlisten = listen<import('./types').AppConfig>('miaoyan://config-changed', (event) => {
      useSettingsStore.getState().applyExternalConfig(event.payload);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);
```

- [ ] **Step 4: 运行测试**

Run: `node --test tests/settings-store.test.mjs`
Expected: PASS。

- [ ] **Step 5: 冒烟脚本**

Create `scripts/mcp-smoke.mjs`：

```js
#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

function configDir() {
  const home = homedir();
  if (platform() === 'win32') return join(process.env.APPDATA || join(home, 'AppData/Roaming'), 'miaoyan');
  if (platform() === 'darwin') return join(home, 'Library/Application Support/miaoyan');
  return join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'miaoyan');
}

const token = readFileSync(join(configDir(), 'mcp-token'), 'utf8').trim();
const endpoint = process.env.MCP_ENDPOINT || 'http://127.0.0.1:27123/mcp';
const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' };
let session = null;
let id = 0;

async function rpc(method, params = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: session ? { ...headers, 'Mcp-Session-Id': session } : headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  session = response.headers.get('mcp-session-id') || session;
  if (!response.ok) throw new Error(`${method} -> HTTP ${response.status}: ${await response.text()}`);
  const text = await response.text();
  const payload = text.startsWith('event:') || text.startsWith('data:')
    ? text.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).filter(Boolean).pop()
    : text;
  const message = JSON.parse(payload);
  if (message.error) throw new Error(`${method} -> ${JSON.stringify(message.error)}`);
  return message.result;
}

const initialized = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'miao-smoke', version: '1' } });
console.log('server:', initialized.serverInfo);
await fetch(endpoint, {
  method: 'POST',
  headers: session ? { ...headers, 'Mcp-Session-Id': session } : headers,
  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
});
const tools = await rpc('tools/list');
console.log('tools:', tools.tools.map(tool => tool.name).join(', '));
const info = await rpc('tools/call', { name: 'library_info', arguments: {} });
console.log('library:', info.content?.[0]?.text);
```

- [ ] **Step 6: 更新 Skill 与变更记录**

`skills/miaoyan/SKILL.md` 在 CLI 段后追加：

```markdown
## Studio MCP

When the app exposes its local MCP server (Settings → Agent integration), connect as a streamable HTTP server:

- Endpoint: `http://127.0.0.1:27123/mcp`
- Header: `Authorization: Bearer <token>` (the app copies a ready JSON config)
- Tools: `library_info`, `note_list`, `note_read`, `note_search`, `note_create`, `note_write`, `note_edit`, `note_append`, `note_move`, `note_rename`, `note_delete`, `theme_list`, `theme_get`, `theme_apply`, `theme_save`, `theme_delete`, `settings_get`, `settings_update`.

Rules: always `note_read` before writing and pass `disk_version` as `expected_version`; deletions go to the app trash; encrypted notes and PDFs are rejected; settings are limited to a whitelist.
```

`dev_note/CHANGES.md` 追加一行：`2026-11-29 — 新增本地 Studio MCP（rmcp + axum），笔记/主题/设置 18 个工具，默认关闭，Bearer token；配置热更新事件 miaoyan://config-changed。`

- [ ] **Step 7: 全量验证**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: PASS。

Run: `npm test`
Expected: PASS。

Run: `npm run build`
Expected: PASS。

- [ ] **Step 8: 真机验收**

1. `npm run tauri dev`（按项目 dev 启动脚本杀旧进程后启动）。
2. 设置 → Agent 集成 → 启用 MCP；状态显示运行中；复制配置。
3. `node scripts/mcp-smoke.mjs` → 输出 serverInfo、18 个工具名与库信息。
4. Agent/脚本调用 `note_create` 新建笔记 → UI 文件树 400ms 内出现。
5. 打开该笔记，调用 `note_edit` → 编辑器自动刷新（未 dirty 时）。
6. 调用 `theme_apply`（切 apple / dark）→ UI 配色即时变化。
7. 调用 `settings_update`（改 `editor_font_size`）→ UI 字号即时变化；再改回原值。
8. 调用 `note_delete` → 笔记进入应用回收站，可在回收站恢复。
9. 错误路径：错误 token 返回 401；库外路径拒绝；使用旧 `disk_version` 写入报 `VersionConflict`。
10. 关闭应用 → 重新启动（保持启用）→ 服务自动恢复；关闭开关后端口释放。

- [ ] **Step 9: 收尾清单**

在最终回复中列出：
- 已提交文件（纯新增）；
- 未提交的修改型文件（含本任务的 `settings-store.ts`、`App.tsx`、`SKILL.md`、`dev_note/CHANGES.md` 等）与原因（基线 WIP）；
- 测试与真机验收证据；
- 已知边界（端口固定、外部临时笔记不可写、加密笔记不支持、配置写竞争窗口）。