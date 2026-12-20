---
name: resource-finder
description: Query the personal Resource DB (via MCP search_resources or GET /search) only when a project needs capabilities outside coss.com/ui.
---

# `resource-finder` — On-Demand Catalog Discovery

Use this skill **only** when a project requires a specialized library, component, shader, visual effect, or tool that `coss.com/ui` does **not** already cover.

## 1. Check `coss.com/ui` First

Before querying the Resource DB, confirm the requirement is a genuine gap:
- **Covered by `coss.com/ui` (DO NOT query):** buttons, inputs, textareas, selects, comboboxes, checkboxes, radios, switches, sliders, dialogs, sheets, popovers, dropdown menus, tabs, accordions, tooltips, badges, alerts, toasts, cards, tables, pagination, sidebars, forms, command palettes, calendars/date pickers.
- **Genuine gaps (OK to query):** charts/data-viz, rich-text/code editors, canvas/WebGL/shaders, maps, drag-and-drop boards, audio/video players, PDF viewers, specialized animations, marketing/3D effects.

## 2. Query `search_resources`

Call the MCP tool `search_resources(query, category, tag)` (or `GET /search?q=...&category=...&tag=...&exclude_overlaps=1` against the Resource API):

- `query`: concise capability keywords (e.g. `"rich text editor"`, `"kanban drag drop"`, `"webgl shader"`).
- `category`: optional filter (e.g. `"editor"`, `"charts"`, `"animation"`, `"canvas"`, `"icons"`, `"utility"`).
- `tag`: optional tag filter (e.g. `"react"`, `"tailwind"`, `"accessible"`).

## 3. Filter Results Strictly

1. **Skip `overlaps_coss = 1`:** Never adopt a catalog entry that duplicates `@coss/*` primitives.
2. **Check status & license:** Prefer `status = "approved"` entries with permissive licenses (MIT/Apache-2.0/BSD). Treat `inbox` entries as unvetted — inspect the repo/package before installing.
3. **Install per-project only:** Use the entry's `install_cmd` inside the specific project that needs it. Never pre-install it into `frontend-kit` or other projects.
4. **Stay aligned with `@coss/style`:** Style any third-party widget using the project's existing `@coss/style` CSS variables (`var(--background)`, `var(--foreground)`, `var(--border)`, `var(--radius)`, etc.) so it blends seamlessly.
