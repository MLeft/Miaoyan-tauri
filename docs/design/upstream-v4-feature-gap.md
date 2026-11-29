# 上游 MiaoYan V4.x 功能增量与借鉴清单

> 对照日期：2026-11-29  
> 上游：`tw93/MiaoYan` main `70f114f`（2026-11-27），最新发版 V4.12.0（2026-11-25）  
> 本地：`Miaoyan-tauri` v1.0.45，初始 fork 2026-05-20  
> 范围：只看**桌面端可迁移的产品能力**；iOS/iPad、App Store、Sparkle、iCloud 容器等平台绑定项不列入主清单。
>
> **实现状态（2026-11-29）**：三批能力已落地到 Tauri 版本，包含编码兼容/只读、GitHub Alerts、Clean Typography、富文本粘贴、批量导入、预览查找、表格编辑、离线主题 HTML + 系统打印 PDF、未使用附件清理、版本 diff、应用内笔记回收站 + Undo、视频/文件/YouTube、S3/R2 上传、离线 PPT（本地 Reveal、Mermaid、YouTube）以及 `miao` CLI / Agent Skill。仍有边界：PDF 走系统打印对话框；回收站只覆盖笔记（文件夹仍走系统回收站）；S3/R2 密钥只从环境变量读取；首次启动 Guide 未加入。

---

## 0. 结论

1. **视觉不需要再追上游**：V4.6 的暖纸统一、V4.7 的书眉布局、V4.11 的侧栏字标与日期、V4.12 的阅读排版，本轮「回归纸墨」已经吸收。继续抄设计只会重复劳动。
2. **真正的增量在内容能力、写作效率、数据安全和导出/演示**，而不在配色。
3. **值得借鉴，但只借 9 项左右**；不建议为了「功能对齐」把 iOS、Mac AppKit 和 iCloud 逻辑搬进来。
4. 最优先的一批是：**编码兼容、GitHub Alerts、Clean Typography、富文本粘贴转 Markdown、批量导入、预览内查找、表格编辑**。第二批再处理 **应用内回收站、附件清理、版本 diff、离线 HTML / PDF 导出**。

---

## 1. 上游这半年新增了什么

### 1.1 内容语法与渲染

| 能力 | 版本 | 说明 |
|---|---|---|
| GitHub Alerts | V4.1 | `> [!NOTE]` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION` 渲染为五类提示卡，浅深色都有主题 |
| 表格增强 | V4.3 / V4.12 | 宽表横向滚动、列宽随内容、单元格不拆词；表格菜单增删行列；Tab/Return 在单元格间移动；pipe 更安静 |
| 化学公式 | V4.12 | KaTeX `mhchem`：`\ce{...}` / `\pu{...}`；`\( \)`、`\[ \]` 也按数学解析 |
| YouTube 内嵌 | V4.12 | 预览与导出的 HTML 中直接播放 |
| 视频 / 任意文件附件 | V4.12 | 视频在预览和 PPT 内播放；其他文件显示为可用系统应用打开的链接；统一放 `files/`，图片放 `i/` |
| 长列表换行 | V4.12 | 长列表项按文字自身宽度折行，而不是折在破折号下面 |
| GitHub 风味锚点 | V4.12 | `#heading` 链接能到达对应标题；饼图使用八种柔和颜色 |

### 1.2 写作与编辑效率

| 能力 | 版本 | 说明 |
|---|---|---|
| Clean Typography | V4.1 | 一条命令规范化中英文混排的空格与标点；有独立测试 |
| 富文本粘贴 | V4.1 | 从网页或 AI 工具复制的内容转成干净 Markdown，而不是带一堆 HTML |
| 批量导入 | V4.1 | 一次导入多个 Markdown 文件或整个文件夹，旧笔记可整体迁移 |
| 预览内查找 | V4.5 | 在渲染后的预览里查找纯文本，`.`、`(` 等符号不破坏匹配 |
| 表格编辑 | V4.12 | 表格菜单加/删行列，Tab/Return 在单元格间移动 |
| 编辑细节 | V4.10–4.12 | 复制标题不带 `#`；在编辑器外 Cmd-Z 撤销当前笔记；标题误粘贴整篇只取首行；列表 Return/Tab 行为；代码块下长文输入性能 |

### 1.3 数据安全与文件库

| 能力 | 版本 | 说明 |
|---|---|---|
| 应用内回收站 | V4.8 | 删除进笔记库自己的 Trash，而不是直接消失；删除提示带 Undo；iPhone/iPad/Mac 共用一个 Trash |
| 未使用附件清理 | V4.6–4.12 | 清理前会保护子文件夹、Trash、iCloud-only、刚写入的文件；不会误删仍被引用的资源 |
| 编码兼容 | V4.6 | GBK、Big5、UTF-16 笔记可正常打开；读不出的笔记只读，绝不拿空内容覆盖 |
| 文件夹 Move To | V4.6 | 移动文件夹时带上子文件夹、笔记、排序和版本历史 |
| 外部变更跟随 | V4.6 / V4.7 | Finder/git/同步工具里的删除、改名、外部编辑能及时反映；版本历史跟随移动和 Trash |
| 打开自 Finder 的笔记 | V4.10 | 在侧栏 `Opened` 区列出，不污染笔记库；Move To 按侧栏层级列出文件夹 |

### 1.4 导出与演示

| 能力 | 版本 | 说明 |
|---|---|---|
| PDF / PNG 导出 | V4.7–V4.12 | 从深色模式导出也落在浅色纸面；字体、图片、表格、公式、Mermaid 与预览一致；等待图表画完再打印 |
| HTML 导出 | V4.6 / V4.10 / V4.12 | 图片、样式、emoji 兼容；不重复标题；YouTube 可播放；图表与思维导图资源本地化（YouTube 本身仍需网络） |
| Magic PPT | V4.12 | Reveal 演示支持 Mermaid、YouTube、视频、思维导图、公式；导出 PDF 等待图表；退出演示恢复被隐藏的列 |

### 1.5 体验与系统

| 能力 | 版本 | 说明 |
|---|---|---|
| 暖纸设计系统 | V4.6 | 统一暖纸、暖墨、沙色选择、更安静的 Markdown 符号、代码金色；本轮已对齐 |
| 版本历史增强 | V4.12 | 每个版本显示改动行数，并高亮改动位置 |
| 预览性能与稳定 | V4.7 / V4.12 | 图片占位不发跳、切换笔记不闪白、增量刷新、保留预览行号 |
| 后台搜索 | V4.5 | 大型笔记库输入不卡；`.`、`md` 不再匹配全部 |
| 首次使用指南 | V4.11 | 首次启动加入含表格、待办、Mermaid、公式的 MiaoYan Guide |
| 日期格式 | V4.11 / V4.12 | 按系统区域与 12/24 小时制显示今天、昨天、今年、往年 |
| 字体与设置 | V4.3 / V4.5 | 字体分组、代码字体跟随正文、Tsanger 默认/下载/自动接管；设置按 General/Editor/Fonts 分组 |

### 1.6 生态

| 能力 | 时间 | 说明 |
|---|---|---|
| S3 / R2 直传 | main 2026-11-26 | 粘贴图片直接上传到自己的 S3/R2，不必安装 PicGo；凭证先保存、拒绝远程 http、失败说明原因 |
| 官方 Agent Skill | 2026-07 | `skills/miaoyan`：教 Agent 写 MiaoYan 语法、附件路径、PPT 和 CLI 约定 |
| `miao` CLI | 2026-03（早于 fork） | `miao open/new/search/list/cat/update`，可被脚本和 Agent 调用 |

---

## 2. 本地 v1.0.45 现状对照

### 2.1 已经具备，不需要重复造

- 统一文件树、搜索范围/类型过滤、额外文件夹、拖拽移动、深链接、文件关联
- 多标签、分栏/编辑/预览、浮动 TOC、批注、加密笔记、PDF 阅读器
- 主题引擎 + 纸墨/苹果/液态玻璃 + 自定义主题
- Mermaid、KaTeX、PlantUML、Markmap 渲染
- 基础 PPT（Reveal）、基础版本历史、backlinks、wikilink
- 图片粘贴（`i/`）与 PicGo/PicList 上传
- 后端扫描、搜索、外部变更监听、保存失败恢复

### 2.2 与上游的实质缺口

| 能力 | 上游 | 本地 | 判断 |
|---|---|---|---|
| GitHub Alerts | V4.1 | 未实现 | **值得借** |
| Clean Typography | V4.1 | 未实现 | **值得借**，中文写作价值高 |
| 富文本粘贴 → Markdown | V4.1 | 只有图片粘贴 | **值得借** |
| 批量导入 .md / 文件夹 | V4.1 | 只有额外文件夹/单文件 | **值得借** |
| 预览内查找 | V4.5 | 无 | **值得借** |
| 表格编辑菜单/对齐/Tab | V4.12 | 预览能渲染表格，编辑无菜单 | **值得借** |
| GBK / Big5 / UTF-16 | V4.6 | `String::from_utf8`，非 UTF-8 读失败 | **优先借**，Windows 中文用户刚需 |
| 应用内 Trash / Undo | V4.8 | 系统回收站（`trash::delete`），无库内 Trash 行 | 评估后借，改动面大 |
| 未使用附件清理 | V4.6–4.12 | 只有移动时的引用扫描 | **值得借** |
| 版本 diff / 改动行高亮 | V4.12 | 只有时间、大小、原文预览 | **值得借** |
| 化学公式 mhchem | V4.12 | KaTeX 无 mhchem 扩展 | 低成本借 |
| YouTube / 视频 / 任意文件 | V4.12 | 仅图片 `i/` | 分阶段借 |
| 离线 + 纸墨主题 HTML 导出 | V4.6–4.12 | 导出 HTML 依赖 CDN 且写死旧主题 | **优先修** |
| PDF / PNG 导出 | V4.7–4.12 | 无导出，只有 PDF 阅读器 | **值得借** |
| Magic PPT 离线/图表/视频 | V4.12 | Reveal 走 CDN，无 Mermaid/YouTube | 分阶段借 |
| S3 / R2 直传 | main | 只有 PicGo/PicList；uPic/Picsee 未实现 | **值得借** |
| `miao` CLI | 已有 | 无 | 可选 |
| Agent Skill | 2026-07 | 无 | 可选，适合你的 Agent 工作流 |

### 2.3 顺带发现的本地问题

- `ExportMenu.tsx` 的 HTML 导出使用 `https://cdn.miaoyan.app/...` 作为 `<base>`，离线无法渲染；主题也是旧的白底/蓝链接，未接当前主题 token。
- `PresentationMode.tsx` 全部使用 `cdn.jsdelivr.net` 的 Reveal/KaTeX，离线不可用，也没有 Mermaid/YouTube。
- `VersionHistory.tsx` 仍是英文标题与 Tailwind 调色板，未纳入本轮纸墨 token 与 i18n。
- 这两个「历史模块」可以直接在借鉴时一起重做，避免二次返工。

---

## 3. 建议借鉴的优先级

### P0：低成本、日更高频（建议先做）

1. **编码兼容 + 只读保护**
   - Rust 读取先试 UTF-8，再用 `encoding_rs` + `chardetng` 识别 GBK/Big5/UTF-16；识别失败只读打开，禁止覆盖。
   - 对 Windows 中文用户价值最高；可用上游 `ClipboardManagerUTF16Tests` 类似用例补回归。
   - 工作量：中（S/M）。

2. **GitHub Alerts**
   - 在 markdown 转 HTML 后处理 blockquote，或在预览 JS 里识别 `[!NOTE]` 等；五类卡片全部用主题 token。
   - 工作量：小（S）。

3. **Clean Typography**
   - 移植上游 `TypographyCleaner` 的规则与测试；只处理正文，跳过代码、公式、URL。
   - 作为「排版清理」命令，可撤销；对中文混排是差异化能力。
   - 工作量：中（M）。

4. **富文本粘贴 → Markdown**
   - 监听 paste 的 `text/html`，用 Turndown 转 Markdown；图片仍走现有 `image-paste`。
   - 工作量：中（M）。

5. **批量导入**
   - Tauri 打开多文件/文件夹；复制进库时做重名编号、原子写入、失败回滚，复用现有 persistence 事务。
   - 工作量：中（M）。

6. **预览内查找**
   - iframe 内做 DOM 文本查找、高亮、上一处/下一处；不要破坏批注标记。
   - 工作量：中（S/M）。

7. **表格编辑**
   - 基于 MarkdownTable 解析列宽，CodeMirror 增加表格命令（加/删行列）、Tab/Return 单元格导航、保存时对齐 pipe。
   - 工作量：中（M）。

### P1：交付完整性与数据安全

8. **离线 + 主题化 HTML 导出 / PDF 导出**
   - 把 CDN 资源换成本地打包资源；注入当前主题 token；去掉重复 H1；图表画完再打印；PDF 从深色模式导出浅色纸面。
   - 工作量：中到大（M/L）。

9. **应用内 Trash + 删除 Undo**
   - 在库内建 `.trash`（扫描排除），保留原路径/标题/时间等恢复元数据；或继续用系统回收站但补 Undo（跨平台更难）。
   - 工作量：大（L），需要明确产品决策。

10. **未使用附件清理**
    - 先做只读扫描 + 预览清单，再删除；保护子文件夹、Trash、刚写入、未打开笔记。
    - 工作量：中（M）。

11. **版本历史 diff**
    - Rust 侧算行级 diff 与统计，UI 显示 +N/−N 与高亮；保留现有恢复流程。
    - 工作量：中（M）。

### P2：媒体与生态

12. **视频 / 任意文件 / YouTube**
    - 统一 `i/` 图片、`files/` 其他文件的约定；预览 `<video>`、文件链接、YouTube iframe；移动笔记时一起搬。
    - 工作量：中（M）。

13. **S3 / R2 直传**
    - Rust SigV4，凭证进系统密钥链/加密存储；保留 PicGo/PicList 兼容。
    - 工作量：中（M）。

14. **PPT 离线化与导出**
    - 本地 Reveal 资源、Mermaid/YouTube/视频、PDF 导出等待图表、退出恢复列。
    - 工作量：大（L）。

15. **CLI + Agent Skill**
    - 做一个跨平台 `miao` CLI（open/new/search/list/cat），并为本仓库写一个 MiaoYan Skill，教 Agent 使用我们的语法、附件、PPT 和快捷键。
    - 工作量：中（M/S）。

### 小修批次（可与 P0 一起做）

- 日期按系统 locale/12-24 小时制。
- 复制标题不带 `#`。
- 编辑器外 Cmd-Z 撤销当前笔记。
- 标题粘贴整篇只取首行。
- 列表项长文本按文字折行。
- 首次启动 Guide（表格/待办/Mermaid/公式）。

---

## 4. 不建议照搬

- **iPhone/iPad 专属**：App Store、Widgets、Shortcuts、Siri、分享为图片、移动端插入条。
- **Mac 专属**：AppKit 三栏、Finder/Photos/Mail 拖拽、Sparkle 更新、App Store 沙箱、iCloud 容器。
- **iCloud 绑定**：上游的「pins 跟 iCloud 走」「iPhone/Mac 共用一个 Trash」依赖 iCloud；我们应保持「用户选择的任意文件夹 + 本地/网盘同步」。
- **字体下载**：Tsanger 的下载/安装涉及授权与网络，当前系统的 Tsanger 栈已够用。
- **为对齐而砍掉本地优势**：多标签、批注、主题工作室、加密、PDF 阅读器、统一树，都是上游没有或形态不同的能力，应保留。

---

## 5. 建议落地顺序

### 第一批（内容与写作）

编码兼容 → GitHub Alerts → Clean Typography → 富文本粘贴 → 批量导入 → 预览内查找 → 表格编辑

验收：
- GBK/Big5/UTF-16 文件可打开且默认只读；保存不会清空。
- 五种 Alerts 在浅/深色与导出中一致。
- 中文混排命令可撤销，代码/公式不被改写。
- 从网页/AI 粘贴后得到干净 Markdown。
- 导入 100 个文件不覆盖同名，失败可回滚。
- 预览查找能命中、跳转、高亮。
- 表格菜单/键盘操作后 Markdown 仍合法，pipe 对齐。

### 第二批（信任与交付）

离线 HTML 导出 + PDF 导出 → 未使用附件清理 → 版本 diff → 应用内 Trash/Undo

### 第三批（媒体与生态）

视频/文件/YouTube → S3/R2 → PPT 离线/导出 → CLI/Agent Skill

---

## 6. 证据

- 上游仓库：<https://github.com/tw93/MiaoYan>
- 最新发版：[V4.12.0](https://github.com/tw93/MiaoYan/releases/tag/V4.12.0)
- 关键版本：
  - [V4.1.0](https://github.com/tw93/MiaoYan/releases/tag/V4.1.0)（Alerts / Clean Typography / 富文本粘贴 / 批量导入）
  - [V4.5.0](https://github.com/tw93/MiaoYan/releases/tag/V4.5.0)（后台搜索 / 预览查找 / 字体设置）
  - [V4.6.0](https://github.com/tw93/MiaoYan/releases/tag/V4.6.0)（暖纸、编码、文件夹 Move To、附件清理、版本跟随）
  - [V4.8.0](https://github.com/tw93/MiaoYan/releases/tag/V4.8.0)（应用内 Trash、离线公式、Toast）
  - [V4.10.0](https://github.com/tw93/MiaoYan/releases/tag/V4.10.0)（`[[Note|label]]`、Finder Opened、复制路径）
  - [V4.12.0](https://github.com/tw93/MiaoYan/releases/tag/V4.12.0)（表格/版本 diff/YouTube/化学公式/视频文件）
- 上游实现参考：
  - [TypographyCleaner.swift](https://github.com/tw93/MiaoYan/blob/main/Helpers/TypographyCleaner.swift)
  - [TableColumnAligner.swift](https://github.com/tw93/MiaoYan/blob/main/Helpers/TableColumnAligner.swift)
  - [ClipboardManager.swift](https://github.com/tw93/MiaoYan/blob/main/Helpers/ClipboardManager.swift)
  - [VersionChanges.swift](https://github.com/tw93/MiaoYan/blob/main/Packages/MiaoYanCore/Sources/MiaoYanCore/VersionChanges.swift)
  - [MarkdownTable.swift](https://github.com/tw93/MiaoYan/blob/main/Packages/MiaoYanCore/Sources/MiaoYanCore/MarkdownTable.swift)
  - [PPT 指南](https://github.com/tw93/MiaoYan/blob/main/Resources/Initial/MiaoYan%20PPT.md)
  - [官方 Agent Skill](https://github.com/tw93/MiaoYan/blob/main/skills/miaoyan/SKILL.md)
  - [miao CLI](https://github.com/tw93/MiaoYan/blob/main/scripts/miaoyan)
- S3/R2 直传（main，未发版）：commit `123df4e3`，`feat(upload): upload pasted images to an S3 or R2 bucket without an uploader app`

> 备注：本清单只评估「桌面端可迁移能力」；上游的 SwiftUI/AppKit 代码不是移植目标，借鉴的是产品行为、语法约定和测试用例。