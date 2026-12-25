---
name: resource-finder
description: System-level Search → Filter → Crawl → Select workflow using the Resource DB MCP (search_resources + inspect_resource) only for genuine gaps outside coss.com/ui.
---

# `resource-finder` — System-Level Discovery (Search → Filter → Crawl → Select)

Use this skill **only** when a project requires a capability that `coss.com/ui` does **not** already cover.

## 1. Check `coss.com/ui` First

- **Covered by `coss.com/ui` (DO NOT query):** buttons, inputs, textareas, selects, comboboxes, checkboxes, radios, switches, sliders, dialogs, sheets, popovers, dropdown menus, tabs, accordions, tooltips, badges, alerts, toasts, cards, tables, pagination, sidebars, forms, command palettes, calendars/date pickers.
- **Genuine gaps (OK to query):** charts/data-viz, rich-text/code editors, audio/voice visualizers, canvas/WebGL/shaders, maps, drag-and-drop boards, video players, PDF viewers, specialized motion primitives, typography pairings, design inspiration.

## 2. Step 1 — Multi-Query Search (`search_resources`)

Never rely on a single keyword. Some bookmarks have minimal titles or empty summaries, so run **multiple concise queries** across relevant categories (`frontend-components`, `tools`, `ui-ux`, `research`, `skills`):

- Query by capability + synonyms (e.g. for a voice app: `audio`, `voice`, `orb`, `shader`, `motion`, `animation`, `fonts`, `typography`, `hero`).
- `search_resources` automatically excludes `overlaps_coss = 1` entries.

## 3. Step 2 — LLM Filter to a Small Shortlist (3–6 Max)

Rank the returned candidates strictly before crawling anything:
- Drop anything that duplicates `@coss/*` primitives, looks abandoned/broken, is paywalled/invite-only, or adds visual clutter/AI slop.
- Keep only the **3–6 strongest** candidates that fit the project's domain and aesthetic.

## 4. Step 3 — Crawl & Verify the Shortlist (`inspect_resource`)

**Never pick a library from its URL or 1-line summary alone.** Crawl each shortlisted URL using `inspect_resource(url)` (or your built-in web/fetch tool if richer rendering is needed) to verify:
- What it actually is and whether it's still live/maintained.
- License (prefer MIT / Apache-2.0 / BSD).
- Exact install command and rough dependency weight.
- Whether it composes cleanly with `@coss/style` CSS variables (`--background`, `--foreground`, `--border`, `--primary`, `--radius`).

## 5. Step 4 — Select Sparingly (Per-Project Only)

- Pick only the **1–2 strongest, verified additions** the project genuinely needs.
- Install strictly inside the current project — never bloat the kit or sibling projects.
- Style third-party additions using the project's `@coss/style` CSS variables so the whole UI feels like one cohesive system.
- Briefly document what you searched, crawled, chose, and rejected in your final summary.
