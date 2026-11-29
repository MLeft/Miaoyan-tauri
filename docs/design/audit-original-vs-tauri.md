# 妙言 Tauri × 原版 Mac 设计对照审计

日期：2026-11-29 · 对照对象：原版 `tw93/MiaoYan` main（`70f114f`）与本仓库 `Miaoyan-tauri` v1.0.45

![原版与新版并排对照](./reference/compare-original-vs-current.png)

> **一句话结论**：新版不是「审美变差」，而是**设计系统分叉后没有归队**。外壳用一套自己的冷灰 token，预览沿用的是更早的 DownView 主题；新增的多标签、批注、PDF、TOC、设置弹窗又各自发明了一套样式。结果不是「没有设计」，而是**几套设计同时存在**。

---

## 0. 结论摘要

1. **原版已经有一套被明确记录的设计系统**：单一暖纸、暖墨三级、沙色选择、唯一品牌绿、唯一发丝线、唯一浮动阴影、8/10 圆角族、120/250/80 ms 动效、52pt 统一标题带、三栏骨架。原版代码里甚至记录了被否决的方案（灰侧栏、Bear 石墨侧栏、玻璃侧栏、系统灰分隔线），这些都是刻意的规范约束。
2. **新版只继承了品牌绿和少量工具图标**；纸色、墨色、选择色、链接色、分隔线、阴影、圆角、动效、设置面板、Toast、TOC 全部漂移。预览主题更旧：蓝链接、纯白底、冷灰暗色。
3. **最严重的六类问题**：Windows 双标题栏 + 40px 工具栏；灰底/白面板丢失纸感；预览字体设置不生效且主题是另一套；设置弹窗与原版设置窗口完全不同；TOC/菜单/批注/导出/演示各用一套样式；三级文字对比度 2.61:1 / 3.08:1，不达 WCAG AA。
4. **新版真正更好的地方**：跨平台、多标签、批注、搜索范围/类型筛选、PDF、额外文件夹与深链接、保存失败恢复横幅、虚拟化文件树、Toast 的可读性（最终采用原版深色实现）。这些都应保留，但必须纳入同一套 token。
5. **建议方向：回归纸墨**——不是复刻旧界面，而是把原版现在的系统语言套到新版功能上。2026-11-29 已确认：只做视觉回归、保留统一树、设置独立窗口、Toast 遵从原版深色、一次到位；三栏作为后续可选。

---

## 1. 取证范围与方法

- 原版源码：`tw93/MiaoYan` main `70f114f5b516210def48e6529d87f86b0544b453`。重点读了 `Helpers/Theme.swift`、`Shell/ShellPalette.swift`、`Resources/Images.xcassets/*.colorset`、`Controllers/**`、`Views/PrefsControls.swift`、`Views/Toast.swift`、`Views/Sidebar*`、`Resources/DownView.bundle/css/typography.css`、`theme-light.css`、`theme-dark.css`、`.claude/rules/shell.md`、`editor.md`、`preview.md`。
- 原版截图：官网 `miaoyan.app/assets/shots/zh-split-2400.webp` 与 `readme-zh.webp`（2026-11-15 版本）。
- 新版源码：`src/styles/globals.css`、`src/App.tsx`、`src/components/**`、`public/css/**`、`public/preview-app.html`、`src-tauri/tauri.conf.json`。
- 新版截图：本仓库根目录 `miaoyan-window-screenshot.png`（Windows 实机）。
- 参考图已归档到 [`docs/design/reference/`](./reference/)。

---

## 2. 原版设计哲学（以及它明确否决过的东西）

### 2.1 一张纸贯穿所有列

原版所有主表面共用暖纸色 `#FDFCF9`（浅色）/ `#1E1D1B`（深色），包括文件夹栏、笔记列表、编辑器、预览、设置窗口。列与列之间只允许一条 7% 的暖墨发丝线。

代码里明确记录了被否决的方案（`Helpers/Theme.swift`、`.claude/rules/shell.md`）：

- 「灰侧栏 + 白正文」被否决；
- 「灰色选择」被否决；
- Bear 的石墨色侧栏被否决（太吵、太像 Bear）；
- 玻璃/半透明侧栏被否决（设置窗口也保持不透明，因为「半透明设置面读起来像被否决的玻璃侧栏」）；
- 系统分隔线灰被否决（在纸上发冷、在暗色里太亮）。

这些被否决的方案正好对应新版当前的做法：冷灰侧栏 + 白编辑区 + 绿色选择 + 玻璃 Toast。

### 2.2 暖墨三级 + 沙色选择，绿色只做品牌与动作

- 界面墨色：`#363433` / `#504E49` / `#6B6A64`（浅色），`#F2F0EA` / `#B5B1A7` / `#8E8B83`（深色）。
- 选择是「沙」：侧栏 `#E8E6DC`，笔记列表 `#EFEDE4`，暗色为白色 8% / 7%。原版原话是「selection by sand fill alone」——**选中只改变底色，不改变文字颜色**。绿色留给品牌、开关和当前动作。
- 选择面：8px 圆角，水平内缩 6pt，垂直内缩 3pt；笔记行之间是 0.5pt 行线，两端内缩 20pt（浅色 13%，深色 6.5%）。

新版把选择做成了 `--accent-light` 的绿色底 + `--accent-icon` 绿字，暗色 #424A54，既改变了文字颜色，又把绿色从品牌色降级成了状态色。

### 2.3 一条发丝线，一条浮动阴影，一组圆角

- 列线、编辑/预览分割线、版本历史等面板分割线：同一条 7% 暖墨发丝线（暗色白色 7%）。
- 浮动层（Toast、查找条、图片预览、预览 TOC）：10px 圆角 + **同一个**阴影——浅色黑 10%、半径 6、offset 1.5；深色黑 30%、半径 8、offset 2。
- 选择/输入：8px 圆角；设置控件：24pt 高胶囊。
- 动效只有两个半：反馈 120ms、内容变化 250ms、预览淡出 80ms，全部 ease-out。

新版同时存在 3/4/6/8/12/16px 圆角、`shadow-sm/md/lg`、`0 4px 16px rgba(0,0,0,.12)`、`0 20px 60px rgba(0,0,0,.25)`、Tailwind `shadow-2xl`、玻璃 `backdrop-filter`，以及 100/150/220/280ms（含回弹）的动效。

### 2.4 排版即界面

- 界面字：系统字体（Mac 上 SF + PingFang，中文界面默认 PingFang），标题 14pt medium，说明 12pt，控件 12pt，页签 13pt medium。
- 内容字：编辑器 / 预览 / 界面可分别选字体；新装机若已安装仓耳今楷则默认今楷，否则系统配对。默认字号：编辑 16、预览 16、演示 24。
- 共享字距 `0.02em`；预览行高 `1.64`；标题阶梯 `1.76 / 1.41 / 1.18em`；正文段距 `1.15em`。
- 编辑器语法色来自 Kaku 家族：标题紫 `#5E3DB3`、链接青 `#24837B`、HTML 金 `#B89D4B`、列表/标记暖灰 `#7A7872`、正文 `#403E3C`（暗色对应 Kaku 暗色值）。

新版：界面全局今楷（12px 树行、10px 日期、11px 空态），预览行高 1.74 / 字距 0.04 / 标题 2 / 1.5em（更旧的 Heti 参数），编辑正文 15px。**界面字体和内容字体没有分层**，预览字体设置还完全不生效（见 P0-3）。

### 2.5 52pt 统一标题带 + 三栏骨架

- 窗口使用透明标题栏 + 空的 unified toolbar，得到一条 **52pt** 的标题带；红绿灯、每列自己的控制都在这一条线上。
- 文件夹栏 138–280pt；笔记列表默认 280pt、最小 220pt；编辑器占剩余；窗口最小 960pt。
- 左列在窗口最左时，第一个控件从 92pt 开始（红绿灯结束再留 13pt），不是另起一行。
- 笔记列表：标题 14pt + 日期 12pt；行线 0.5pt、两端内缩 20pt；选中沙色。
- 品牌字标：24pt 鸟 + 「妙言 / MiaoYan」字标（LXGW WenKai 专门切字），绿色，位于文件夹栏顶部，不可选中。

新版：原生标题栏（Windows）+ 40px 工具栏 + 26px 搜索行 + 35px 标签栏 = **三到四条横带**；Windows 下左侧 80px 空白拖拽区（macOS 用作红绿灯位）；无品牌字标；两栏（统一树 + 编辑/预览）。

### 2.6 设置是一个窗口，不是弹窗

原版设置：宽 568pt、52pt 标题带、水平居中的沙色胶囊页签（28pt 高、14pt 横向内边距、13pt medium）、暖纸背景、行式表单（标题 14 medium + 说明 12 tertiary + 右侧控件）、24pt 胶囊控件、绿色开关、分节/行两层发丝线（浅色 16%/13%，深色 12%/6.5%）。设置与主窗口并存，调整排版能即时看到主窗口变化。

新版：680×480 模态遮罩弹窗、左侧 176px 白色栏、蓝色胶囊页签、页签栏顶部 52px 留白（注释写着「留出 titlebar 视觉空间」但弹窗没有 titlebar）、矩形 28px 控件、右上角文字 `×`。改字体时主窗口被遮罩挡住，**看不到效果**。

### 2.7 Toast 与原版

原版 Toast：底部 32pt、深色 `rgba(25,25,25,0.95)`、白字、10px 圆角、0.5pt 边、系统 13pt 字、0.92 不透明度。新版 Toast：顶部 18px、玻璃模糊（20px + saturate 1.6）、12px 圆角、20/60 大阴影。可读性尚可，但材质语言（玻璃/大阴影/顶部）与原版相反；2026-11-29 已确认回到原版深色。

### 2.8 动效与图标

- 图标：工具栏是 20×20 填充模板图标（`xcassets` 的 `icon_*`），侧栏是 `allNotes` / `project` / `openedFile` 等 1.3 描边线图标；两者同 20 网格、同一单色规则，`isTemplate = true` 随主题着色。
- 动效：见 2.3；没有回弹、没有玻璃位移。

新版工具栏把原版 5 个填充图标（侧栏/排版/分栏/预览/演示）与 3 个 Lucide 风格描边图标（TOC/导出/设置）混用；侧栏又换成 1.5 描边的 14px 图标；文件类型用 VS Code 彩色（`#519aba` / `#e37933` / `#e05252`）；还用 `×`、`✓` 文字符号当图标。描边宽度在 1.4–2.6 之间跳。

---

## 3. 原版控件规范速查（可直接作为验收依据）

### 3.1 色彩 token

| 角色 | 浅色 | 深色 |
|---|---|---|
| 纸（所有主表面） | `#FDFCF9` | `#1E1D1B` |
| 界面墨 1/2/3 | `#363433` / `#504E49` / `#6B6A64` | `#F2F0EA` / `#B5B1A7` / `#8E8B83` |
| 编辑器正文 / 标记 | `#403E3C` / `#7A7872` | `#D5D4D6` / `#8E8B83` |
| 品牌绿（唯一强调色） | `#1C5D33` | `#54C59F` |
| 侧栏选择沙 / 列表选择 | `#E8E6DC` / `#EFEDE4` | 白 8% / 白 7% |
| 列线 / 行线 | 暖墨 7% / 13% | 白 7% / 6.5% |
| 预览正文 / 次要 | `#262626` / `#6B6A64` | `#D6D1C6` / `#B5B1A7` |
| 预览链接 | `#1C5D33` | `#54C59F` |
| 预览内容边框 / 引用条 | `#E8E6DC` / `#DDD9CD` | `#3A3936` / `#4A4843` |
| 预览代码底 | `#F5F4ED` | `#282724` |
| 编辑标题紫 / 链接青 / HTML 金 / 列表灰 | `#5E3DB3` / `#24837B` / `#B89D4B` / `#7A7872` | `#8E6AD9` / `#58D8AD` / `#BE9868` / `#8E8B83` |
| Toast | `rgba(25,25,25,0.95)` + 白字 | 同左 |

### 3.2 尺寸与间距

| 项 | 值 |
|---|---|
| 顶部统一标题带 | 52pt（红绿灯中心 26.5pt，标题 top 13，动作 top 16） |
| 文件夹栏 | 138–280pt（拖拽吸附 86pt 关闭） |
| 笔记列表 | 默认 280pt，最小 220pt（吸附 180pt 关闭） |
| 窗口最小宽 | 960pt |
| 选择面 | 8px 圆角，水平内缩 6，垂直内缩 3 |
| 输入框 | 8px 圆角 |
| 浮动层 | 10px 圆角 |
| 行高 | 侧栏约 26–30pt；笔记行 44–48pt（标题 + 日期） |
| 图标 | 工具栏 20pt；侧栏 16–20pt；chevron 10pt |
| 动效 | 120ms / 250ms / 80ms，ease-out |

### 3.3 设置窗口

| 项 | 值 |
|---|---|
| 尺寸 | 宽 568pt，高 = 52 + 最高页内容 |
| 页签 | 水平居中，沙色胶囊，28pt 高、14pt 横向、13pt medium |
| 内边距 | 左右 32pt；页顶 4pt；页底 20pt |
| 行 | 标题 14 medium + 说明 12，行内垂直 12pt，行距 2pt |
| 控件 | 24pt 高胶囊，横向 10–12pt；绿色开关 30×18 |
| 分隔 | 分节 16%/12%，行 13%/6.5% |

### 3.4 预览排版

| 项 | 值 |
|---|---|
| 字号 | 默认 16pt，可调 |
| 行高 / 字距 | 1.64 / 0.02em |
| 标题阶梯 | h1 1.76em、h2 1.41em、h3 1.18em |
| 正文段距 | 1.15em |
| 内容内边距 | 左右 28pt，底部 80pt |
| 预览宽度 | 默认 1000px，可调 |

---

## 4. 新版对照与判定

### 4.1 核心视觉语言

| 维度 | 原版 | 新版 | 判定 |
|---|---|---|---|
| 主表面 | 单一暖纸 `#FDFCF9` / `#1E1D1B` | 冷灰 `#F5F5F5` / `#232832`，编辑区纯白 `#FFFFFF`，Tab 栏白色 `--bg-secondary` | **更差**：丢失纸感，且是原版明确否决的「灰侧栏 + 白正文」 |
| 选择 | 沙色填充，文字不变色 | 绿色 `--accent-light` 底 + 绿色文字；暗色 `#424A54` | **更差**：违反「selection by sand fill alone」 |
| 分隔 | 7% 暖墨发丝线 | 1px `#E0E0E0` / `#343A43` 实线；各处 1px 边框 | **更差**：线更重、更冷，层级靠框不靠留白 |
| 强调色 | 唯一 MiaoYan 绿 | 绿 + 系统蓝 `#007AFF`（设置页签/chevron）+ 预览蓝 `#0C6ADA/#1D9BF0` + 批注琥珀/绿/蓝 | **更差**：强调色碎裂 |
| 阴影 | 一个浮动阴影（10%/30%） | `shadow-sm/md/lg`、`0 4px 16px`、`0 20px 60px`、`shadow-2xl` | **更差**：浮层层级不统一 |
| 圆角 | 8（选择/输入）+ 10（浮动） | 3/4/6/8/12/16 混用 | **更差** |
| 动效 | 120/250/80ms ease-out | 100/150/220/280ms（回弹）/300ms | **更差** |
| 预览 | 暖纸、绿链接、1.64/0.02、16px | 纯白、蓝链接、1.74/0.04、蓝黑暗色、字体设置不生效 | **更差**：另一套主题 |
| 暗色 | 暖黑 `#1E1D1B`，正文 `#D6D1C6` | 冷黑 `#232832`，预览 `#23282D`，蓝链接 `#1D9BF0` | **更差** |
| 对比度 | 三级文字 5.29:1 / 4.95:1 | 三级 2.61:1 / 3.08:1；二级浅色 4.11:1 | **更差**：10px 日期/计数低于 AA |

### 4.2 结构与控件

| 维度 | 原版 | 新版 | 判定 |
|---|---|---|---|
| 窗口 chrome | 52pt 统一标题带；红绿灯与各列控制同一行 | Windows 原生标题栏 + 40px 工具栏（双 chrome）；Windows 下 80px 空拖拽区；macOS 40px 带 | **更差**：更高、更碎、更不原生 |
| 骨架 | 文件夹栏 + 笔记列表 + 编辑/预览 | 统一树 + 编辑/预览 | **更差（保真）**；更紧凑（可作选项） |
| 品牌 | 鸟 + 妙言/MiaoYan 字标，绿色 | 主界面无品牌字标 | **更差** |
| 侧栏行 | 14pt 标签、单色线图标、沙选、计数 12pt | 12pt、Lucide 1.5 描边、绿色选择、彩色文件类型、日期 10px | **更差** |
| 标签栏 | 原版无 | 新增，功能更好；但浅色下激活标签 `#F5F5F5` 与编辑区 `#FFFFFF` 不同色，不连成一体 | **功能更好，样式需归队** |
| 图标 | 20px 填充模板图标，单色 | 5 个填充 + 3 个描边 + 彩色文件图标 + 文字符号；描边 1.4–2.6 | **更差** |
| 设置 | 独立窗口 568，52pt 带，水平沙色页签，行式表单 | 680×480 模态，左侧蓝页签，白侧栏，页签栏顶部 52px 留白，矩形控件 | **更差** |
| TOC | 预览内浮动面板，10px 圆角，一个阴影 | 全高右栏 + 1px 边框 + `shadow-md` + 硬编码英文 `Contents` | **更差** |
| 菜单 | 系统 NSMenu | 至少四种弹出层：树/标签右键 12px 灰 hover；编辑器右键 13px 绿色 hover + 玻璃；导出 popover 14px + `shadow-md`；搜索筛选 popover 12px + `shadow-lg` | **更差**（同一类控件四套） |
| 对话框 | 原生 sheet / 窗口，暖纸 | Settings 0.3 遮罩无模糊；VersionHistory 0.4；Encryption 0.45 + blur 8 + `rounded-2xl shadow-2xl` | **更差** |
| Toast | 底部 32，深色 0.92，10px 圆角 | 顶部 18，玻璃模糊，12px 圆角，20/60 阴影 | **更差**（材质/位置）；已确认改回原版深色 0.92 + 白字 |
| 输入框 | 8px 圆角，轻填充 | 设置：白底 + 0.5px 边；加密：`bg-tertiary` + 1px 边；树重命名：两种样式 | **更差** |
| 空态 | 鸟插画 | `Loading...` / 纯文字；无品牌 | **更差** |

### 4.3 新功能对照

| 功能 | 原版 | 新版 | 判定 |
|---|---|---|---|
| 多标签 | 无 | 有（VS Code 式，可滚动/复用/右键菜单） | **更好**，需纳入系统 |
| 批注 | 无 | 有（右侧挤压面板、选中文字添加、解决/定位） | **更好**，但琥珀/绿/蓝硬编码、无暗色 token、硬编码中文 |
| 搜索 | 单一搜索 | 有范围/文件类型筛选 | **更好** |
| PDF | 无 | 有（缩放/适宽/页内搜索/高亮） | **更好** |
| 文件库 | 单一库 | 额外文件夹、拖拽导入、深链接 | **更好** |
| 保存恢复 | 自动保存 | 保存失败横幅、版本历史、恢复 | **更好** |
| 跨平台 | macOS only | Tauri Windows/Linux | **更好** |
| 虚拟化树 | 笔记列表 | 虚拟化统一树 | **性能更好** |
| 演示/导出 | 本地 Reveal + white_var/night_var；浅色导出保持白底（原版有意） | CDN Reveal + white/night；导出硬编码白/蓝黑 + CDN 字体 | **更差**（离线与主题一致性；浅色白底本身不算错） |

---

## 5. 不一致清单（按优先级）

### P0 · 直接破坏「同一个应用」的感觉

**P0-1 双窗口 chrome / 多条横带**
- 证据：`src/App.tsx:173-215`（40px 工具栏 + Windows 下 80px 空拖拽区）、`:178`、`:181`；`src-tauri/tauri.conf.json:20-22`（`decorations: true` + `titleBarStyle: "Overlay"`）；截图显示 Windows 原生标题栏 + 40px 工具栏。
- 原版：52pt 统一标题带，控件在红绿灯同一行（`Controllers/ViewController+Layout.swift`、`Controllers/MainWindowController.swift`）。
- 修复：目标 52pt 统一带；macOS 用 Overlay，Windows 用自绘 caption 按钮或把带并入原生 caption；Windows 下删除 80px 空 lane，macOS 保留红绿灯位；搜索/标题/模式按钮回到 52pt 带，不再各占一行。

**P0-2 纸色 / 选择色 / 分隔线整体漂移**
- 证据：`src/styles/globals.css:26-55`（`--bg-primary #F5F5F5`、`--bg-secondary #FFFFFF`、`--selection-bg #CCCCCC`、`--border #E0E0E0`）；`:107-130`（暗色 `#232832`、`#2A3038`、`#424A54`）；`src/components/sidebar/UnifiedTree.tsx:210-219`（绿色选择）；`TabBar.tsx:218-219`（白底 35px 栏）；`Editor.tsx:81-82`（纯白编辑器）。
- 修复：统一 `--paper`；所有主表面同纸；选择改沙色且不改文字色；列线改 7% 暖墨；删除 `--bg-secondary` 作为主面板底色。

**P0-3 预览是另一套主题，且预览字体设置不生效**
- 证据：`public/css/theme-light.css:5-45`（`--bg-color #FFFFFF`、`--text-secondary #777`、`--link-color #0C6ADA`、`--border-color #e6e6e6`、`--code-bg #f7f7f7`）；`public/css/theme-dark.css:7-13`（`#23282D`、`#E7E9EA`、`#1D9BF0`）；`public/css/typography.css:21-24`（1.74 / 0.04em）、`:88-94`（2em / 1.5em 标题）；`src/stores/settings-store.ts:25-26` 有 `preview_font_family` / `preview_font_size`，但 `src/components/preview/Preview.tsx` 从未使用，`public/preview-app.html` 固定使用内置今楷。
- 修复：预览 token 与主应用同源；字体/字号设置接线（或删掉设置，二选一，不能挂空控件）；排版回到 1.64 / 0.02 / 1.76·1.41·1.18；链接改品牌绿。

**P0-4 设置体验与原版不同，且阻断实时预览**
- 证据：`src/components/settings/SettingsDialog.tsx:70`（0.3 遮罩）、`:82-96`（680×480、页签栏顶部 52px 空 padding）、`:100-121`（左侧 176px、蓝 `--system-blue` 页签）、`:569-614`（白底矩形 select + 蓝 chevron）、`:618-680`（28px 矩形 input）、`:535-556`（右对齐标签列）。
- 原版：独立窗口、52pt 带、水平沙色胶囊页签、暖纸、行式表单、24pt 胶囊控件（`Views/PrefsControls.swift`、`Controllers/PrefsWindowController.swift`）。
- 修复：优先恢复独立设置窗口；若必须模态，至少去遮罩阻断（非模态浮层）、沙色页签、纸张底、胶囊控件、去掉页签栏顶部 52px 死区。

**P0-5 浮层/辅助控件各有一套**
- TOC：`src/components/shared/TableOfContents.tsx:66-77,86-94` 全高右栏 + 1px 边 + `shadow-md` + 硬编码英文 `Contents` / `No headings found` / `×`。
- 批注：`src/components/preview/AnnotationPanel.tsx:165,205,228-239,287,310-319,355-357` 琥珀 `#d69e2e`、绿 `#48bb78`、蓝兜底 `#2b6cb0`、`--text-muted`（未定义）、硬编码中文。
- 菜单：`src/components/editor/ContextMenu.tsx:105-112,139-141`（13px、绿底白字 hover、blur 10）vs `UnifiedTree.tsx:1347-1348` 与 `TabBar.tsx:130-137`（12px、灰 hover、0.2 阴影）vs 导出 popover（14px、6×20、`shadow-md`）vs 搜索筛选 popover（`bg-primary` + `shadow-lg`）。
- 对话框：`SettingsDialog.tsx:70` 0.3 vs `VersionHistory.tsx:66,73` 0.4 + `shadow-lg` vs `EncryptionDialog.tsx:156,166` 0.45 + blur + `rounded-2xl shadow-2xl`。
- 修复：一个「浮动层」规范：10px 圆角 + 一个阴影 + 纸面；一个菜单规范；一个对话框规范；一个遮罩（0.25–0.3，无玻璃）。

**P0-6 对比度不达标**
- 计算（WCAG）：新版浅色三级 `#999999` on `#F5F5F5` = **2.61:1**；深色三级 `#6B737D` on `#232832` = **3.08:1**；浅色二级 `#777777` = **4.11:1**。这些被用于 10px 日期、计数、空态。
- 原版：`#6B6A64` on `#FDFCF9` = **5.29:1**；`#8E8B83` on `#1E1D1B` = **4.95:1**；`#504E49` = **8.10:1**。
- 修复：直接采用原版暖墨三级；元信息最小 12px；10px 仅用于非文本装饰。

### 5.4 同一控件，多套实现（你提到的「样式排布都不一样」）

| 控件 | 实现 A | 实现 B | 实现 C / D | 结论 |
|---|---|---|---|---|
| 选择态 | 原版：沙色填充，文字不变色 | 树：绿色 `accent-light` 底 + 绿字 | 设置：蓝色系统页签；编辑器右键：整行绿色 hover | 4 套 |
| 输入框 | 设置：白底 + 0.5px 边 | 加密：`bg-tertiary` + 1px 边 | 树重命名：`bg-primary` + 1px accent；文件夹重命名：`bg-tertiary` + 1px accent + 3px 圆角；PDF 搜索：1px 边 | 5 套 |
| 菜单/弹出层 | 树/标签右键：12px、5×12、0.2 阴影 | 编辑器右键：13px、绿色 hover、blur 10、0.12 阴影 | 导出 popover：14px、6×20、`shadow-md`；搜索筛选：`bg-primary` + `shadow-lg` | 4 套 |
| 遮罩 | 设置：0.3 无模糊 | 版本历史：0.4 无模糊 | 加密：0.45 + blur 8 | 3 套 |
| 关闭按钮 | TOC/设置/版本历史：文字 `×` | 标签：SVG 关闭 | PDF：SVG 关闭 | 3 套 |
| 链接 | 品牌绿 `#1C5D33` | 编辑器青 `#24837B` / 新版 `#05A69A` | 预览蓝 `#0C6ADA` / 暗色 `#1D9BF0` | 3 种语义 |
| 按钮 | 工具栏 28px 图标钮 | 设置 28px 白底矩形 | 欢迎页 `rounded-lg` 绿底；批注 `#fff` 小按钮；PDF 26px 工具钮 | 5 套 |
| 图标 | 工具栏：5 填充 + 3 描边 | 侧栏：14px 描边 | 文件类型：彩色；TOC/设置：文字符号 | 3 套语言 |

### 5.5 同一动作，不同反馈

- **新建文件夹**：`src/App.tsx:801` 与 `UnifiedTree.tsx:955` 用浏览器 `prompt('New folder name:')`，而删除/丢弃用 Tauri 原生 confirm，加密/版本用自制对话框；三种模态语言。
- **改字体**：设置里能改「预览字体/字号」，但预览完全不接收（P0-3）；模态遮罩又挡住主窗口，改完看不到效果。
- **切换预览/主题**：应用 chrome 跟随 token，预览 iframe 却是另一套蓝链接白底；切主题时两半颜色不同步。
- **演示/导出**：离开应用语言，走 CDN Reveal white/night 与硬编码白/蓝黑；断网不可用。
- **搜索**：文件树搜索、PDF 页内搜索、设置页快捷键列表三种输入框样式。
- **悬停**：工具栏灰底、树绿色选择、编辑器右键整行绿底白字、设置蓝页签——同一个「指向/选中」动作有四种反馈。

### P1 · 一致性与保真

- **P1-1 三栏 → 两栏**：笔记列表（标题+日期+行线+All Notes 标题）和品牌字标消失。原版是三栏核心骨架；**2026-11-29 已确认本轮保留统一树（视觉回归）**。修复：统一树套用同样的行规范（14px、沙选、单色线图标、发丝行线、44px 笔记行）；三栏作为后续可选。
- **P1-2 界面字体全局今楷**：原版界面是系统字、内容才可选今楷。建议 UI = 系统栈（PingFang/Segoe UI），编辑/预览 = 今楷（保留你的偏好并接线）。
- **P1-3 字号/密度**：树 12px、日期 10px、空态 11px vs 原版 14/12/13；笔记列表 44–48px 行高被压成 26px。建议内容密度回归原版。
- **P1-4 图标语言**：工具栏 5 填充 + 3 描边混用；侧栏用 Lucide 1.5 描边 + VS Code 彩色文件类型；TOC/设置用文字符号。修复：工具栏统一原版 20px 填充（新增功能同族重绘）；侧栏统一原版 1.3 描边线图标（allNotes/project/openedFile/pin），单色，删除彩色类型；Chevron 10px。
- **P1-5 标签栏**：浅色激活标签 `--bg-primary` 比编辑区 `--bg-secondary/白` 更深，不连成一体；建议标签栏与编辑区同纸，激活标签与纸面融合，用文字层级 + 发丝线 + dirty 点表示状态。
- **P1-6 Toast**：**已确认遵从原版**：底部 32、`rgba(25,25,25,0.92)` + 白字、10px 圆角、一个浮动阴影、13px；移除玻璃与 20/60 阴影。可读性由白字与 0.92 不透明度保障。
- **P1-7 边框宽度/圆角/阴影/动效**：统一 0.5px 发丝、8/10 圆角、一个浮动阴影、120/250/80ms。
- **P1-8 输入/按钮控件**：设置白底矩形、加密 `bg-tertiary`、树重命名两种（`bg-primary + accent 1px` vs `bg-tertiary + accent-icon 1px + 3px`）、PDF 输入又一套。统一为原版「轻填充 + 0.5px 发丝 + 8px 圆角」；设置控件用 24pt 胶囊。
- **P1-9 深色模式**：主应用冷黑、预览更冷、链接蓝、批注无暗色 token。统一暖黑 + 绿色链接 + 批注 token。
- **P1-10 硬编码与死代码**：`--text-muted` 被使用但未定义；`--selection-bg`、`--selection-active`、`--link`、`--toast-bg` 等定义未用；`src/components/sidebar/{Sidebar,FolderPane,NoteListPane,CombinedSidebar}.tsx` 与 `src/components/notes-list/NotesList.tsx` 已无引用，却保留另一套样式与 `prompt()`。建议删除或收编。
- **P1-11 本地化**：TOC（英文）、VersionHistory（英文）、AnnotationPanel（中文硬编码）与其余 i18n 不一致。

### P2 · 细节

- 原生 `prompt()` 新建文件夹（`src/App.tsx:801`、`UnifiedTree.tsx:955` 等）：保留浏览器原生对话框，未跟随应用主题。
- 焦点态：输入框大量 `outline-none`，没有统一 `focus-visible` 环；原版有 focus ring。
- 滚动条：自绘 6px 黑色 15%；原版 macOS overlay。建议按平台使用 overlay，Windows 用细滚动条 + 暖墨色。
- `×` 文本关闭按钮（TOC、VersionHistory、Settings）与 SVG 图标混用。
- 空态只有文字；原版有鸟。

---

## 6. 新版确实更好的地方（保留清单）

1. 跨平台（Windows/Linux）与 Tauri 壳。
2. 多标签编辑（滚动、复用、右键批量关闭、脏点、持久化）。
3. 批注（选中文字、解决/定位、右栏挤压不遮挡）。
4. 搜索范围/文件类型筛选、虚拟化树。
5. PDF 阅读（缩放、适宽、页内搜索、高亮）。
6. 额外文件夹、拖拽导入、`miaoyan://` 深链接、文件关联。
7. 保存失败横幅、版本历史、恢复流程。
8. Toast 的可读性（原版深色底白字即可满足，不需要玻璃）。
9. 设置里暴露了更多排版选项（预览字体/字号、行高、字距），但必须接线。
10. 深色模式已存在，只需暖化与统一。

---

## 7. 根因与建议

根因不是「AI 不会设计」，而是缺少四件事：

1. **单一 token 源**：应用 chrome 与预览 CSS 各自维护颜色；预览甚至是 2026-07 的旧 DownView 主题。
2. **组件没有归口**：TOC/批注/菜单/设置/Tab 各自写样式，没有共享的 Floating/Menu/Dialog/Field 组件。
3. **没有视觉回归基线**：没有「原版截图 + token 快照」的对比流程，分叉无声发生。
4. **没有设计 lint**：硬编码 hex、未定义 var、0.5/1px 混用、圆角/阴影随意值没有拦截。

建议：

- 先建立 **`docs/design/DESIGN.md`（本目录）作为唯一规范**，把原版 token 映射到现有 CSS 变量。
- 所有组件只允许使用 token；新增组件必须先落规范再实现。
- 加一个轻量检查：组件里禁止裸 hex（token 文件除外）、禁止未定义 `var(--*)`、对比度检查、1440×900 与 960×600 截图。
- 预览主题从主应用 token 生成（或共用一份变量），不再单独维护。

---

## 8. 已确认的决策（2026-11-29）

1. **骨架**：只做视觉回归，保留统一文件树与现有信息架构；三栏作为后续可选，不在本轮范围。
2. **设置**：独立窗口（非模态），原版 568–620pt + 水平沙色页签，可边调边看主窗口。
3. **Toast**：遵从原版深色 `rgba(25,25,25,0.92)` + 白字、底部 32、10px 圆角、一个阴影。
4. **范围**：一次到位，阶段 0–3（token、52pt 书眉、标签、设置窗口、TOC、批注、菜单、Toast、PDF、导出/演示），不含三栏。
5. **内容字体**（按建议落地）：界面系统字 + 编辑/预览今楷；预览字体/字号设置必须接线。

---

## 9. 证据索引

原版（main @ `70f114f`）：

- [Helpers/Theme.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Helpers/Theme.swift)
- [Shell/ShellPalette.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Shell/ShellPalette.swift)
- [Controllers/ViewController+Layout.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Controllers/ViewController%2BLayout.swift)
- [Controllers/PrefsWindowController.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Controllers/PrefsWindowController.swift)
- [Views/PrefsControls.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Views/PrefsControls.swift)
- [Views/Toast.swift](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Views/Toast.swift)
- [Resources/DownView.bundle/css/typography.css](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/Resources/DownView.bundle/css/typography.css)
- [.claude/rules/shell.md](https://github.com/tw93/MiaoYan/blob/70f114f5b516210def48e6529d87f86b0544b453/.claude/rules/shell.md)

新版（本仓库）：

- `src/styles/globals.css`（token）
- `src/App.tsx`（工具栏/窗口）
- `src/components/sidebar/UnifiedTree.tsx`（树/选择/搜索/菜单）
- `src/components/editor/TabBar.tsx`、`Editor.tsx`、`ContextMenu.tsx`
- `src/components/settings/SettingsDialog.tsx`
- `src/components/preview/Preview.tsx`、`AnnotationPanel.tsx`
- `src/components/shared/Toast.tsx`、`TableOfContents.tsx`、`ExportMenu.tsx`、`VersionHistory.tsx`、`EncryptionDialog.tsx`
- `public/css/theme-light.css`、`theme-dark.css`、`typography.css`
- `public/preview-app.html`
- `src-tauri/tauri.conf.json`

截图：`docs/design/reference/`（原版分栏、原版三设备、当前 Windows、并排对照）。