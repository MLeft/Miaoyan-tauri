# 上游 V4 能力三批落地 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) for this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `docs/design/upstream-v4-feature-gap.md` 的三批能力落到 MiaoYan Tauri：P0 内容/编辑、P1 数据安全/导出、P2 媒体/生态。

**Architecture:** 后端能力放 `src-tauri`（编码、导入、回收站、附件清理、版本 diff、S3/R2），前端能力放 `src`（Alerts/Clean Typography/富文本粘贴/预览查找/表格编辑/导出/PPT/CLI Skill）。所有新命令经 `tauri-bridge.ts` 暴露，沿用现有 `Persistence` 事务与 `NoteContent` 版本校验。

**Tech Stack:** Tauri 2, Rust 2021, React 19 + TS, CodeMirror 6, pulldown-cmark, Zustand, Node test harness.

**Spec:** `docs/design/upstream-v4-feature-gap.md`

## Global Constraints

- 不破坏现有 233 个测试；每个任务先加失败测试，再实现。
- 不覆盖用户文件；所有写操作先校验路径/版本，失败回滚。
- 新 UI 必须走现有纸墨 token；不新增 Tailwind 调色板硬编码。
- 生产写操作（UAT/PRO/DB）不在本轮范围；只改本地应用代码。
- 所有新命令默认只操作本地文件系统；S3/R2 凭证不明文落盘。
- 主题/窗口/编排约束保持现状。

---

## Phase P0 — 内容与编辑

### Task P0.1 编码兼容与只读保护

**Files:**
- Modify: `src-tauri/src/services/persistence.rs`（`read_note` 解码、`write_document` 非 UTF-8 守卫）
- Modify: `src-tauri/src/models/mod.rs`（`NoteContent` 加 `encoding`/`read_only`）
- Modify: `src-tauri/Cargo.toml`（`encoding_rs`, `chardetng`）
- Modify: `src/services/tauri-bridge.ts`, `src/types/index.ts`
- Modify: `src/stores/notes-store.ts`（activeNote 只读状态、保存跳过）
- Modify: `src/components/editor/Editor.tsx`（readOnly）
- Test: `src-tauri/src/services/persistence_tests.rs`、`tests/persistence-bridge.test.mjs`

**Interfaces:**
- `NoteContent { id, content, disk_version, encoding: String, read_only: bool }`
- read: UTF-8 → BOM → chardetng；非 UTF-8 内容按检测编码解码，`read_only=true`
- write: 文件原始字节不是 UTF-8 时返回 `ReadOnlyEncoding`；前端禁止保存

**Acceptance:** GBK/Big5/UTF-16 文件可读；编辑器只读；保存不会清空；UTF-8 行为不变。

- [ ] 写失败用例（persistence_tests）：GBK 文件读出中文且 read_only；write 被拒。
- [ ] 实现解码与守卫；cargo test 通过。
- [ ] TS 类型/桥接/编辑器只读接线；`npx tsc --noEmit` 通过。

### Task P0.2 GitHub Alerts

**Files:**
- Modify: `public/js/common.js`（`decorateAlerts()`）
- Modify: `public/css/base.css`（五类 alert + 主题变量）
- Modify: `public/preview-app.html` / Export HTML 的初始化调用
- Test: `tests/preview.browser.mjs`（五类标记、深浅色）

**Interfaces:**
- 渲染后遍历 `blockquote`，首段 `[!NOTE|TIP|IMPORTANT|WARNING|CAUTION]` 去标记，容器加 `markdown-alert markdown-alert-<type>`，标题节点 `markdown-alert-title`。

**Acceptance:** 五种 alert 在预览与导出中可见、可复制正文；无标记的 blockquote 不变。

### Task P0.3 Clean Typography

**Files:**
- Create: `src/services/typography-cleaner.ts`
- Modify: `src/components/editor/ContextMenu.tsx` / `Editor.tsx` 暴露命令；`src/App.tsx` 快捷键
- Test: `tests/typography-cleaner.test.mjs`

**Interfaces:**
- `cleanTypography(text: string): string`
- 规则：CJK 与拉丁/数字之间补空格；CJK 标点前后去多余空格；不碰代码围栏、行内代码、公式、链接目标。
- 入口：编辑器右键「清理排版」+ `Cmd+Shift+T`（不冲突）。

**Acceptance:** 测试覆盖中英混排、标点、代码/公式忽略、幂等。

### Task P0.4 富文本粘贴 → Markdown

**Files:**
- Modify: `src/components/editor/extensions/image-paste.ts` 或新增 `rich-paste.ts`
- Modify: `package.json`（`turndown`）
- Test: `tests/rich-paste.test.mjs`

**Interfaces:**
- paste `text/html` 优先转 Markdown；纯文本/图片保持原行为；转换失败回退纯文本。

**Acceptance:** 粘贴标题/列表/链接/粗体/表格不产生 raw HTML；图片粘贴仍工作。

### Task P0.5 批量导入

**Files:**
- Create: `src-tauri/src/services/import.rs` + command `import_markdown`
- Modify: `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs`
- Modify: `src/services/tauri-bridge.ts`, `src/components/sidebar/UnifiedTree.tsx`（All Notes 右键「导入 Markdown…」）
- Test: `src-tauri/src/services/import_tests.rs`

**Interfaces:**
- `import_markdown(target_folder: String, sources: Vec<String>) -> ImportReport { imported, skipped, errors }`
- 支持单/多文件与目录递归；重名 `name (2).md`；单文件失败不回滚已成功项，返回报告；不覆盖。

**Acceptance:** 导入 3 个文件 + 1 个目录；重名不覆盖；目录递归；错误可见。

### Task P0.6 预览内查找

**Files:**
- Modify: `public/preview-app.html`（查找条、高亮、消息协议）
- Modify: `src/components/preview/Preview.tsx`（`preview-find-open`）
- Modify: `src/App.tsx`（Cmd+F 路由：iframe 焦点/预览模式）
- Test: `tests/preview.browser.mjs`

**Interfaces:**
- postMessage `{type:'preview-find', action:'open'|'close'|'next'|'prev', query}`
- iframe 内：`window.find` 不可用则 TreeWalker + `<mark>`；Enter 下一个、Shift+Enter 上一个、Esc 关闭。

**Acceptance:** 预览内 Cmd+F 出现查找条；命中高亮；Esc 关闭；不破坏批注。

### Task P0.7 表格编辑

**Files:**
- Create: `src/services/markdown-table.ts`（解析/序列化/加删行列/对齐）
- Create: `src/components/editor/extensions/table-edit.ts`（Tab/Return 单元格移动、右键命令）
- Modify: `Editor.tsx`, `ContextMenu.tsx`
- Test: `tests/markdown-table.test.mjs`

**Interfaces:**
- `parseTable(lines, start)`, `formatTable`, `addRow`, `removeRow`, `addColumn`, `removeColumn`
- 右键：格式化表格、插入行/列、删除行/列；Tab/Shift+Tab 单元格移动；Return 单元格内换行/下一行。

**Acceptance:** 表格命令不破坏 pipe/对齐；Tab 在单元格间移动；测试覆盖 CRLF 与中文列宽。

---

## Phase P1 — 数据安全与交付

### Task P1.1 离线 + 主题化 HTML / PDF 导出

**Files:**
- Rewrite: `src/components/shared/ExportMenu.tsx`
- Create: `src/services/export-html.ts`, `src/services/export-pdf.ts`
- Modify: `vite.config.ts`（复制导出资源）/ `public/export-assets/`
- Test: `tests/export-html.test.mjs`, `tests/export.browser.mjs`

**Interfaces:**
- `buildExportHtml({content,title,theme,isDark,language})`
- HTML：本地相对资源、当前主题 token、单 H1、等待图表；PDF：打印专用 HTML + WebView 打印。
- 失败必须 toast 错误；取消保存不报错。

**Acceptance:** 离线打开 HTML 有样式/图表；导出深色→浅色 PDF；无重复标题；图片不空。

### Task P1.2 未使用附件清理

**Files:**
- Create: `src-tauri/src/services/clean_attachments.rs` + command
- Modify: `commands/mod.rs`, `lib.rs`, `attachments.rs`（暴露引用扫描）
- Modify: `src/components/settings/SettingsDialog.tsx`（体验页按钮）或新 dialog
- Test: `src-tauri/src/services/clean_attachments_tests.rs`

**Interfaces:**
- `scan_unused_attachments(root: String) -> Vec<UnusedAttachment { path, bytes, modified }>`
- `trash_unused_attachments(root, paths)` 走系统回收站；最近 1 小时文件不列出；任何笔记引用即保护。

**Acceptance:** 只列出未引用 i//files/ 文件；删除后可从系统回收站恢复；UI 有确认。

### Task P1.3 版本 diff

**Files:**
- Create: `src/services/text-diff.ts`
- Modify: `src/components/shared/VersionHistory.tsx`（+N/−N、行高亮、i18n/纸墨）
- Test: `tests/text-diff.test.mjs`

**Interfaces:**
- `diffLines(oldText,newText): DiffLine[]`（common/add/remove，行号）
- 版本列表显示 `+N −N`；预览用 `pre` 行级背景。

**Acceptance:** 修改 3 行显示 +3/−3；恢复逻辑不变；UI 使用 token。

### Task P1.4 应用内回收站 + Undo

**Files:**
- Create: `src-tauri/src/services/trash.rs` + commands `list_trash/restore_trash/empty_trash`
- Modify: `commands/mod.rs`（delete_note 先写回收站快照）、`lib.rs`
- Modify: `UnifiedTree.tsx`（回收站行/恢复/清空）、`Toast.tsx`（action）、`App.tsx`
- Test: `src-tauri/src/services/trash_tests.rs`, `tests/trash.browser.mjs`

**Interfaces:**
- 条目：`{ id, title, original_path, deleted_at, bytes }` 存 config dir `trash/`；最多 50 条，按时间淘汰。
- 删除笔记写快照后走现有 persistence delete；恢复写回原路径（存在则拒绝）；Undo toast 5s。
- 文件夹删除暂保持系统回收站（文档注明）。

**Acceptance:** 删除笔记→回收站→恢复内容；清空；同名恢复冲突提示；不影响现有删除测试。

### Task P1.5 小修批次

**Files:** `App.tsx`（Cmd-Z 外撤销、日期）、`Editor.tsx`（标题粘贴首行）、`UnifiedTree.tsx`（日期 locale）、`public/css/typography.css`（列表换行）、新增 `Guide`（首次启动）。
**Test:** `tests/date-format.test.mjs`, `tests/preview.browser.mjs`, `tests/editor-state.browser.mjs`

**Acceptance:** 日期按系统 locale；复制标题无 #；编辑器外 Cmd-Z 生效；标题粘贴不卡；长列表换行；首次启动 guide 可关闭。

---

## Phase P2 — 媒体与生态

### Task P2.1 视频 / 任意文件 / YouTube

**Files:**
- Modify: `public/js/common.js`, `public/preview-app.html`, `public/css/base.css`
- Modify: `src/components/editor/extensions/image-paste.ts` → generic attachment paste/drop
- Modify: `src-tauri/src/commands/mod.rs`（`save_attachment`）
- Test: `tests/preview.browser.mjs`, `src-tauri/src/commands` tests

**Interfaces:**
- `save_attachment(note_path, bytes, filename) -> "files/<name>"`；图片仍 `i/`。
- 预览：video→`<video controls>`；其他文件→链接；YouTube URL→iframe（sanitize/allowlist）。
- 移动笔记沿用 `attachments::plan`。

**Acceptance:** 拖入 mp4 播放；pdf 链接可开；YouTube 预览可播；导出 HTML 保留。

### Task P2.2 S3 / R2 直传

**Files:**
- Create: `src-tauri/src/services/s3.rs` + command `upload_image_s3`
- Modify: `AppConfig`（endpoint/bucket/region/access key/secret key/公共域名），设置页表单
- Test: `src-tauri/src/services/s3_tests.rs`（SigV4 测试向量）

**Interfaces:**
- `upload_image_s3(bytes, filename) -> url`；SigV4；secret 不落日志；拒绝 http（localhost 除外）。
- 设置页「S3 / R2」分组；secret 只写不读。

**Acceptance:** 用测试向量验证签名；无凭证时给出可读错误；PicGo 路径不回归。

### Task P2.3 PPT 离线 + Mermaid/YouTube + PDF 导出

**Files:**
- Add `public/ppt/` 本地 Reveal 资源（从上游 bundle 复制）
- Modify: `PresentationMode.tsx`（本地资源、Mermaid/YouTube、导出 PDF）
- Test: `tests/presentation.browser.mjs`

**Acceptance:** 断网可进入 PPT；Mermaid/YouTube 渲染；PDF 等待图表；退出恢复列。

### Task P2.4 CLI + Agent Skill

**Files:**
- Create: `scripts/miao.mjs` + `package.json` bin `miao`
- Create: `skills/miaoyan/SKILL.md`（本仓库语法/附件/PPT/CLI 约定）
- Test: `tests/cli.test.mjs`

**Interfaces:**
- `miao list`, `miao search <q>`, `miao cat <title|path>`, `miao new <title> [text]`, `miao open <title|path>`
- 读取 `<config>/config.json` 的 storage_path；只读写本地 md；`open` 走 deep link 或系统 opener。

**Acceptance:** 在临时库执行 list/search/cat/new；无库时错误清晰；Skill 可被 Agent 加载。

---

## Execution order & verification

1. P0.1 → P0.2 → P0.3 → P0.4 → P0.5 → P0.6 → P0.7，每个任务 `cargo test` + `npx tsc --noEmit` + 相关 browser test。
2. P1.1 → P1.2 → P1.3 → P1.4 → P1.5。
3. P2.1 → P2.2 → P2.3 → P2.4。
4. 全部完成后：`npx tsc --noEmit`、`npm test`、`npm run build`、`cargo test`，并实机 CDP 截图关键路径。