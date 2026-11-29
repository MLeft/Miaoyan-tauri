# MiaoYan 主题系统（实现说明）

> 目标：把「回归纸墨」从一套写死的样式，变成可内置预设、可完全 DIY 的主题引擎。  
> 入口：设置 → **主题工作室**（非模态浮动设置窗）。

## 1. 文件结构

| 文件 | 职责 |
|---|---|
| `src/theme/types.ts` | `ThemeDefinition` / 令牌类型 |
| `src/theme/presets.ts` | 内置主题、`normalizeTheme`、`resolveTheme`、`resolveIsDark` |
| `src/theme/apply.ts` | 注入 CSS 变量、派发主题事件、生成预览主题映射 |
| `src/theme/tokens.ts` | 主题工作室的令牌分组与标签 |
| `src/components/settings/ThemeSettings.tsx` | 主题工作室 UI（预设 / 编辑 / 保存 / JSON） |
| `src/App.tsx` | 应用主题、切换明暗、派发主题事件 |
| `src/components/preview/Preview.tsx` | 把主题与预览字体/字号送入 iframe |
| `public/preview-app.html` | 预览渲染页（已加版本路径，绕开旧 WebView 缓存） |
| `public/css/theme-*.css` / `typography.css` | 预览的纸墨 fallback 与排版 |
| `src/styles/globals.css` | 默认纸墨 fallback、主题化 surface 滤镜、主题工作室样式 |

## 2. 主题模型

```ts
interface ThemeDefinition {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  shared: Record<string, string>; // 字体、圆角、动效、材质滤镜
  light: Record<string, string>;  // 浅色 CSS 变量
  dark: Record<string, string>;   // 深色 CSS 变量
}
```

- 键就是 CSS 变量名（如 `--accent`、`--preview-bg`、`--surface-filter`）。
- `normalizeTheme` 以「回归纸墨」为底座补齐缺失键；自定义主题可以只存差异。
- `applyThemeToDocument(theme, isDark)` 注入一个 `<style id="miaoyan-theme-vars">`：
  - `:root { …shared + …light }`
  - `.dark { …shared + …dark }`
  - 同时派发 `miaoyan-theme-applied` 事件，预览 iframe 与主题工作室据此实时更新。
- 明暗模式仍由 `config.theme`（system/light/dark）决定；`resolveIsDark` 解析系统偏好。

## 3. 内置预设

| id | 名称 | 特点 |
|---|---|---|
| `paper-ink` | 回归纸墨 | 暖纸 `#FDFCF9/#1E1D1B`、沙色选择、MiaoYan 绿、系统 UI + 今楷正文、8/10 圆角、原版深色 Toast |
| `apple` | 苹果风 | 系统蓝 `#007AFF/#0A84FF`、白面板/`#F5F5F7` 背景、系统字栈、10/12 圆角、系统感阴影 |
| `liquid-glass` | 液态玻璃 | 渐变背景、半透明面板 + `blur(22px) saturate(1.45)`、12/16 圆角、柔光阴影、青蓝强调 |

三个预设都包含完整的浅/深两套令牌，可直接在运行中的应用里预览；编辑后保存为自定义主题。

## 4. 持久化

`AppConfig` 新增两个字段（Rust 侧为 `serde_json::Value`，前端拥有 schema）：

- `theme_id: string` — 当前主题 id（内置或自定义）
- `custom_themes: ThemeDefinition[]` — 用户保存的自定义主题

配置文件：`<config_dir>/miaoyan/config.json`。旧的配置文件缺少字段时使用默认 `paper-ink` / `[]`。  
主题工作室的「保存 / 另存为 / 删除当前」都通过现有 `updateConfig` 写入，主题切换会立即应用到主窗口与预览。

## 5. 编辑与 DIY

设置 → 主题工作室：

- **预设卡片**：点击即加载到草稿并实时预览（未保存）。
- **颜色分组**：表面、文字、品牌与选择、线条与填充、编辑器与语法、预览、浮层与状态；每个颜色令牌有浅/深两个输入，支持任意 CSS 颜色（`#hex`、`rgba()`、渐变）。
- **共享令牌**：材质滤镜（`none` / `blur(...)`）、UI/内容/代码字体、圆角、动效时长与曲线。
- **预览卡**：浅/深两块实时预览。
- **高级 JSON**：粘贴任意完整主题定义，「应用 JSON」进入草稿；「复制 JSON」导出。
- **保存**：生成/更新自定义主题并设为当前；**另存为**创建新 id；**重置**回到已保存版本；**删除当前**删除自定义主题并回到纸墨。
- **关闭设置窗**：未保存的草稿会自动回退到已保存主题（不会污染当前主题）。

布局尺寸（标题带高度、栏宽、行高、图标尺寸）**不随主题变化**，避免把窗口结构拧坏；这些属于设计规范，不属于主题令牌。正文/代码字体仍可在「字体」页做个人偏好覆盖。

## 6. 预览链路

- `Preview.tsx` 将当前主题的预览令牌（`--bg-color`、`--text-color`、`--link-color`、`--border-color`、`--quote-bar`、`--code-bg` 等）与 `preview_font_family` / `preview_font_size` 一起发送给 iframe。
- `preview-app.html` 的 `applyHostTheme` 注入 `:root`（浅）/`html.darkmode`（深）变量，并设置正文/标题字体。
- 预览字体设置现在是真实生效的（此前 `preview_font_family`/`preview_font_size` 是挂空控件）。
- 预览 CSS fallback 已同步纸墨：`#FDFCF9/#1E1D1B`、绿链接、1.64 行高、0.02em 字距、1.76/1.41/1.18 标题阶梯。
- 渲染入口从 `preview.html` 移到 `preview-app.html`，避免 WebView2 对旧 iframe HTML/CSS 的缓存；资源带 `?v=2`；测试选择器已同步。

## 7. 新增一个令牌 / 预设

1. 在 `presets.ts` 的 `PAPER_SHARED/LIGHT/DARK` 里给默认值。
2. 如果要出现在主题工作室，在 `tokens.ts` 的对应分组加 `{ key, label }`。
3. 组件通过 `var(--your-token)` 使用；不要写死颜色。
4. 预览专用令牌同时加入 `previewThemeMaps()` 的映射（如对应预览 CSS 变量）。
5. 新预设：用 `normalizeTheme({ id, name, shared/light/dark overrides })` 定义并加入 `BUILTIN_THEMES`。

## 8. 边界与后续

已实现：主题引擎、三套预设、自定义主题、主题工作室、主窗口/编辑器/预览实时应用、浮动非模态设置窗、品牌字标、统一树/标签/Toast/TOC/批注的纸墨化、52px 无边框单标题带（自绘拖拽、Win caption 按钮、mac 红绿灯位、八向缩放，欢迎/加载态同款书眉）。

仍属结构层、未在本轮替换：

1. **真实 OS 独立设置窗口**：当前是应用内的非模态浮动窗（与 demo 形态一致），如需真正的 Tauri 第二窗口，需要新增 window + 跨窗口配置事件同步。
2. 导出/演示的主题令牌尚未完全接入（演示仍走 CDN Reveal；导出 HTML 仍是硬编码配色）。