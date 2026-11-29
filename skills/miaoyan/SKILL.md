---
name: miaoyan
description: Write, review, organize and present notes for MiaoYan Tauri. Use when a user mentions MiaoYan, its Markdown, wikilinks, attachments, PPT slides, or the miao CLI.
---

# MiaoYan

MiaoYan stores plain Markdown in a folder chosen by the user. Keep files portable and never invent app-specific syntax.

## Markdown

- Standard GFM plus footnotes, task lists and tables.
- Wikilinks: `[[Note title]]` or `[[Note title|label]]`; no heading or block embeds.
- Math: `$...$`, `$$...$$`; Mermaid, PlantUML and Markmap use fenced blocks with those language names.
- GitHub alerts: `> [!NOTE]`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`.
- PPT mode: separate slides with a line containing `---`; a leading HTML comment may hold Reveal config (`transition: slide`).
- Local images live in `i/` beside the note; other files (PDF, video, audio) live in `files/`. Prefer note-relative links: `![](i/pic.png)`, `[report](files/report.pdf)`, `![](files/demo.mp4)`.
- YouTube: put the full watch URL on its own line; preview and PPT embed it.

## CLI

```
miao list [folder]
miao search <query>
miao cat <title|path>
miao new <title> [text]
miao open <title|path>
```

The CLI reads the same `config.json` as the app (`MIAOYAN_CONFIG` can override the path).

## Rules

1. Preserve frontmatter, code fences, math, links and attachment paths when editing.
2. Do not rewrite a whole note for a small change.
3. Do not invent `[[Note#Heading]]` or embeds; they are not supported.
4. When adding media, use existing `i/` or `files/` folders and relative links.
## Studio MCP

When the app exposes its local MCP server (Settings → Agent integration), connect as a streamable HTTP server:

- Endpoint: `http://127.0.0.1:27123/mcp`
- Header: `Authorization: Bearer <token>` (the app copies a ready JSON config)
- Tools: `library_info`, `note_list`, `note_read`, `note_search`, `note_create`, `note_write`, `note_edit`, `note_append`, `note_move`, `note_rename`, `note_delete`, `theme_list`, `theme_get`, `theme_apply`, `theme_save`, `theme_delete`, `settings_get`, `settings_update`.

Rules: always `note_read` before writing and pass `disk_version` as `expected_version`; deletions go to the app trash; encrypted notes and PDFs are rejected; settings are limited to a whitelist.
