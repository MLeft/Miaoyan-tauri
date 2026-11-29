import type { ThemeTokenGroup } from './types';

/** Color tokens are edited twice (light/dark); shared tokens once. */
export const COLOR_TOKEN_GROUPS: ThemeTokenGroup[] = [
  {
    id: 'surface',
    title: '表面与背景',
    description: '纸面、面板、侧栏与悬停填充',
    tokens: [
      { key: '--app-backdrop', label: '应用背景', hint: '可以是颜色或渐变' },
      { key: '--bg-primary', label: '主表面' },
      { key: '--bg-secondary', label: '次表面 / 浮层' },
      { key: '--bg-sidebar', label: '侧栏' },
      { key: '--bg-tertiary', label: '悬停 / 浅填充' }
    ]
  },
  {
    id: 'text',
    title: '文字',
    tokens: [
      { key: '--text-primary', label: '主文字' },
      { key: '--text-secondary', label: '次文字' },
      { key: '--text-tertiary', label: '元信息' },
      { key: '--text-inverse', label: '反白文字' }
    ]
  },
  {
    id: 'brand',
    title: '品牌与选择',
    tokens: [
      { key: '--accent', label: '品牌色' },
      { key: '--accent-hover', label: '品牌色悬停' },
      { key: '--accent-light', label: '品牌淡染' },
      { key: '--selection-bg', label: '侧栏选择' },
      { key: '--list-selection-bg', label: '列表选择' },
      { key: '--selection-text', label: '选中文字' },
      { key: '--link', label: '旧链接色' }
    ]
  },
  {
    id: 'line',
    title: '线条与填充',
    tokens: [
      { key: '--border', label: '边框' },
      { key: '--border-light', label: '浅边框' },
      { key: '--hairline', label: '列线' },
      { key: '--row-hairline', label: '行线' },
      { key: '--field-fill', label: '输入底' },
      { key: '--control-fill', label: '控件底' },
      { key: '--control-hover', label: '控件悬停' }
    ]
  },
  {
    id: 'editor',
    title: '编辑器与语法',
    tokens: [
      { key: '--editor-bg', label: '编辑背景' },
      { key: '--editor-text', label: '正文' },
      { key: '--editor-markup', label: '标记' },
      { key: '--editor-code-bg', label: '行内代码底' },
      { key: '--code-bg', label: '代码块底' },
      { key: '--active-line', label: '当前行' },
      { key: '--syntax-title', label: '标题' },
      { key: '--syntax-link', label: '链接' },
      { key: '--syntax-html', label: 'HTML 标签' },
      { key: '--syntax-gold', label: '粗体 / 代码金' },
      { key: '--syntax-list', label: '列表符号' }
    ]
  },
  {
    id: 'preview',
    title: '预览',
    tokens: [
      { key: '--preview-bg', label: '预览背景' },
      { key: '--preview-text', label: '正文' },
      { key: '--preview-secondary', label: '次要文字' },
      { key: '--preview-link', label: '链接' },
      { key: '--preview-border', label: '内容边框' },
      { key: '--preview-quote', label: '引用条' },
      { key: '--preview-code-bg', label: '代码底' }
    ]
  },
  {
    id: 'floating',
    title: '浮层与状态',
    tokens: [
      { key: '--toast-bg', label: 'Toast 底' },
      { key: '--toast-text', label: 'Toast 文字' },
      { key: '--toast-border', label: 'Toast 边框' },
      { key: '--scrim', label: '遮罩' },
      { key: '--shadow-md', label: '浮层阴影' },
      { key: '--shadow-lg', label: '窗口阴影' },
      { key: '--pin-color', label: 'Pin' }
    ]
  }
];

export const SHARED_TOKEN_GROUPS: ThemeTokenGroup[] = [
  {
    id: 'material',
    title: '材质',
    description: 'surface-filter 设为 blur(...) 即可得到毛玻璃；默认 none 是实心纸面。',
    tokens: [
      { key: '--surface-filter', label: '面板滤镜', hint: 'none 或 blur(22px) saturate(1.4)' }
    ]
  },
  {
    id: 'typography',
    title: '字体',
    tokens: [
      { key: '--font-sans', label: '界面字体', hint: 'CSS font-family 栈' },
      { key: '--font-content', label: '内容字体', hint: '正文/品牌字标' },
      { key: '--font-code', label: '代码字体' }
    ]
  },
  {
    id: 'shape',
    title: '形状',
    tokens: [
      { key: '--radius-selection', label: '选择圆角' },
      { key: '--radius-field', label: '输入圆角' },
      { key: '--radius-float', label: '浮层圆角' },
      { key: '--radius-pill', label: '胶囊圆角' }
    ]
  },
  {
    id: 'motion',
    title: '动效',
    tokens: [
      { key: '--motion-feedback', label: '反馈时长' },
      { key: '--motion-change', label: '变化时长' },
      { key: '--motion-preview', label: '预览淡出' },
      { key: '--ease', label: '曲线' }
    ]
  }
];

export const ALL_TOKEN_GROUPS = [...COLOR_TOKEN_GROUPS, ...SHARED_TOKEN_GROUPS];