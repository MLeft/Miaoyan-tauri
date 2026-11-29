# MiaoYan Design Spec v2 · 回归纸墨

> 本文件是 MiaoYan Tauri 的目标设计规范，方向为「忠于原版 Mac 妙言、更优雅」。  
> 对照与问题清单见 [audit-original-vs-tauri.md](./audit-original-vs-tauri.md)；参考图见 [reference/](./reference/)。

---

## 0. 一句话方向

**把原版那张「暖纸」重新铺满整个应用：所有主表面同纸，选择是一方沙，强调色只有 MiaoYan 绿；一条 52pt 书眉、一条发丝线、一个浮动阴影；界面用系统字，正文用今楷；新增的标签、批注、TOC、设置、PDF 全部收编进这套语言。**

这不是复刻 2026 年 7 月的旧界面，而是把原版当前已经系统化的纸墨规范，应用到 Tauri 版的新功能上。

---

## 1. 设计原则（按优先级）

1. **一张纸**：窗口、文件夹栏、笔记列表、标签栏、编辑器、预览、设置、PDF 背景，全部使用同一纸色。禁止「灰侧栏 + 白正文」的拼贴；白只属于 PDF 页和用户内容里的图片。
2. **暖墨三级**：界面文字只用 `Ink 1/2/3` 三档暖灰；编辑器正文与预览正文各有独立墨色。禁止冷灰 `#999/#777/#6B737D`。
3. **沙色选择，绿色只做品牌与动作**：选中 = 沙色填充 + 文字不变色；hover = 轻填充；绿色只用于品牌字标、开关、脏点、当前动作。
4. **一条发丝线**：列线、面板分割线 7% 暖墨；笔记行线 13%（暗色 6.5%）且两端内缩。禁止 1px `#E0E0E0` 实线框。
5. **一个浮动层**：所有浮层（Toast、TOC、菜单、对话框、查找条）共用 10px 圆角 + 同一个阴影。禁止玻璃模糊、`shadow-2xl`、20/60 大阴影。
6. **排版即界面**：界面系统字 14/13/12；内容 16px 今楷；预览 1.64 行高、0.02em 字距、1.76/1.41/1.18 标题阶梯。
7. **52pt 书眉**：窗口只有一条 52pt 的标题带，红绿灯/窗口按钮与各列控制在同一行；不再有独立的 40px 工具栏、26px 搜索行、35px 标签栏三条横带。
8. **克制动效**：反馈 120ms、内容变化 250ms、预览淡出 80ms，ease-out；没有回弹、没有玻璃位移。

---

## 2. Design Tokens

### 2.1 CSS 变量（目标）

```css
:root {
  /* 纸与墨 */
  --paper: #FDFCF9;
  --ink-1: #363433;        /* 界面主文字、标题 */
  --ink-2: #504E49;        /* 次要文字、说明 */
  --ink-3: #6B6A64;        /* 元信息、图标（正文最小 12px） */
  --editor-ink: #403E3C;   /* 编辑器正文 */
  --markup: #7A7872;       /* 编辑器标记、列表符号 */

  /* 品牌与选择 */
  --brand: #1C5D33;
  --brand-hover: #175030;
  --brand-08: rgba(28, 93, 51, 0.12);  /* 只用于品牌淡染，不用于选择 */
  --sand: #E8E6DC;          /* 侧栏选择 */
  --list-selection: #EFEDE4;/* 笔记列表选择 */
  --selection-ink: inherit; /* 选中不改变文字颜色 */

  /* 线与填充 */
  --hairline: rgba(31, 30, 28, 0.07);      /* 列线/面板线 */
  --row-hairline: rgba(31, 30, 28, 0.13);  /* 笔记行线 */
  --field-fill: rgba(31, 30, 28, 0.045);   /* 搜索框/输入底 */
  --control-fill: rgba(20, 20, 19, 0.06);  /* 设置胶囊控件 */
  --control-hover: rgba(20, 20, 19, 0.09); /* hover */

  /* 预览内容 */
  --preview-text: #262626;
  --preview-secondary: #6B6A64;
  --preview-link: #1C5D33;
  --border: #E8E6DC;        /* 预览表格/代码框/图片框 */
  --quote-bar: #DDD9CD;
  --code-bg-preview: #F5F4ED;
  --code-bg-editor: #F7F7F7;

  /* 编辑器语法 */
  --syntax-title: #5E3DB3;  /* 标题紫 */
  --syntax-link: #24837B;   /* 链接青 */
  --syntax-html: #B89D4B;   /* 编辑器 HTML 标签金 */
  --syntax-gold: #9A7400;   /* 粗体/删除线/行内代码金 */
  --syntax-list: #7A7872;   /* 列表符号 */

  /* 浮层 */
  --toast-bg: rgba(25, 25, 25, 0.92);
  --toast-ink: #FFFFFF;
  --toast-border: rgba(255, 255, 255, 0.12);
  --scrim: rgba(31, 30, 28, 0.28);          /* 无模糊 */
  --shadow-floating: 0 1.5px 6px rgba(0, 0, 0, 0.10);

  /* 形状与运动 */
  --radius-selection: 8px;
  --radius-field: 8px;
  --radius-float: 10px;
  --radius-pill: 999px;
  --motion-feedback: 120ms;
  --motion-change: 250ms;
  --motion-preview: 80ms;
  --ease: ease-out;

  /* 字体 */
  --font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
             "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --font-content: "TsangerJinKai02", "PingFang SC", "Hiragino Sans GB",
                  "Microsoft YaHei", serif;
  --font-code: "SF Mono", "JetBrains Mono", "Cascadia Code", Consolas, monospace;
}

.dark {
  --paper: #1E1D1B;
  --ink-1: #F2F0EA;
  --ink-2: #B5B1A7;
  --ink-3: #8E8B83;
  --editor-ink: #D5D4D6;
  --markup: #8E8B83;

  --brand: #54C59F;
  --brand-hover: #48B08C;
  --brand-08: rgba(84, 197, 159, 0.15);
  --sand: rgba(255, 255, 255, 0.08);
  --list-selection: rgba(255, 255, 255, 0.07);

  --hairline: rgba(255, 255, 255, 0.07);
  --row-hairline: rgba(255, 255, 255, 0.065);
  --field-fill: rgba(255, 255, 255, 0.06);
  --control-fill: rgba(255, 255, 255, 0.07);
  --control-hover: rgba(255, 255, 255, 0.10);

  --preview-text: #D6D1C6;
  --preview-secondary: #B5B1A7;
  --preview-link: #54C59F;
  --border: #3A3936;
  --quote-bar: #4A4843;
  --code-bg-preview: #282724;
  --code-bg-editor: #292E33;

  --syntax-title: #8E6AD9;
  --syntax-link: #58D8AD;
  --syntax-html: #BE9868;
  --syntax-gold: #DAAE76;
  --syntax-list: #8E8B83;

  --shadow-floating: 0 2px 8px rgba(0, 0, 0, 0.30);
  --scrim: rgba(0, 0, 0, 0.45);
}
```

### 2.2 与现有 token 的映射

| 现有 | 目标 | 说明 |
|---|---|---|
| `--bg-primary #F5F5F5` | `--paper` | 主表面统一纸色 |
| `--bg-secondary #FFFFFF` | `--paper` | 不再作为主面板底色；浮动层也用纸 |
| `--bg-tertiary #EBEBEB` | `--control-hover` / `--field-fill` | 只作为 hover/填充，不作为面板 |
| `--text-primary #262626` | `--ink-1`（UI）/ `--editor-ink`（编辑器） | 界面与正文分开 |
| `--text-secondary #777` | `--ink-2` | 对比度 4.11 → 8.10 |
| `--text-tertiary #999` | `--ink-3` | 对比度 2.61 → 5.29 |
| `--accent` | `--brand` | 保留品牌绿 |
| `--accent-light` | `--sand` / `--brand-08` | 选择用沙；品牌淡染才用绿色 |
| `--border #E0E0E0` | `--hairline` 或 `--border` | 列线用 7% 发丝；预览内容框用 `--border` |
| `--selection-bg #CCCCCC` | `--sand` / `--list-selection` | 删除灰色选择 |
| `--link #05A69A` | `--syntax-link` / `--preview-link` | 编辑器青、预览绿 |
| `--toast-surface` + `--shadow-lg` | `--toast-bg` + `--shadow-floating` | 去掉玻璃与大阴影 |
| `--system-blue` | 不再用于应用 chrome | 设置页签用沙色；开关用绿色 |
| `--shadow-sm/md/lg` | `--shadow-floating` | 只保留一个浮层阴影 |
| `--radius-*` 混用 | `--radius-selection/field(8)`、`--radius-float(10)`、`--radius-pill` | 删除 3/4/12/16 在应用 chrome 中的使用 |

---

## 3. 排版规范

### 3.1 界面字（UI）

| 层级 | 字号 | 字重 | 颜色 | 用途 |
|---|---|---|---|---|
| 文档标题 | 14 | 500 | `--ink-1` | 52pt 带里的当前笔记标题 |
| 行标题 / 标签 | 14 | 400 | `--ink-1` | 文件夹行、笔记标题、设置行标题 |
| 控件 / 页签 | 13 | 400（页签 500） | `--ink-1` 或 `--ink-2` | 按钮、输入、页签 |
| 说明 / 元信息 | 12 | 400 | `--ink-3` | 日期、计数、说明、快捷键 |

- 界面字使用 `--font-ui` 系统栈；中文 Windows 回退到微软雅黑，macOS 回退到 PingFang。
- 禁止把今楷用于界面控件、标签、按钮、设置表单；今楷只用于正文内容与品牌字标。
- 元信息最小 12px；10px 只能用于非文本装饰（如小圆点）。

### 3.2 内容字（编辑器 / 预览）

- 字体：默认 `--font-content`（仓耳今楷，保留你的签名）；设置项必须真实生效。
- 字号：默认 16px（原版 16；当前 15 可保留为个人设置，但默认回到 16）。
- 编辑器行高：保留可调；建议默认 1.7（demo 使用；当前 1.3 偏紧，可按个人写作习惯保留）。
- 预览：行高 `1.64`、字距 `0.02em`、正文段距 `1.15em`；标题阶梯 `h1 1.76em / h2 1.41em / h3 1.18em / h4-h6 1em`；内容内边距左右 28–44px（demo 44）、底部 80px；阅读宽默认 1000px（沿用设置）。
- 代码：`--font-code`；编辑器代码块保留原版 Highlightr 暖色（atom-one-light / tomorrow-night-blue）；预览代码块沿用 GitHub 配色。
- 编辑器语法：
  - 标题 `--syntax-title`（粗）
  - 链接 / URL `--syntax-link`
  - HTML 标签 `--syntax-html`（30%/15% 向纸色混合的金）
  - 粗体 / 删除线 / 行内代码 `--syntax-gold`
  - 列表符号 / 标记 `--syntax-list`
  - 正文 `--editor-ink`；标记 `--markup`

### 3.3 品牌字标

- 24px 鸟 + 「妙言 / MiaoYan」字标，绿色，位于文件夹栏 52pt 带内。
- 中文用原版 `MiaoYanMark`（LXGW WenKai 切字，OFL）或 `--font-content` 近似；中文 tracking 0.12em。
- 字标不可选中、不可点击；其下是 `All Notes` 行。

---

## 4. 布局与尺寸

### 4.1 窗口

| 项 | 值 |
|---|---|
| 最小窗口 | 960 × 600 |
| 默认窗口 | 1280 × 760（保持现有） |
| 标题带 | 52px，所有列共用一条；底部 7% 发丝线 |
| macOS | 透明标题栏 + 红绿灯；红绿灯中心在 26.5px；第一列控件从 92px 开始 |
| Windows | 自绘 52px 标题带 + Win11 风格 caption 按钮（最小化/最大化/关闭 46×52，hover 满高；关闭 hover 用 Win 红 #C42B1C），不要「原生标题栏 + 40px 工具栏」的双 chrome |
| 拖拽 | 52px 带的空白区域可拖拽；Windows 下不要单独 80px 空 lane，macOS 保留红绿灯位 |

### 4.2 骨架（本轮：统一树；三栏作为后续选项）

**已确认：只做视觉回归，保留现有统一文件树 + 编辑/预览结构，不恢复三栏。**

| 区域 | 宽度 | 内容 |
|---|---|---|
| 统一文件树 | 默认 220，最小 138，最大 280 | 52pt 带内的品牌字标；下方搜索框、All Notes、文件夹行、笔记行（标题 + 日期）、额外文件夹 |
| 编辑 / 预览 | 剩余空间 | 52pt 带：笔记标题 + 模式按钮；下方标签条 32px；再下方编辑 / 预览 / 批注 |

- 列之间只画 7% 发丝线；不画 1px 实线，不给列加背景色。
- 统一树的行规范见 4.4；原版三栏的文件夹栏 / 笔记列表 / 编辑行规范同样适用，后续若要恢复三栏可直接复用。
- 原版三栏（文件夹 + 笔记列表 + 编辑）作为后续可选阶段；若恢复，笔记列表默认 280、最小 220、行高 44、日期 12。
- 窄窗时分栏预览仍可用；文件树可折叠，不要永久隐藏。

### 4.3 52pt 带上的控制分布

- 文件夹栏：品牌字标（左侧，红绿灯之后）。
- 笔记列表：搜索框（高 28，圆角 8，`--field-fill` 底 + 0.5px `--hairline` 边，图标 14 `--ink-3`，文字 13）；新建笔记 / 新建文件夹图标在搜索框右侧。
- 编辑列：当前笔记标题 14/500（left 29）；右侧依次为 分栏、排版、预览、演示、TOC、导出、设置（20px 图标，28px 按钮，gap 4）。侧栏开关放在文件夹栏或标题带左端。
- 所有控制在 52px 带内垂直居中；不再有独立的全局工具栏。

### 4.4 行与选择

| 控件 | 高度 | 选择 | hover | 缩进 |
|---|---|---|---|---|
| 文件夹行 | 30 | 沙色 8px 胶囊，内缩 6/3；文字 `--ink-1` | `--control-hover` | 14px/层 |
| 笔记行 | 44 | `--list-selection` 8px 胶囊；文字 `--ink-1` | `--control-hover` | 14px/层（树） |
| 笔记行线 | 0.5px | `--row-hairline`，左右内缩 20 | 选中行及上一行隐藏 | — |
| All Notes 行 | 30 | 沙色胶囊 | `--control-hover` | 0 |

- 选中不改变文字颜色；绿色只出现在品牌、脏点、开关、当前动作。
- 计数 / 日期：12px `--ink-3`，不再用 10px + 0.4 opacity。

### 4.5 标签条（新增功能，纳入系统）

- 高度 32px，位于编辑列 52pt 带之下、编辑器之上；背景 `--paper`，底部 7% 发丝线。
- 标签：13px；激活文字 `--ink-1`、字重 500；非激活 `--ink-2`；横向 padding 12（保留你的标题缩进习惯）。
- 激活标签与编辑器同为纸色，不画底、不画绿色块；用「文字层级 + 纸面连续」表达激活。
- 脏点 6px `--brand`；关闭图标 14 `--ink-3`，hover 出现；中键关闭；右键菜单统一。
- 标签条不单独占一条白色横带；它与编辑器融为一体。

### 4.6 图标

- **工具栏：一套 20px 填充模板图标**（原版 `icon_*`）：侧栏、排版、分栏、预览、演示、TOC、导出、设置。新增图标按同族重绘，不混 Lucide 描边。
- **侧栏：一套 16px 单色线图标**（原版 `allNotes` / `project` / `openedFile` / `pin`，1.3 描边），统一 `--ink-3` 或继承行色；PDF 可用小字 `PDF` 角标，不用彩色。
- Chevron 10px，1.6 描边（线图标区域唯一例外）。
- 禁止 emoji、文字符号 `×/✓` 当图标；关闭/勾选用 SVG。
- 禁止 VS Code 彩色文件类型（`#519aba/#e37933/#e05252`）；类型只用形状区分。

---

## 5. 组件规范

### 5.1 编辑器

- 背景 `--paper`（不是 `#FFFFFF`）；行号槽透明，行号 11px `--ink-3`（透明度不高于 0.5）。
- 正文 `--editor-ink`，16px，行高可调（建议 1.6），内容左右 padding 20px。
- 当前行 1.5% 墨色底；选择沙色 `--list-selection`（暗色白 7%）；光标 `--editor-ink`。
- 语法色见 3.2；不再使用 `#A077FF/#61FFC9/#F2891F`。
- 代码块：保留 Highlightr 主题；行内代码 `--syntax-gold` + `--code-bg-editor` 底。

### 5.2 预览

- 背景 `--paper`；正文 `--preview-text` 16px；次要 `--preview-secondary`；链接 `--preview-link`；边框 `--border`；引用条 `--quote-bar`；代码底 `--code-bg-preview`。
- 排版见 3.2；标题颜色默认继承正文（原版预览标题是墨色，不是紫；紫只用于编辑器源码）。
- 图片、表格、Mermaid、KaTeX 的边框/文字/线条使用同一组 token；浅色导出保持白底属于原版行为，但应用内预览必须是纸色。
- 预览字体 / 字号设置必须实时生效：通过 `preview_font_family` / `preview_font_size` 注入 iframe，而不是在 CSS 里写死今楷。

### 5.3 批注（新增）

- 右侧挤压面板，宽 260–300，左缘 7% 发丝线；背景 `--paper`；不做全高白栏。
- 标题 13/500 `--ink-1`；计数 12 `--ink-3`；关闭用 14px SVG。
- 批注列表：扁平列表，不做彩色圆角卡片堆叠。
  - 引用条 2px `--syntax-gold`（或 `--quote-bar`），引用文字 12 `--ink-2`，最多两行。
  - 批注正文 13 `--ink-1`；元信息 12 `--ink-3`。
  - hover `--control-hover`；选中/待处理沙色底；已解决：左侧 2px `--brand` + 8% `--brand` 底 + 绿色勾 SVG，整体不降到 0.7 透明度。
  - 批注之间的分隔用 7% 发丝线，不用边框卡片。
- 所有文案走 i18n；暗色自动跟随 token。

### 5.4 TOC

- 预览内的浮动面板：宽 220，10px 圆角，`--paper` 底，0.5px `--hairline` 边，`--shadow-floating`。
- 标题 12 `--ink-3`（本地化「目录」）；条目 13 `--ink-2`，当前条目 `--ink-1` + 3px `--brand` 左侧点/线；hover `--control-hover`；无全高边框栏。
- 关闭 14px SVG；支持键盘 Esc；不硬编码英文。

### 5.5 菜单 / 右键菜单

- 所有菜单（树、标签、编辑器、TOC）共用一套：
  - `--paper` 底，10px 圆角，0.5px `--hairline` 边，`--shadow-floating`；无 blur。
  - 行高 28，横向 padding 12，字号 13；快捷键 12 `--ink-3` 右对齐。
  - hover：`--sand` 底 + `--ink-1` 文字（不是绿底白字）；禁用 `--ink-3` 40%。
  - 分隔线 0.5px `--hairline`，上下 4px。
- 原生 `prompt()` / `confirm()` 全部替换为应用内对话框（见 5.6）。

### 5.6 对话框与设置

**通用对话框**：遮罩 `--scrim`（无 blur）；面板 `--paper`、10–12px 圆角、0.5px `--hairline`、`--shadow-floating`；标题 14/500；正文 13；按钮 24–28px 胶囊（`--control-fill` / hover `--control-hover`；主按钮 `--brand` + 白字）；关闭用 SVG；进入 250ms ease-out。

**设置窗口**（推荐恢复独立窗口）：

- 宽 568（5 个页签可用 600–640），高 = 52 + 最高页内容；标题带 52px；暖纸；可与非模态主窗口并存（改字体即时看到主窗口）。
- 页签：水平居中；沙色胶囊 28px 高、横向 14、13/500；未选中透明；等宽等高。
- 内容：左右 32 内边距；页顶 4、页底 20；行式表单：标题 14/500 + 说明 12 `--ink-3` + 右侧控件；行内垂直 12、行间 2。
- 控件：24px 高胶囊；`--control-fill` 底（不是白底），hover `--control-hover`；输入/下拉 13px；下拉 chevron `--ink-3`（不是蓝色）；开关 30×18，绿色；按钮胶囊。
- 分隔：分节 16%/12%，行 13%/6.5%；不用大写小节标题；快捷键列表可以用 12 `--ink-3` 标签。
- 去掉「左侧 176px 白栏 + 蓝色页签 + 页签栏顶部 52px 死区」的模态布局。

### 5.7 Toast

- **已确认遵从原版**：底部 32px 居中；宽随内容，最大 80vw；10px 圆角；`rgba(25,25,25,0.92)` 底 + 白字；0.5px 白 12% 边；`--shadow-floating`；13px；图标 16px。
- 不模糊、不 20/60 阴影；进入 250ms ease-out；busy 转圈用 `--brand`。
- 颜色：success 用薄荷绿勾、warning 用 `--syntax-gold`、error 用 `--danger`；不要用 Tailwind 绿/琥珀。
- 可读性由 13px + 白字 + 0.92 不透明度保障；不做玻璃、不做顶部大卡片。

### 5.8 PDF / 导出 / 演示

- PDF：PDF 页面保持 `#FFFFFF`（纸的比喻只属于应用 chrome）；阅读区背景 `--paper`，页面阴影 `0 1px 4px rgba(0,0,0,.08)`；工具栏 32px、纸底、7% 发丝线；按钮 26px。
- 导出 HTML：排版、字体、代码配色与当前预览一致；**浅色导出保持白底（原版有意，便于分享）**，深色导出用暖黑 `#1E1D1B`；阅读宽 760；字体子集本地内嵌；不依赖 `cdn.miaoyan.app`。应用内预览仍是纸色。
- 演示：使用本地 Reveal（`public/` 已有资源）与 `white_var` / `night_var` 暖纸主题；不依赖 jsDelivr；字体/代码配色与预览一致。

### 5.9 空态

- 使用原版 `emptyStateBird.svg`（可复制到 `public/`），鸟 32–40px，下方 13px `--ink-3` 文案；不要只有 `Loading...`。
- 无标题的 TOC 空态、批注空态同样使用「小图形 + 13px 说明」，不堆卡片。

### 5.10 滚动条

- macOS：使用系统 overlay（不覆盖）。
- Windows/Linux：6px 宽，`--ink-3` 30% 圆角条，hover 50%；轨道透明。

---

## 6. 动效

| 场景 | 时长 | 曲线 |
|---|---|---|
| hover / 按下 / 图标变色 | 120ms | `--ease` |
| 面板开合 / 选中移动 / 标签切换 | 250ms | `--ease` |
| 预览内容切换 / 淡出 | 80ms | `--ease` |
| Toast 进入 | 250ms | `--ease`（不缩放弹跳） |

- 禁止 280ms 回弹、300ms 通用过渡、玻璃模糊位移。
- 尊重 `prefers-reduced-motion`：位移/缩放降为 0，只保留淡入淡出。

---

## 7. 对比度与可达性

| 组合 | 对比度 | 结论 |
|---|---|---|
| `--ink-1 #363433` on `--paper #FDFCF9` | 12.07:1 | 通过 |
| `--ink-2 #504E49` | 8.10:1 | 通过 |
| `--ink-3 #6B6A64` | 5.29:1 | 通过（12px 也可） |
| 暗色 `--ink-1 #F2F0EA` | 14.78:1 | 通过 |
| 暗色 `--ink-2 #B5B1A7` | 7.87:1 | 通过 |
| 暗色 `--ink-3 #8E8B83` | 4.95:1 | 通过 |
| 预览链接 `#1C5D33` | 7.69:1 | 通过 |
| 当前新版三级 `#999` on `#F5F5F5` | 2.61:1 | **不通过** |
| 当前新版暗三级 `#6B737D` on `#232832` | 3.08:1 | **不通过** |

要求：

- 正文 ≥ 4.5:1；元信息（12px）≥ 4.5:1；非文本图标 ≥ 3:1。
- 所有可交互控件必须有 `:focus-visible`：2px `--brand` 环 + 2px offset；输入框 focus 时边线 `--brand`。
- 图标按钮有 `aria-label`；状态（选中/展开/禁用）用 `aria-selected/aria-expanded/disabled`。
- 禁用态用 `--ink-3` 40%，不移除布局。

---

## 8. 实施路线

### 阶段 0 · Token 归队（不改布局，先见效）

- 重写 `src/styles/globals.css` 为目标 token；删除/别名化冷灰 token。
- 预览 `public/css/theme-light.css` / `theme-dark.css` / `typography.css` 同步纸墨与排版；字体设置接线（或删除挂空控件）。
- 编辑器 `Editor.tsx` 背景/文字/选择/语法色改为 token。
- 导出/演示改用本地资源与 token。

验收：浅/深色截图；对比度表全过；预览字体/字号设置真实生效；导出/演示离线可用。

### 阶段 1 · 52pt 书眉 + 标签条 + 图标

- 窗口：macOS 52pt Overlay；Windows 自绘 caption；Windows 下删除 80px 空 lane、macOS 保留红绿灯位；去掉独立 40px 工具栏。
- 控制回到 52pt 带；标签条 32px 与编辑器同纸；图标统一填充族。
- 搜索框改为纸面轻填充 + 0.5px 发丝 + 8px 圆角。

验收：窗口在 960/1280 宽下无溢出；macOS/Windows 各一张截图；标签切换/关闭/右键/脏点正常。

### 阶段 2 · 统一树归队（已选）

- 保留统一树，套用 4.4 的行规范：笔记行 44px、日期 12、沙选、发丝行线、单色线图标、14px 标签、14px/层缩进。
- 品牌字标回归 52pt 带；删除彩色文件类型与文字符号图标。
- 原版三栏作为后续可选阶段，本轮不做。

验收：与 `reference/current-windows.png` 对照；信息密度、选择色、行高、字标、图标一致性达标；**不**与三栏原版截图做列数对比。

### 阶段 3 · 浮层与辅助控件

- 设置窗口（或非模态浮层）；TOC 浮动卡；批注扁平列表；菜单统一；对话框/遮罩统一；Toast 纸面；PDF 工具栏。
- 删除死组件（`Sidebar`、`FolderPane`、`NoteListPane`、`CombinedSidebar`、`NotesList`）或收编。
- 所有硬编码文案走 i18n。

验收：逐控件交互回归（成功/失败/空态/暗色）；三种菜单视觉一致；设置改动在非遮挡状态下即时可见。

### 阶段 4 · 质量门禁

- 设计 lint：组件禁止裸 hex（token 文件除外）；禁止未定义 `var(--*)`；圆角只允许 8/10/pill；阴影只允许 `--shadow-floating`。
- 截图基线：1440×900、960×600、浅/深色；对比度检查；`prefers-reduced-motion`。
- 文档：本文件为唯一规范；任何新增组件先补规范再实现。

---

## 9. 非目标与边界

- 不追求「重做一套全新视觉」；目标是让新版回到原版语言，并优雅承载新功能。
- 不改变产品的核心行为（本地文件、Markdown、快捷键、标签持久化、批注语义、PDF 能力）。
- 不把今楷强加给界面控件；保留它作为正文签名。
- 不为了「像原版」而删除新版更好的能力（多标签、批注、搜索筛选、PDF、恢复横幅）。

---

## 10. 已确认的设计决策（2026-11-29）

| 决策 | 结论 |
|---|---|
| 骨架 | **只做视觉回归**：保留统一文件树与现有 IA；三栏为后续可选，不在本轮范围 |
| 设置 | **独立窗口**（非模态，可边调边看主窗口） |
| Toast | **遵从原版深色** `rgba(25,25,25,0.92)` + 白字、底部 32、10px 圆角 |
| 内容字体 | **界面系统字 + 编辑/预览今楷**（保留你的签名，并接线预览字体设置） |
| 范围 | **一次到位**：阶段 0–3（token、52pt 书眉、标签、设置窗口、TOC、批注、菜单、Toast、PDF、导出/演示），不含三栏 |
| 标题带 | 52pt，笔记标题 + 模式按钮；标签条在其下（32px，与编辑区同纸） |

实现顺序仍按阶段 0 → 3；每阶段完成即可截图对照，不必等全部做完才验收。

---

*本规范的所有数值来自原版 `tw93/MiaoYan` main `70f114f` 的 `Theme.swift`、`ShellPalette.swift`、`PrefsControls.swift`、`typography.css` 与 `tauri` 版源码现状。改动前请先读 [审计报告](./audit-original-vs-tauri.md) 的 P0 清单。*