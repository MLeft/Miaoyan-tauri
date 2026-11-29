export type ThemeTokenMap = Record<string, string>;

export interface ThemeDefinition {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  /** Tokens shared by light and dark (fonts, radii, motion, material). */
  shared: ThemeTokenMap;
  light: ThemeTokenMap;
  dark: ThemeTokenMap;
}

export interface ThemeTokenSpec {
  key: string;
  label: string;
  hint?: string;
}

export interface ThemeTokenGroup {
  id: string;
  title: string;
  description?: string;
  tokens: ThemeTokenSpec[];
}

export interface AppliedTheme {
  theme: ThemeDefinition;
  isDark: boolean;
}