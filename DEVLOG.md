# MiaoYan Tauri 开发日志

> 参照田螺（webhelper）DEVLOG 规范：每次任务记录用户要求、功能变更、验证证据、踩坑和涉及文件。
> 目的：后续改动前能对照“哪些能力已经做过、哪些用例不能改坏”。

---

## 2026-12-04 (8) — 文件树文件夹支持按名称/修改时间排序

### 用户要求
> 「文件树区域的文件夹支持设置按名称/时间排序」

### 决策
- 全局设置，作用于文件树所有层级文件夹。
- 时间取文件夹自身文件系统修改时间，新→旧；名称模式 A→Z。
- 时间相同或缺少时间时按名称升序兜底。

### 改法
- `AppConfig.folder_sort` 新增 `name` / `modified`，设置 → 界面新增“文件夹排序”下拉框。
- Rust `Project` 增加 `modified_at`，主库、额外根目录、子目录与目录快照均从文件夹 metadata 返回。
- 新增 `sortProjectTree` 纯函数，文件树渲染按当前设置派生排序视图；切换设置立即重排，无需重扫。
- 前端本地新建文件夹补当前时间，保证时间模式下新目录可见地排到前面。

### 验证
- 新增 3 项排序单测：名称递归、时间新→旧、同时间与缺失时间兜底。
- Rust 目录快照与项目扫描测试断言文件夹 `modified_at` 等于文件系统 metadata。
- 浏览器回归通过：名称顺序 `Alpha,Mike,Zulu`，切换时间后 `Zulu,Mike,Alpha`。
- 全量验证：前端 279/279、Rust 166/166（6 ignored）、生产构建通过。

### 涉及文件
- `src/services/folder-sort.ts`、`src/components/sidebar/UnifiedTree.tsx`
- `src/types/index.ts`、`src/stores/settings-store.ts`、`src/components/settings/SettingsDialog.tsx`
- `src-tauri/src/models/mod.rs`、`src-tauri/src/services/storage.rs`、`src-tauri/src/commands/mod.rs`
- `shared/settings-spec.json`、`src/i18n/{en,zh-Hans,zh-Hant,ja,es}.json`
- `tests/folder-sort.test.mjs`、`tests/sidebar-folders.browser.mjs`、`scripts/test-browser.mjs`

---

## 2026-12-04 (7) — 文件树搜索栏按钮顺序与导入图标调整

### 用户要求
> 「文件树上方搜索栏右边的按钮排序调整为：筛选 导入(使用向上的上传logo， 现在看着像下载) 回收站」

### 改法
- 搜索栏右侧按钮顺序调整为：筛选 → 导入 → 回收站。
- 导入按钮 SVG 改为托盘 + 向上箭头，明确表达上传/导入语义。
- 过滤条件与按钮行为保持不变；筛选弹层仍从搜索栏区域右侧展开。

### 验证
- 浏览器回归先 RED：实际顺序为 Import → Trash → Search filters。
- 修复后 GREEN：顺序断言为筛选/导入/回收站，导入按钮含 `upload` 图标标记；窄侧栏 26px 按钮不溢出。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
- `tests/search.browser.mjs`

---

## 2026-12-04 (6) — JSON 改为统一文本视图并增加参考 json-tools 的功能区

### 用户要求
> 「JSON不再区分编辑和预览， 改造为参照 C:\Users\xudong2.zhang\.ztools\plugins\json-tools 的文本视图功能区」
> 「缩进使用4空格」
> 「语法高亮好像不是很完善」

### 改法
- JSON 文件固定为单栏文本编辑器：标题栏隐藏排版/分屏/预览/目录/演示/导出，Cmd/Ctrl+3、Cmd/Ctrl+\ 等视图快捷键对 JSON 不生效。
- 新增 JSON 工具栏：复制、格式化、压缩、排序（字段升/降序）、转义（转义/去转义/删除注释）、清空（原生二次确认），右侧显示有效/错误状态。
- 操作直接通过 CodeMirror 事务写回，支持撤销并沿用现有自动保存；解析失败只提示，不改内容。
- 格式化与排序统一 4 空格缩进，保留 CRLF/LF 和末尾换行；编辑器 `indentUnit` 同步为 4 空格。
- 补齐 JSON 语法高亮：键名、字符串、数字、布尔、null、逗号/冒号、花括号/方括号分别使用主题 token；Markdown 语言保持原规则。
- 删除旧的 JSON 树预览渲染器、iframe 样式和测试，预览组件不再处理 JSON。

### 验证
- 单元测试 276/276；JSON 操作新增 7 项用例（格式化、压缩、递归排序、转义往返、非法 JSON、注释删除）。
- 浏览器回归全绿：JSON 单栏、工具栏真实改写、撤销、4 空格 facet、键名/数字/分隔符实际着色、错误状态、保存。
- 真实窗口 21 项 E2E 通过：无预览 iframe / Markdown 视图按钮、格式化落盘、字段排序、非法状态、修复恢复、转义/去转义、预览快捷键无效。
- `npm run build` 通过。

### 涉及文件
- `src/components/editor/JsonToolbar.tsx`、`src/components/editor/Editor.tsx`、`src/services/json-actions.ts`
- `src/App.tsx`、`src/components/preview/Preview.tsx`、`public/preview-app.html`
- `src/i18n/{en,zh-Hans,zh-Hant,ja,es}.json`
- `tests/json-actions.test.mjs`、`tests/editor-revision.browser.mjs`、`tests/session-integration.test.mjs`、`scripts/test-browser.mjs`

---

## 2026-12-04 (5) — 修复“全部笔记”根节点常驻选中高亮

### 用户要求
> 「全部笔记干嘛一直被高亮着」

### 根因
- “全部笔记”根节点的 `backgroundColor` 被硬编码为 `var(--selection-bg)`，与真实选中态共用同一视觉令牌。
- `onMouseLeave` 又恢复到 `var(--selection-bg)`，因此无论当前打开的是笔记还是文件夹，根节点始终呈现选中背景。

### 改法
- 根节点默认背景改为 `transparent`，鼠标移出后恢复透明；悬停仍使用 `var(--control-hover)` 提供操作反馈。
- 不引入新的持久选中状态，笔记与文件夹的现有选中/右键临时高亮逻辑保持不变。
- 计数列同步对齐：“全部笔记”使用与文件夹相同的固定宽度计数列，并在右侧预留同等操作按钮槽，避免根节点计数比子文件夹右移约 17.5px。

### 验证
- 新增浏览器回归先 RED：初始背景实测为 `var(--selection-bg)`，与透明预期不符。
- 修复后同一回归 GREEN：初始透明、悬停反馈存在、移出后恢复透明。
- 计数对齐回归先 RED：All Notes 右边缘 `341px`，子文件夹 `323.5px`；补齐固定计数列与操作槽后四行右边缘一致。
- `npm run test:browser` 全绿，共 43 组结果。
- `npm run verify` 通过：TypeScript、Node 267/267、Rust 165 passed/6 ignored、Vite 生产构建。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
- `tests/sidebar-folders.browser.mjs`、`scripts/test-browser.mjs`、`docs/testing/EDITOR_USAGE_TEST_PLAN.md`

---

## 2026-12-04 (4) — 文件夹计数统一右对齐，兼容 Windows 路径分隔符

### 用户要求
> 「这些文件夹的数字怎么还没有右对齐」

### 根因
- 计数使用 `ml-auto` 各自贴住行尾，但额外文件夹行末尾还有移除按钮；透明按钮仍占宽度，导致其计数比普通文件夹左移约 18px。
- 文件夹名称没有 `min-w-0 flex-1`，长名称会挤压计数与操作区。
- Windows 实机中 Rust 目录路径与笔记父路径的分隔符形式不一致，`notesByFolder` 原始字符串键直接查找会漏计主库文件夹。

### 改法
- 文件夹名称统一 `min-w-0 flex-1`，超长时截断，不再挤压右侧区域。
- 计数与操作区组成不收缩的右侧组：计数使用固定宽度、右对齐、等宽数字；所有行预留相同移除按钮槽，普通文件夹不显示按钮但保留占位。
- 笔记按父目录分组、目录行取笔记、递归计数查询统一使用规范化路径键，兼容 `/`、`\` 与 `\\?\` 前缀。

### 验证
- 对齐回归先 RED：普通文件夹计数右边缘 `x=341`，外部根目录 `x=323`，相差 18px。
- 修复后同一回归通过：计数 `267 / 2 / 2036`，三行右边缘一致，计数列宽度稳定。
- 混合分隔符回归先 RED：Windows 笔记路径配 `/` 目录路径时计数行不渲染；规范化后通过。
- `npm run test:browser` 全绿。
- `npm run verify` 通过：TypeScript、Node 267/267、Rust 165 passed/6 ignored、Vite 生产构建。
- 真实 Tauri + 隔离库 CDP：`repo / retro / external` 计数恢复为 `265 / 2 / 2036`，三行计数右边缘均为 `193.93px`，固定列宽 `35px`。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
- `tests/sidebar-folders.browser.mjs`、`scripts/test-browser.mjs`、`docs/testing/EDITOR_USAGE_TEST_PLAN.md`

---

## 2026-12-04 (3) — 文件树搜索区自适应，窄侧栏保留操作按钮

### 用户要求
> 「搜索框长度没有自适应，文件树区域 窄边框 情况下， 搜索框右侧3个按钮不可见了」

### 根因
- 搜索输入框与外层 flex 容器未设置 `min-width: 0`，输入框保留默认最小内容宽度。侧栏缩至 160px 时，搜索区不收缩，把导入、回收站、过滤三个按钮一起挤出侧栏。

### 改法
- 搜索外层与输入框均设置 `min-w-0`，输入框使用 `w-0 flex-1` 按剩余空间伸缩；搜索图标固定宽度，三个操作按钮继续保持 `flex-shrink-0` 与 26×26 尺寸。

### 验证
- 新增浏览器回归先 RED：侧栏宽 160px 时，导入按钮左边到达 `x=179.75`，已超出侧栏右边界 160px。
- 修复后同一回归通过：350px 侧栏输入框宽 201.75px，缩至 160px 后输入框宽 11.75px，三个按钮均完整位于侧栏内。
- `npm run test:browser` 全绿；`npm run verify` 通过：TypeScript、Node 267/267、Rust 165 passed/6 ignored、Vite 生产构建；CRLF-aware whitespace 检查通过。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
- `tests/search.browser.mjs`、`scripts/test-browser.mjs`、`docs/testing/EDITOR_USAGE_TEST_PLAN.md`

---

## 2026-12-04 (2) — 设置对话框居中弹出

### 用户要求
> 「设置对话框窗口居中弹出」

### 改法
- 设置窗初始使用 `position: fixed; inset: 0; margin: auto` 在窗口中居中，保留 680×560 尺寸、最大尺寸、主题、Esc 与焦点恢复。
- 不使用 `transform: translate(-50%, -50%)`：现有 `dialog-content` 的 `scaleIn` 动画会覆盖 transform，导致居中位移失效。
- 拖动书眉后切换为固定 `left/top` 坐标；位置存入 React state，避免异步配置加载触发重渲染时被重置。

### 验证
- 新增浏览器回归先 RED：旧实现偏移 `(120, 9.5)`；修复后 `centered=true`。
- 拖动回归覆盖从居中态拖动 `(+120, +40)`，`draggedWithoutJump=true`，且不保留居中 margin。
- `npm run test:browser` 全绿；`npm run verify` 通过：TypeScript、Node 267/267、Rust 165 passed/6 ignored、Vite 生产构建。

### 涉及文件
- `src/components/settings/SettingsDialog.tsx`
- `tests/settings.browser.mjs`、`scripts/test-browser.mjs`

---

## 2026-12-04 (1) — 字体作用域独立：界面 / 内容 / 代码；主题不再拥有字体

### 用户要求
> 「@添加本地 Studio MCP 支持 继续主题系统优化」

在已确认的主题系统方案下，将字体拆为三个可独立配置的作用域：界面字体覆盖窗口 UI，内容字体覆盖编辑/预览/目录/批注/文件树，代码字体覆盖 CodeMirror 代码 token 与预览/导出代码块。主题工作室不再编辑字体，MCP 只写新作用域。

### 功能变更
- 配置新增 `ui_font_family`、`content_font_family`；旧 `editor_font_family` / `preview_font_family` 仅保留迁移兼容，不从设置页或 MCP 暴露。
- 一次性迁移：内容字体按旧 preview → 旧 editor → 默认楷体选择；界面字体缺失时补默认栈。已有内容字体不得被覆盖，两个作用域分别按需迁移。
- `applyFontVariables()` 把三套字体以内联 CSS 变量写到 `documentRoot`，主题注入值不能反向覆盖；主题切换与字体更新解耦。
- Theme Studio 移除 `typography` 编辑组及内置预设中的 `--font-sans` / `--font-content` / `--font-code`，重新生成 `theme-catalog.json`。
- 编辑器、预览 iframe、TOC、批注栏、文件树、设置页、HTML 导出接入对应字体；MCP 白名单改为 ui/content/code，五语言补齐文案。

### 实机与门禁发现的漏网问题
- **代码字体高亮器取代默认高亮**：CodeMirror 的非 fallback 高亮器二选一，原实现新增 `tags.monospace` 规则后，整个编辑器只剩行内代码 token，标题与语法着色消失。改为把 `defaultHighlightStyle.specs` 与代码字体规则合并为一个高亮器。
- **populated TOC 漏加作用域类**：空态容器有 `app-toc`，有标题的容器没有，实机 computed font 从 Georgia 回退到界面字体。补齐类名并新增浏览器回归。
- **代码字体只在编辑器创建时生效**：高亮器最初直接放进初始化 extensions，设置里把代码字体从 Courier New 改成 Monaco 后，token 仍是旧字体。改为 `syntaxHighlightingCompartment`，与主题 compartment 一起原位 reconfigure。
- **TOC 滚动定位 Hook 位于条件返回之后**：有标题切换为无标题时 Hook 数量变化，组件无法显示空态。把滚动定位 Hook 移到所有条件返回之前，并补 populated → empty 回归。

### 验证
- 高亮回归先 RED：旧实现 token 列表只剩 `x`；修复后标题、代码与默认语法着色同时存在。TOC 回归先 RED：populated 容器缺少 `app-toc`；修复后通过。
- `npm run verify`：TypeScript 通过；Node **267/267**；Rust **165 passed / 0 failed / 6 ignored**；Vite 生产构建通过（保留既有大 chunk 警告）。
- `node scripts/test-browser.mjs` 全绿，含 `populatedTocContentFont`、`populatedToEmptyDoesNotChangeHooks`、代码字体 Courier New → Monaco 原位切换与默认 Markdown 高亮断言。
- 真实 Tauri + 隔离库 CDP：shell/编辑器/预览/TOC/批注/设置/导出分别为 Arial / Georgia / Courier New；切换 Liquid Glass 深色后变量不变，重载后三套字体与主题持久化；导出 HTML 正文与代码块字体正确。
- 本地 MCP 实读通过：`settings_get` 返回 ui/content/code 三套作用域，`theme_list` 返回三套内置主题与当前自定义主题；未执行任何用户配置写入。
- PDF 复用预览打印链路，预览字体已验证；系统打印对话框与实际 PDF 字形仍为人工检查项。

### 踩坑
- Vite dev 下 CDP 动态导入必须使用实际模块 URL（如 `/src/stores/settings-store.ts`）；无扩展名导入会得到另一个未初始化 store 实例，造成“配置一直不加载”的假象。
- sandbox 预览 iframe 的 `contentDocument` 为 null，必须通过 `Page.getFrameTree` + `Runtime.executionContextCreated` 进入其执行上下文验证。
- 浏览器 computed style 会给多词字体加引号，导出正文还会序列化 fallback 栈；断言应规范化引号并校验主字体，不能要求完整字符串等于单一字体名。
- 浏览器 fixture 初始化失败时，无条件的 `finally` 清理会用 `undefined.cleanup` 覆盖真实错误。先让 setup 进入 `try`，再仅在 fixture 存在时清理，才能看到原始失败原因。
- 存量自定义主题仍可能保留旧字体键；这些键不再进入 Theme Studio 编辑面，运行时由内联 ui/content/code 变量优先覆盖，避免旧主题重新夺取字体所有权。

### 涉及文件
- `src/types/index.ts`、`src/stores/settings-store.ts`、`src-tauri/src/models/mod.rs`、`src-tauri/src/services/storage.rs`
- `src/theme/{apply,presets,tokens}.ts`、`src-tauri/assets/theme-catalog.json`、`shared/settings-spec.json`、`src-tauri/src/mcp/settings_spec.rs`
- `src/App.tsx`、`src/styles/globals.css`、`src/components/editor/Editor.tsx`、`src/components/preview/Preview.tsx`
- `src/components/shared/{TableOfContents,ExportMenu}.tsx`、`src/components/settings/SettingsDialog.tsx`、`public/preview-app.html`
- `src/services/export-html.ts`、`src/i18n/{en,zh-Hans,zh-Hant,es,ja}.json`
- `tests/{settings-store,settings-spec,theme-catalog,export-html,session-integration}.test.mjs`
- `tests/{app-shell,editor-state,preview}.browser.mjs`、`scripts/test-browser.mjs`、`docs/testing/EDITOR_USAGE_TEST_PLAN.md`

---

## 2026-12-03 (5) — 文件树右键目标高亮 + 菜单回到视口坐标

### 用户要求
> 「文件树的元素右键也不紧跟元素了，右键选中的元素应该有效果高亮来反馈用户正在操作哪个文件/文件夹」

### 根因
- 右键只更新 `contextMenu`，没有更新行高亮：笔记仍按 `activeNote` 判断，文件夹始终 `isActive = false`，所以菜单操作的对象与视觉选中态不一致。
- 菜单 DOM 位于 `.app-sidebar` 内。液态玻璃主题给侧栏设置了非 `none` 的 `backdrop-filter`，该属性会为后代建立固定定位包含块；菜单虽然写 `position: fixed; left: clientX; top: clientY`，实际却相对侧栏定位。实机点击点 `y=429` 时菜单顶边为 `y=481`，正好多出标题栏/侧栏顶部的 52px。

### 改法
- 右键菜单打开期间，用 `contextMenu` 的目标作为临时高亮：笔记使用 `--list-selection-bg`，文件夹使用 `--selection-bg`；不打开笔记、不切换文件夹展开状态。
- 通过 `createPortal` 把菜单挂到 `document.body`，让 `fixed` 始终相对视口定位；原有边缘避让 clamp 继续生效。
- 浏览器回归同时覆盖笔记/文件夹高亮与菜单位置，并在液态玻璃 `backdrop-filter` 条件下复现偏移。

### 验证
- 新增用例先 RED：`Beta.md`/`Fixture Folder` 均为 `transparent`；菜单分别偏移 `(+40,+52)`。
- 修复后 `node scripts/test-browser.mjs` 全绿，新用例返回 `noteHighlighted/folderHighlighted/menuAnchoredToViewport=true`。
- `npm run verify` 通过：TypeScript 检查、Node 260/260、Rust 164 passed/6 ignored、Vite 生产构建均成功。
- 实机右键 `agent-canvas` 文件夹与 `Untitled-1796305972442.md` 笔记：目标行分别呈 `--selection-bg`/`--list-selection-bg`，菜单父节点为 `BODY`；文件夹菜单严格贴合点击点，底部笔记菜单正确上移避让，标签与树行数量均不变。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
- `tests/sidebar-folders.browser.mjs`
- `scripts/test-browser.mjs`

---

## 2026-12-03 (4) — 全站 spacing 归队：reset 不再压过 Tailwind；TOC 标题/搜索框不再贴边

### 用户要求
> 「目录的‘目录’文字太小，而且贴边，这个 UI 审美坑我们已经踩过很多次了；搜索框也是，紧贴左边，也很丑，确保每个组件都设置了统一的美学规范」

### 根因
- `globals.css` 里有一个**未分层**的 `* { margin:0; padding:0; box-sizing:border-box }`。Tailwind v4 的 spacing 工具（`px-4`、`px-3`、`mt-*` 等）在 `@layer utilities` 中；**未分层样式优先级高于所有 layer**，所以 `px-4` 规则虽然生成，但全部被 `* { padding:0 }` 压成 0。此前很多组件只能靠 inline style 兜底，TOC/搜索框就表现为贴边。
- 这不是单个组件问题，而是全站 spacing 规范失效。

### 改法
- 将 reset 包进 `@layer base`，让 Tailwind utilities 正常覆盖；`box-sizing` 保留。
- TOC 书眉：`px-4`（14px 实算）+ `pt-1.5/pb-2`，标题从 12 提到 **14px/500 `--text-secondary`**，与右侧 14px SVG 关闭按钮同一水平线；header 下加 0.5px 发丝线；空态同步。
- 侧栏搜索：外层 `px-3`、字段 `px-2.5`，输入文字左起约 38px；搜索图标/文字不再贴边。
- 笔记行上一轮已改 30px 单行、无日期；本轮复验与文件夹行对齐。

### 验证
- `npx tsc --noEmit`、`npm run verify`、`node scripts/test-browser.mjs` 全绿。
- 实机：`.px-4` 计算 padding = 14px（此前 0）；TOC 标题 14px，左侧内缩 15px；搜索框容器左 11px、输入文字左 38px。
- 1280/960 实机截图：书眉/搜索/树行/浮层均按统一规范对齐。

### 涉及文件
- `src/styles/globals.css`
- `src/components/shared/TableOfContents.tsx`
- `src/components/sidebar/UnifiedTree.tsx`

---

## 2026-12-03 (3) — 文件树笔记行改为单行，去掉日期副行

### 用户要求
> 「文件名下面不要再显示时间，两行占用有点丑」

### 改法
- `UnifiedTree` 笔记行从 44px 两行（标题 + 日期）改为 30px 单行，只保留文件图标 + 文件名；文件夹行与笔记行统一 30px。
- 虚拟列表 `estimateSize` 同步为 30；移除日期副行、`formatNoteDate` 依赖与图标 `marginTop` 偏移，图标垂直居中。
- 日期格式化服务与单测保留（后续若加“按时间排序/详情”可复用），但不再在树里渲染。

### 验证
- `npx tsc --noEmit` 通过；笔记行与文件夹行同高，长文件名单行省略。
- 宽度 960/1280 实机截图检查：行不再折行，选中沙色胶囊对齐。

### 涉及文件
- `src/components/sidebar/UnifiedTree.tsx`
---

## 2026-12-03 (2) — 目录点击失效修复 + TOC UI 归队 + 完整编辑器回归资产

### 用户要求
> 「导航目录无法点击，举一反三，设计出完整的编辑器使用测试用例，将完整功能都进行回归，包括 UI 细节上不符合设计美学规范的，也一并优化」

### 根因
- `TableOfContents` 点击后把 `{type:'scrollToLine'}` 直接 `iframe.contentWindow.postMessage`。但预览已改为 private MessagePort 通信，渲染器不再接受裸 `window.message`，所以点击无反应。
- 第一次修复走 MessagePort 后，预览平滑滚动的中间行会经 `previewScroll → preview-scroll-to-line → editorScrollLine` 回声把目标拉回；同时 TOC 与预览滚动复用了同名事件，导致反馈自激。
- `scrollIntoView` 在 sandbox iframe 内不稳定；改用 `window.scrollTo` 计算绝对位置。

### 改法
- TOC 点击同时携带 `line` 与标题文本；App 发 `preview-scroll-to-heading`，Preview 转发到私有 port，renderer 按标题文本 + `data-sourcepos` 定位。
- TOC 与预览反馈拆成两个事件：`preview-scroll-to-heading`（TOC→预览）与 `preview-scroll-to-line`（预览→编辑器），不再自激。
- TOC 跳转后 2.5s 内忽略 editorScrollLine 回声；renderer 平滑滚动抑制 1.8s；滚动目标用绝对 `scrollY`。
- TOC UI 归队：当前项 `ink1 + 500 + 左侧品牌线`；`aria-current=location`；当前项自动滚入 TOC 视口；关闭 `×` 换 14px SVG；Esc 关闭（忽略 IME）；TOC 打开时批注按钮左移到 `right:248px`，不挡面板 header/close。
- 新建文件夹不再弹原生 `prompt`：右键/快捷键创建 `New Folder`（本地化默认名）后进入行内重命名；路径守卫沿用 `withDocumentPathChange`，重名自动编号。
- 编辑器空态 “Select a note…” 改 `t('editor.selectNote')`；TOC 关闭 aria-label 改 `t('toc.close')`，不再回退英文。
- 960px 窄窗下 All Notes 标签会折成两行：标签与计数都改为 nowrap + ellipsis，计数可收缩，行高不再被撑破。
- 应用加载、文件树加载、回链加载统一走 `t('common.loading')`（五语言），不再硬编码英文 “Loading...”。
- 新建文件夹移除原生 prompt（UnifiedTree + Cmd/Ctrl+Shift+N），统一为行内重命名；旧 legacy sidebar 组件仍保留 prompt，后续清理。
- 新增 `docs/testing/EDITOR_USAGE_TEST_PLAN.md`（130+ 用例级清单）和 `scripts/e2e-editor-smoke.mjs`（真实 Tauri 18 项 smoke）。

### 验证
- `npm run verify`：260 前端 / 164 Rust / build 全绿。
- `node scripts/test-browser.mjs`：全绿，含新增 `toc-heading-scrolls-through-message-port`。
- `npm run e2e:smoke`：18/18 PASS（标题栏/侧栏/caption 分隔线、标签、TOC 打开/点击/Section 35 滚动/当前项/批注避让/Esc、设置打开关闭、导出菜单、回收站、PPT 打开关闭）。
- `sidebar-folders.browser`：默认名 `New Folder`、行内重命名输入出现、父级/额外根嵌套与 watcher 刷新均通过。
- 实机：TOC 点击 Section 35 后平滑滚到底部可达区域（页面最大滚动 4012，标题 top 164，可见）；TOC 当前项有品牌线；目录打开时批注按钮 `right=248px`。
- 960×600 窄窗截图：All Notes 单行显示，标题/工具/caption 不重叠；TOC 与批注按钮不重叠。

### 踩坑
- **事件命名复用会自激**：`preview-scroll-to-line` 本来是“预览→编辑器”，TOC 也用它 → 预览收到自己滚动的回声，最终停在中间行。TOC→预览必须独立事件。
- **sandbox iframe 的 scrollIntoView 不可靠**：内部祖先/滚动容器可能被误择；用 `window.scrollTo(绝对Y)`。
- **超过最大滚动时标题不可能贴顶**：Section 35 目标 4164 > max 4012；验收应断言“标题可见”，不能断言 top=0。
- **TOC 测试的 frame 返回值**：`frame()` 包装器要求表达式 `return`，IIFE 不加 `return` 会得到 null（本次新用例先红后绿）。
- **目录与批注按钮同角**：TOC 打开时批注按钮会压住面板，必须按 TOC 宽度让位（248px）。

### 涉及文件
- `src/components/shared/TableOfContents.tsx`、`src/App.tsx`、`src/components/preview/Preview.tsx`
- `public/preview-app.html`（scrollToHeading / 滚动抑制）
- `src/stores/editor-store.ts`（previewScrollLine）
- `src/components/editor/Editor.tsx`（空态 i18n）
- `tests/preview.browser.mjs`（TOC 回归）
- `scripts/e2e-editor-smoke.mjs`、`package.json`
- `docs/testing/EDITOR_USAGE_TEST_PLAN.md`

---

## 2026-12-03 (1) — 上游 V4 三批能力落地 + 无边框窗口最大化修复 + 测试资产盘点

### 用户要求
> 「将建议 3 批都实现掉」
>
> 「窗口最大化有点问题：顶栏空白处双击，不会触发最大化/恢复原尺寸效果；右侧最大化按钮最大化后再点击，也不会恢复原尺寸」
>
> 「本次是大版本重构，复盘参考 tianluo 的开发规范，为本项目生成 devlog.md 和测试用例级，避免每次开发重复踩坑，以及改坏原有用例」

### 功能变更

#### P0 · 内容与编辑
- **编码兼容**：`read_note` 先按 UTF-8/BOM 解码，失败再用 `chardetng` 识别 GBK/Big5/UTF-16；非 UTF-8 笔记只读打开，`write_note` 返回 `ReadOnlyEncoding`，不会用空内容覆盖。编辑器显示编码只读条。
- **GitHub Alerts**：`parse_markdown` 后处理 `> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`，生成 `.markdown-alert` 卡片；预览、导出 HTML 共用。
- **Clean Typography**：`cleanTypography()` 处理 CJK 与拉丁/数字间距、CJK 标点旁空格；保护代码围栏、行内代码、公式、链接目标；右键菜单与 `Cmd/Ctrl+Shift+T` 触发。
- **富文本粘贴**：Turndown 把剪贴板 `text/html` 转 Markdown；图片仍走本地 `i/` 保存。
- **批量导入**：Rust `import_markdown` 支持多文件与文件夹递归、重名编号、不覆盖、失败报告；侧栏下载按钮 + 文件夹右键“导入 Markdown 到此处…”。
- **预览查找**：预览 iframe 内查找条、命中 `<mark>` 高亮、Enter/Shift+Enter 前后跳转、Esc 关闭；`Cmd/Ctrl+F` 在预览模式或 iframe 聚焦时进入。
- **表格编辑**：右键菜单格式化表格、上下/左右插入行列、删除行列；Tab/Shift+Tab 单元格移动、Enter 插入行；纯函数 `markdown-table.ts` 处理转义 pipe 与 CJK 列宽。

#### P1 · 数据与交付
- **离线 HTML 导出**：本地 CSS/JS 内联、图片 data URI 内联、当前纸墨主题、单 H1、无 CDN；PDF 通过系统打印对话框（可选“另存为 PDF”）。
- **未使用附件清理**：扫描 `i/`、`files/`，保护任何仍被笔记引用的文件、最近 1 小时文件、嵌套子目录；确认后移入系统回收站。
- **版本 diff**：`text-diff.ts` 行级 diff；版本列表显示 `+N/−N`，预览高亮增删行。
- **应用内回收站**：删除笔记先快照到 `<config>/trash`，保留 50 条；删除 Toast 提供“撤销”；侧栏回收站可恢复/清空。文件夹删除仍走系统回收站。
- **小修**：笔记日期按系统语言显示今天时间/昨天/月日/完整日期；复制标题去掉 `#`；编辑器外 `Cmd/Ctrl+Z` 撤销；标题粘贴只取首行；长列表按文字宽度换行。

#### P2 · 媒体与生态
- **视频/文件/YouTube**：`save_attachment` 写入 `files/`；预览把视频/音频转 `<video>/<audio>`，其他文件保留链接；YouTube 链接在预览、导出 HTML、PPT 中转为 `youtube-nocookie` iframe。
- **S3 / R2 直传**：Rust SigV4 path-style PUT；凭证只读 `MIAOYAN_S3_ACCESS_KEY` / `MIAOYAN_S3_SECRET_KEY`，不写入 config；设置页提供 endpoint/bucket/region/public base。
- **PPT 离线**：`public/ppt` 本地 Reveal 资源；支持 Mermaid、YouTube、公式、`---` 分页、PDF 打印。
- **CLI / Agent Skill**：`scripts/miao.mjs` 提供 list/search/cat/new/open；`skills/miaoyan/SKILL.md` 记录语法、附件、PPT 与 CLI 约定；`package.json` 增加 `miao` bin。

#### 窗口最大化修复
- `toggleWindowMaximize()` 改为先 `isMaximized()`：最大化则 `unmaximize()`，否则 `maximize()`；保留 `toggleMaximize()` 兜底。权限补充 `allow-is-maximized / allow-maximize / allow-unmaximize`。
- 标题栏拖拽改为 `useWindowDrag()`：mousedown 延迟 140ms 再 `startDragging()`，双击时取消拖拽并切换最大化；移除 `data-tauri-drag-region`，避免原生拖拽区与自定义双击重复触发。
- macOS 红绿灯 zoom、Windows caption 最大化按钮、欢迎页/加载态 `FramelessBar` 全部使用同一逻辑。
- Windows caption 监听 `onResized` 同步 `isMaximized()`：最大化后图标切换为标准还原双层样式，`aria-label/title` 改为“还原”；恢复后回到单层方框。
- caption 图标改为与工具栏同一套 24px 网格、1.7 描边、18px 显示；统一走 `CaptionIcon` 组件，尺寸/描边可由 `--caption-icon-size`、`--caption-icon-stroke` 覆盖。
- 功能按钮区与窗口按钮区之间加 1px 竖分隔线（18px 高）；间距与按钮宽度可由 `--caption-divider-left/right`、`--caption-button-width` 覆盖，默认 `10px / 2px / 46px`。

### 验证
- `npx tsc --noEmit` 通过。
- `npm test`：260 用例全绿（新增 typography/table/rich-paste/export-html/text-diff/date-format/cli）。
- `cargo test --manifest-path src-tauri/Cargo.toml`：164 通过 / 6 ignored。
- `npm run build` 通过（仍只有既有 chunk 体积提示）。
- `node scripts/test-browser.mjs` 全绿：设置焦点恢复/IME、预览 sandbox 与内嵌字体、扫描、PDF、恢复、生产启动等浏览器套件均通过。
- 实机 CDP（Tauri WebView2，9223）：
  - 最大化按钮：1280×761 → 2195×1154 → 1280×761；再次点击可恢复。
  - 顶栏空白双击：1280×761 → 2195×1154 → 1280×761。
  - 最大化后 caption 图标为双矩形还原样式，恢复后回到单矩形；`aria-label` 同步“还原/最大化”。
  - GitHub Alert 渲染、GBK 笔记只读条与“中文测试”内容、表格右键格式化写入文件、预览查找条、删除笔记→Toast 撤销→文件恢复、PPT 本地资源 HTTP 200。
- 开发进程重启后 CDP 9223 可用；`npm run build` 产物包含 `dist/ppt/dist/reveal.js`。

### 踩坑
- **`toggleMaximize` 在自定义无边框窗口上可能不恢复**：不要依赖单一 toggle；先查 `isMaximized()`，显式 maximize/unmaximize。
- **拖拽抢走双击**：标题栏 `mousedown` 直接 `startDragging()` 会进入 OS move loop，双击事件不会到达 React；必须延迟拖拽，双击时取消定时器。`data-tauri-drag-region` 还会与自定义双击叠加，统一移除。
- **Clean Typography 的 `\s+` 会吃换行**：第一版用 `\s+` 去除中文标点旁空格，把 Alert 最后一行与表格 header 合并成一行，Markdown 表格被破坏；只允许 `[ \t]+`，并补“不得删除换行/空行”回归。
- **表格宽度统计把分隔行算进去**：`| ---: |` 的显示宽度会撑大列宽；计算列宽时跳过 rows[1] 分隔行。无冒号对齐按 `none` 输出 `---`，不要强行加 `:`。
- **前端测试跨 realm**：TS loader 在 vm 中执行，`deepEqual` 直接比较数组会因原型不同假失败；统一 `Array.from(...)`。
- **`load.functions` 夹具要同步新扩展**：编辑器新增 `richPasteExtension` / `filePasteExtension` / `tableEditing` / `headingCopyExtension` 后，`session-integration` 夹具必须补绑定，否则 `ReferenceError`。
- **Turndown CJS/ESM 形状不同**：测试环境 `require('turndown')` 返回构造函数，编译后的默认导入取 `.default` 为 undefined；用 namespace import + `default ?? module`。
- **预览打印需要 allow-modals**：iframe 增加 `allow-modals` 才能 `window.print()`；同步更新 browser 测试的 sandbox 断言。
- **浮窗设置关闭必须还焦点**：改为非模态后只 focus 面板、关闭不 restore，`settings.browser` 报 `Dialog did not restore focus to the opener`；挂载时记录 `document.activeElement`，卸载时 `previous.focus()`。
- **IME 取消不能当成 Esc 关闭**：全局 Esc 监听未过滤 `isComposing/keyCode 229`，输入法取消候选会关闭设置；先判断 composition。
- **内嵌字体 family 必须与默认栈一致**：`@font-face` 是 `TsangerJinKai02-W04`，默认 `preview_font_family` 还停在 `TsangerJinKai02`，浏览器套件报 `font.status=missing`；默认栈补 `-W04`，并迁移旧默认栈。
- **浏览器测试夹具要隔离默认值**：`settings.browser` 固定字体 15，而新默认是 16；在 fixture 里显式写 15，避免测试依赖用户配置。
- **Cargo 网络与残留进程**：rsproxy 不可达时 `tauri dev` 会卡在 registry；使用 `CARGO_NET_OFFLINE=true`（依赖已缓存）。2 小时后台任务被回收后，Vite 1420 和 cargo build 目录可能被残留进程占用；先按命令行定位并 `taskkill //F //T //PID <pid>`，再重启。
- **测试写文件后立刻读会读到旧内容**：编辑器自动保存有延迟；验证表格格式化时等待 ≥2s 或先确认 `.cm-content` 已变化，不能把“文件未变”直接判为命令失败。
- **文档/测试中的反斜杠**：通过 PowerShell/Python 批量写文件时，`\\n`、`\\s`、`\(` 容易被 shell 层再吃一层；改这类行后必须 `git diff` 逐行核对，必要时用 `String.raw` / `String.fromCharCode(10)`。

### 涉及文件
- 编码/导入/清理/回收站/S3/Alerts：`src-tauri/src/services/{persistence,import,clean_attachments,trash,s3}.rs`、`src-tauri/src/commands/mod.rs`、`src-tauri/src/models/mod.rs`、`src-tauri/Cargo.toml`、`src-tauri/capabilities/default.json`
- 编辑器/表格/粘贴/清理排版：`src/components/editor/Editor.tsx`、`extensions/{table-edit,rich-paste,file-paste,heading-copy}.ts`、`src/services/{markdown-table,typography-cleaner,rich-paste}.ts`
- 预览/查找/Alerts/导出/PPT：`src/components/preview/Preview.tsx`、`src/components/shared/{ExportMenu,VersionHistory,TrashDialog,Toast}.tsx`、`src/services/{export-html,export-images,text-diff}.ts`、`src/components/presentation/PresentationMode.tsx`、`public/{preview-app.html,js/common.js,css/*,ppt/*}`
- 窗口：`src/components/shared/WindowChrome.tsx`、`src/App.tsx`、`src-tauri/tauri.conf.json`
- CLI/Skill：`scripts/miao.mjs`、`skills/miaoyan/SKILL.md`、`package.json`
- 测试：`tests/*.test.mjs`、`src-tauri/src/services/*_tests.rs`、`tests/*.browser.mjs`；本次新增 `docs/testing/TEST_CASES.md`、`DEVLOG.md`

### 回归命令
```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
# 浏览器级（需先启动 dev，Chrome 已安装）
node scripts/test-browser.mjs
# 实机（需 Tauri dev + 9223）
# 见 docs/testing/TEST_CASES.md
```

> 下次动这个项目之前：先读 `docs/testing/TEST_CASES.md` 的“改动 → 必跑用例”矩阵；新增能力先补测试，再改实现。
