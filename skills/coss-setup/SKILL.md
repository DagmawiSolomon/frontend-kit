---
name: coss-setup
description: Initialize a frontend project with @coss/style, optional brand CSS variable overrides, and selective @coss/* component installs without bloat.
---

# `coss-setup` — Project Initialization & Selective Component Setup

Use this skill when bootstrapping a new frontend project or adding `coss.com/ui` components to an existing one.

## Step 1: Initialize `@coss/style`

Run the official shadcn CLI with the `@coss/style` preset (requires Tailwind CSS v4):

```bash
pnpm dlx shadcn@latest init @coss/style
```

Verify that `components.json` is created and `globals.css` contains `@coss/style`'s `@theme inline`, `:root`, and `.dark` tokens. Do **not** install extra UI libraries alongside it.

## Step 2: Optional Brand Theme Overrides

Only run this step if the project needs custom brand colors, typography, or border radius. If default `@coss/style` is desired, skip directly to Step 3.

Option A — Generate CSS overrides + shadcn `registry:theme` via CLI flags:

```bash
node scripts/generate-theme.mjs \
  --neutral zinc \
  --primary indigo \
  --radius 0.5rem \
  --sans "Inter, ui-sans-serif, system-ui, sans-serif" \
  --heading "Cal Sans, ui-sans-serif, system-ui, sans-serif" \
  --mono "JetBrains Mono, ui-monospace, monospace"
```

Option B — Edit `theme/brand.config.json` (leave fields `null` to keep `@coss/style` defaults) and run:

```bash
node scripts/generate-theme.mjs
```

Apply the generated theme in the target project by either:
1. Importing `theme/overrides.css` **after** your `globals.css` `@coss/style` declarations, **or**
2. Installing `public/r/theme.json` via `pnpm dlx shadcn@latest add <url-or-path-to-theme.json>`.

## Step 3: Install Only Needed `@coss/*` Components

Add components on demand as you build screens — never bulk-install every component upfront:

```bash
pnpm dlx shadcn@latest add @coss/button @coss/input @coss/dialog
```

## Rules

- Never fork or rewrite `@coss/*` component styles to change brand colors or radii; adjust CSS variables instead.
- Keep `dependencies` minimal: `@coss/style` already provides `@base-ui/react`, `class-variance-authority`, `lucide-react`, and `tw-animate-css`.
- If a feature genuinely falls outside `coss.com/ui` (e.g., rich text editor, map, 3D canvas, data visualization), switch to `skills/resource-finder/SKILL.md`.
