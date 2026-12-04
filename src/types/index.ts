import type { ThemeDefinition } from '../theme/types';

export interface NoteMetadata {
  id: string;
  title: string;
  path: string;
  folder: string;
  created_at: string;
  modified_at: string;
  pinned: boolean;
  size: number;
  is_encrypted: boolean;
}

export interface NoteContent {
  id: string;
  content: string;
  disk_version: string;
  encoding?: string;
  read_only?: boolean;
}

export interface Project {
  name: string;
  path: string;
  children: Project[];
  is_root: boolean;
  modified_at?: string;
  /** Discovery-only chunk: never replace an existing subtree. */
  scanning?: boolean;
}

export interface AppConfig {
  storage_path: string;
  theme: string;
  theme_id: string;
  custom_themes: ThemeDefinition[];
  language: string;
  /** @deprecated Migration compatibility only; use content_font_family. */
  editor_font_family: string;
  editor_font_size: number;
  /** @deprecated Migration compatibility only; use content_font_family. */
  preview_font_family: string;
  preview_font_size: number;
  ui_font_family: string;
  content_font_family: string;
  code_font_family: string;
  show_sidebar: boolean;
  show_notes_list: boolean;
  folder_sort: 'name' | 'modified';
  split_mode: 'editor' | 'preview' | 'split';
  auto_save_interval: number;
  button_display: 'always' | 'hover' | 'hide';
  always_on_top: boolean;
  quick_launch_shortcut: string;
  preview_width: '600' | '800' | '1000' | '1200' | '1400' | 'full';
  line_ending: 'lf' | 'crlf';
  title_font_size: number;
  presentation_font_size: number;
  line_height: number;
  line_spacing: number;
  letter_spacing: number;
  image_upload_service: 'none' | 'picgo' | 'upic' | 'picsee' | 'piclist' | 's3';
  s3_endpoint: string;
  s3_bucket: string;
  s3_region: string;
  s3_public_base: string;
  extra_folders: string[];
  debug_log: boolean;
}

export type SortMode = 'modified' | 'created' | 'title' | 'custom';
export type SortDirection = 'asc' | 'desc';

export interface Annotation {
  id: string;
  quote: string;
  comment: string;
  heading: string;
  paragraphIndex: number;
  status: 'open' | 'resolved';
  createdAt: string;
}
