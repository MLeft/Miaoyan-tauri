# MiaoYan Tauri 测试用例与回归矩阵

> 参照田螺（webhelper）回归测试规范：**真实运行体验证**、按 suite 映射功能、合成夹具自清理、失败必须可复现。
> 改动前先查本文“改动 → 必跑用例”，不要只看 `npm test` 绿。

## 0. 铁律

1. **`npm test` 只覆盖 Node 单测**（`tests/*.test.mjs`）；`tests/*.browser.mjs` 不包含在里面。
2. **原生能力（窗口、文件、对话框、Tauri 命令）用 Tauri WebView2 实机验证**，端口 9223；不要用 Chrome headless 冒充 Tauri。
3. **浏览器级回归**用 `node scripts/test-browser.mjs`，需要 Vite `http://localhost:1420` 和本机 Chrome。
4. 测试必须使用**临时目录/合成 fixture**，结束后清理；禁止拿用户真实笔记库做删除、覆盖、导入测试。
5. **不为了变绿改旧断言**；若产品行为确实变了，先改测试并同步 DEVLOG，再改实现。
6. 新能力先写失败测试（RED），再实现；至少覆盖成功、失败、空态/边界。
7. 跨 vm realm 的数组不要直接 `deepEqual`，统一 `Array.from(...)`；夹具扩展新增编辑器扩展时必须同步 `load.functions` 绑定。

## 1. 运行方式

```bash
# 一条命令跑完前端类型 + 单测 + Rust 单测 + 构建（不含浏览器/实机）
npm run verify

# 前端类型检查
npx tsc --noEmit

# 前端 Node 单测（260 例）
npm test

# Rust 单测（164 通过 / 6 ignored）
cargo test --manifest-path src-tauri/Cargo.toml

# 生产构建
npm run build

# 浏览器级回归（需先开 dev）
node scripts/test-browser.mjs

# 真实 Tauri 编辑器 smoke（需 dev + 9223 + __QA_TOC__.md）
npm run e2e:smoke

# Tauri 实机（CDP 9223）
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 \
CARGO_NET_OFFLINE=true npm run tauri dev
```

## 2. 测试层级

| 层级 | 入口 | 适合验证 | 不适合验证 |
|---|---|---|---|
| Rust 单测 | `cargo test` + `src-tauri/src/services/*_tests.rs` | 事务、编码、导入、回收站、附件引用、S3 签名 | 窗口、真实 UI |
| Node 单测 | `npm test` + `tests/*.test.mjs` | store、diff、typography、表格纯函数、CLI、导出 HTML | DOM 渲染、Tauri 文件系统 |
| 浏览器套件 | `scripts/test-browser.mjs` | 预览、设置、扫描、PDF、恢复、主题、编辑器 | 原生窗口/对话框 |
| 实机 CDP | 9223 WebView2 | 无边框窗口、快捷键、真实文件、原文/字体 | CI 全自动（本机人工） |

## 3. 既有核心套件

| 文件/套件 | 覆盖功能 | 关键回归点 |
|---|---|---|
| `persistence-bridge.test.mjs`、`document-sessions/work.test.mjs` | 文档会话、保存队列、路径变更 | 版本冲突、切换/关闭、失败恢复 |
| `recovery-session`、`save-recovery.browser.mjs` | 保存失败横幅、重试、另存、丢弃 | 重试/取消/冲突三分支 |
| `encryption.browser.mjs` | 加密/解密/恢复 | 密文与明文迁移、版本历史 |
| `library-scans.browser.mjs`、`scan-*.test.mjs`、`search.browser.mjs` | 扫描、额外文件夹、搜索 | 取消、失败、作用域、同名/嵌套 |
| `settings-store/spec/browser` | 设置草稿、保存、主题/字体、焦点、IME | 失败保留草稿、重试、关闭回退焦点、输入法取消不关闭 |
| `theme-catalog.test.mjs`、`theme-catalog.mjs` | 主题预设/令牌完整性 | 三套预设、令牌覆盖 |
| `preview.browser.mjs`、`preview-safety.test.mjs` | 预览渲染、sandbox、消息通道 | `allow-scripts allow-modals`、字体、批注 |
| `pdf-*` | PDF 页面/文本/生命周期 | 首帧、缓存、恢复 |
| `editor-*.browser.mjs`、`session-integration.test.mjs` | CodeMirror 事务、撤销、图片粘贴 | 外部修订拒绝、文档切换取消 |
| `sidebar-folders.browser.mjs` | 树、子文件夹、额外根 | 默认名/行内重命名、新文件夹父级、路径归一化 |
| `i18n-parity.test.mjs` | 五语言键一致 | 新增键五语齐全 |
| `cli.test.mjs` | `miao list/search/cat/new` | 配置路径、缺库报错、重名 |
| `export-html.test.mjs` | 离线 HTML builder | 单 H1、无 CDN、主题变量 |

## 4. 本次重构新增用例（按用例级）

### Rust

| ID | 用例 | 保护行为 |
|---|---|---|
| R-ENC-001 | `non_utf8_notes_open_read_only_and_cannot_be_overwritten` | GBK 内容可读、只读、写返回 `ReadOnlyEncoding`、原字节不变 |
| R-ENC-002 | `utf16_notes_decode_and_remain_read_only` | UTF-16 BOM 解码与只读 |
| R-ALERT-001 | `github_alerts_become_themed_cards` | 标记转 class、标题节点、正文保留、标记移除 |
| R-ALERT-002 | `plain_blockquotes_are_untouched` | 普通引用不被误伤 |
| R-IMPORT-001 | `imports_a_folder_tree_and_counts_markdown` | 文件夹递归、图片随迁、只计 md |
| R-IMPORT-002 | `duplicate_file_names_are_numbered_not_overwritten` | 重名 `(2)`、不覆盖 |
| R-IMPORT-003 | `unsupported_files_are_skipped_without_copying` | 非 md 文件跳过 |
| R-CLEAN-001 | `finds_only_unreferenced_old_assets` | 只报未引用且超过 1 小时的附件 |
| R-TRASH-001 | `captures_lists_restores_and_empties_notes` | 快照/列表/恢复/清空 |
| R-TRASH-002 | `refuses_to_restore_over_an_existing_file` | 同名不覆盖 |
| R-S3-001 | `signature_is_stable_and_url_is_path_style` | SigV4 头部、path-style、content-type |
| R-S3-002 | `rejects_plain_http_endpoints` | 非 HTTPS 拒绝 |

### 前端 Node

| ID | 用例 | 保护行为 |
|---|---|---|
| F-TYPE-001 | `adds one space between CJK and Latin or digits` | 中英/数字间距 |
| F-TYPE-002 | `removes loose spaces around CJK punctuation` | 标点旁空格 |
| F-TYPE-003 | `leaves inline code, fenced code and math untouched` | 代码/公式保护 |
| F-TYPE-004 | `keeps link destinations intact while cleaning the label` | 链接 URL 保护 |
| F-TYPE-005 | `never removes line breaks or blank lines` | 不得吞换行（已回归过一次真实 bug） |
| F-TYPE-006 | `is idempotent...` | 幂等 |
| F-TABLE-001 | `finds a table...` | 表格定位/单元格/对齐 |
| F-TABLE-002 | `formats columns...` | CJK 列宽、右对齐、分隔行 |
| F-TABLE-003 | `adds and removes rows and columns` | 行列命令 |
| F-TABLE-004 | `CRLF ... escaped pipes` | CRLF 与 `\|` |
| F-TABLE-005 | `returns null outside a table` | 非表格不动作 |
| F-PASTE-001 | `converts headings, emphasis, links and lists` | 富文本转 Markdown |
| F-PASTE-002 | `ignores plain inline HTML` | 不误吞普通文本 |
| F-TOC-001 | `toc-heading-scrolls-through-message-port` | TOC 标题经 MessagePort 滚动预览，标题进入视口 |
| F-EXPORT-001 | `strips only the title...` | 去重标题 |
| F-EXPORT-002 | `builds a self-contained document...` | 单标题、无 CDN、主题变量 |
| F-DIFF-001 | `reports added and removed lines...` | 行号与增删统计 |
| F-DIFF-002 | `identical text has no changes` | 无变更 |
| F-DATE-001 | `uses time for today...` | 今天/昨天/今年/往年 |
| F-DATE-002 | `invalid dates render empty` | 非法日期 |
| F-CLI-001 | `list, search, cat and new...` | CLI 主链路 |
| F-CLI-002 | `missing library fails clearly` | 缺配置报错 |

## 5. 实机/CDP 用例（无法进 CI 的原生行为）

| ID | 操作 | 预期 |
|---|---|---|
| W-001 | 标题栏空白双击 | 最大化；再次双击恢复；尺寸回到起点 |
| W-002 | 右侧最大化按钮点两次 | 最大化后再点必须恢复；最大化时 caption 图标为双层还原样式、18px/1.7 描边、标签“还原”，恢复后回单层/“最大化”；窗口按钮区左侧有 1px 分隔线 |
| W-003 | 标题栏拖动 / 八向缩放 | 窗口跟随；按钮点击不触发拖拽；分隔线与图标间距符合 `--caption-*` 变量 |
| E-001 | 打开 GBK 笔记 | 中文正常、只读条、编辑不可写、保存拒绝 |
| A-001 | 含 `> [!NOTE]` 的笔记 | 预览/导出均为卡片，正文保留 |
| F-001 | 预览 `Cmd/Ctrl+F` | 查找条出现、输入有计数、Enter 跳转、Esc 关闭 |
| T-001 | 表格内右键“格式化表格” | 菜单出现表格项；源文件 pipe 对齐且合法 |
| TR-001 | 删除笔记 → Toast 撤销 | 文件恢复；回收站条目消失 |
| P-001 | 打开 PPT | 断网仍加载本地 Reveal；Mermaid/YouTube 渲染；Esc 退出 |
| X-001 | 导出 HTML 后断网打开 | 样式/图片/Alert 正常；无重复标题 |
| I-001 | 批量导入文件/文件夹 | 重名编号、目录递归、报告错误 |
| S-001 | 未设 S3 环境变量上传 | 可读错误；设置 env 后可上传 |

## 6. 改动 → 必跑矩阵

| 改动区域 | 必跑 |
|---|---|
| 窗口 chrome / 权限 / tauri.conf | `tsc`、`cargo test`、实机 W-001～003（含最大化图标/标签状态） |
| 编辑器 / CodeMirror / 粘贴 / 表格 | `npm test`、`session-integration`、`editor-*.browser`、实机 F/T |
| 预览 / sandbox / 渲染 | `preview.browser`、`preview-safety`、`production.browser`、实机 A/F |
| 持久化 / 保存 / 恢复 | `cargo test`、`persistence-bridge`、`document-*`、`recovery`、`save-recovery` |
| 扫描 / 搜索 / 树 | `library-scans.browser`、`search.browser`、`scan-*`、`sidebar-folders` |
| 设置 / 主题 / i18n | `settings-*`、`theme-catalog`、`i18n-parity`、实机设置页 |
| 导出 / PDF / PPT | `export-html`、`cargo test`、实机 X/P |
| 编码 / 导入 / 回收站 / 附件 | 对应 Rust 用例、实机 E/I/TR |
| CLI / Skill | `cli.test.mjs`、手工 `node scripts/miao.mjs help` |
| S3/R2 | `cargo test s3::tests`、实机 S |

## 7. 防回归操作清单

- [ ] 新功能先补 `tests/*.test.mjs` 或 Rust `*_tests.rs`，失败后再实现。
- [ ] 改编辑器扩展列表时同步 `tests/session-integration.test.mjs` 的 `load.functions` 绑定。
- [ ] 改 iframe `sandbox` 时同步 `tests/preview.browser.mjs` 的 sandbox 断言。
- [ ] 改预览/DOM 注入时检查 `preview-safety` 与 `production.browser`。
- [ ] 改 i18n 时五语言同补，跑 `i18n-parity`。
- [ ] 改持久化/删除时跑 Rust 全套 + `persistence-bridge` + 实机 TR。
- [ ] 交付前至少跑：`tsc`、`npm test`、`cargo test`、`npm run build`。
- [ ] 改设置浮窗焦点/Esc 时跑 `settings.browser` 的焦点恢复与 IME 用例。
- [ ] 涉及原生 UI 时补 CDP 截图/尺寸证据，写进 DEVLOG。
- [ ] 发现已有红先判断是否本次引入；stash/对照复跑，不要顺手改断言掩盖。

## 8. 已知环境坑

- Windows 上 `taskkill` 在 Git Bash 用 `//PID`；残留 Vite 会占 1420，残留 cargo 会锁 `src-tauri/target`。
- rsproxy 不可达时用 `CARGO_NET_OFFLINE=true`；依赖已在本机缓存。
- 自动保存有延迟，写文件后不要立刻断言磁盘内容；等待 `.cm-content` 变化或 ≥2s。
- 通过脚本批量写 `\\n`、`\\s`、`\\(` 时容易被 shell 再转义一层；改完用 `git diff` 逐行核对。
- 预览 iframe 是 opaque origin，CDP 不能直接在父页面读 iframe DOM；查找/批注用截图或消息断言。
- 2 小时后台 dev 任务会被回收；长时调试分段启动，别把它当作永久服务。
