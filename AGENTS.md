# Frontend System — Agent Rules (`AGENTS.md`)

These rules apply to all AI coding agents (Antigravity, Claude Code, Cursor, Codex) working on frontend projects using this kit.

## 1. Default UI & Style Contract: `coss.com/ui` First

- **Base system:** Every new project starts with `@coss/style` (`pnpm dlx shadcn@latest init @coss/style`) and installs **only** the `@coss/*` components it actually uses.
- **Do NOT rebuild, fork, or restyle base components from scratch.** If `coss.com/ui` already provides the primitive (buttons, inputs, dialogs, sheets, menus, popovers, selects, comboboxes, tabs, tables, toasts, badges, cards, accordions, tooltips, forms, sidebar, etc.), use `@coss/*`.
- **Zero bloat:** Never pre-install extra UI kits, animation frameworks, or icon packs by default. `@coss/style` already ships `@base-ui/react`, `class-variance-authority`, `lucide-react`, and `tw-animate-css`.

## 2. Brand Customization Layer (CSS Variables Only)

- Customize brand identity **strictly through CSS variables** on top of `@coss/style` — never by rewriting component classes or forking `@coss/*` internals.
- Supported override surface:
  - `@theme inline`: `--font-sans`, `--font-heading`, `--font-mono`
  - `:root` / `.dark`: `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--border`, `--input`, `--ring`, `--radius`, `--info`, `--success`, `--warning`, `--destructive` (and their `*-foreground` pairs, plus `--sidebar*`).
- Generate overrides using `scripts/generate-theme.mjs` (from `theme/brand.config.json` or CLI flags) to emit `theme/overrides.css` and `public/r/theme.json`.
- When no brand override is requested, keep `@coss/style`'s exact defaults untouched.

## 3. Decoupled Resource Catalog (Search → Filter → Crawl → Select)

- External libraries, shaders, audio visualizers, charts, editors, maps, or specialized blocks live in the external Resource DB (exposed via `GET /search` and the `frontend-kit-resources` MCP tools: `search_resources` and `inspect_resource`).
- **Only query `search_resources` when a project needs something `coss.com/ui` does not cover.**
- Follow `skills/resource-finder/SKILL.md` strictly:
  1. Run multiple targeted `search_resources` queries across categories (some bookmarks have minimal summaries).
  2. Filter down to a shortlist of **3–6 candidates** (immediately discard anything marked `overlaps_coss = 1` or duplicating `@coss/*`).
  3. **Crawl/verify** each shortlisted URL with `inspect_resource(url)` (or a web tool) before installing — never guess from a URL or 1-line summary.
  4. Select only **1–2 lightweight, maintained additions** and install them strictly in the current project.

## 4. Design Engineering Craft

- Follow `skills/design-craft/SKILL.md` on every UI task: clear typography hierarchy, `tabular-nums` on numeric data, visible keyboard focus rings (`outline-ring/50`), `prefers-reduced-motion` compliance, high contrast, and restraint (no AI slop).

## 5. Available Skills

- `skills/coss-setup/SKILL.md` — Initialize a project with `@coss/style`, optional brand theme overrides, and selective `@coss/*` components.
- `skills/design-craft/SKILL.md` — Production design-engineering checklist and anti-slop rules.
- `skills/resource-finder/SKILL.md` — When and how to query `search_resources` for genuine gaps outside `coss.com/ui`.
