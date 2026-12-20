---
name: design-craft
description: High-craft design-engineering standards for typography, spacing, interaction states, accessibility, motion, and restraint on top of @coss/style.
---

# `design-craft` — Design-Engineering Rules

Apply these standards to every interface built with `@coss/style`.

## 1. Typography & Hierarchy

- Establish clear scale and contrast between display/page headings (`font-heading`), section headers, body copy (`font-sans`), and metadata/captions (`text-muted-foreground`).
- Use `tabular-nums` (`font-variant-numeric: tabular-nums`) on all numbers that align, change, or compare: prices, metrics, timestamps, counters, table columns, and badges.
- Use `text-balance` on multi-line headings and `text-pretty` on body paragraphs to prevent awkward orphans.
- Limit body copy line length to `60ch–72ch` for comfortable reading.
- Use `font-mono` for code, IDs, API keys, terminal output, and keyboard shortcuts.

## 2. Layout, Rhythm & Surface Discipline

- Let `@coss/style`'s semantic tokens (`bg-background`, `bg-card`, `bg-muted`, `border-border`) define depth. Avoid stacking heavy drop shadows on every element.
- Maintain consistent spacing cadence (4px/8px grid) and generous breathing room around primary actions and content groups.
- Design for real content edge cases: empty states, loading skeletons, long unbroken strings (`min-w-0`, `truncate`), and narrow viewports.

## 3. Interaction & Accessibility States

- **Focus states:** Never remove focus outlines (`outline-none` without replacement). Preserve `@coss/style`'s `:focus-visible` ring (`ring` / `outline-ring/50`) so keyboard navigation is unmistakable.
- **Interactive affordances:** Every clickable element needs clear hover, active, focus-visible, and disabled states. Use native `<button>` for actions and `<a>` for navigation.
- **Semantic feedback:** Use `@coss/style`'s semantic status tokens (`--info`, `--success`, `--warning`, `--destructive` and their `*-foreground` pairs) consistently for alerts, validation, and badges.
- **Contrast:** Verify text and icon contrast in both light (`:root`) and dark (`.dark`) modes whenever custom brand tokens are applied.

## 4. Motion & Reduced Motion

- Motion must communicate state change or spatial continuity — never decorate for its own sake.
- Keep UI micro-interactions crisp (`120ms–220ms`, ease-out for entrances, ease-in for exits).
- Always respect `prefers-reduced-motion: reduce`: disable or replace non-essential transforms/parallax with instant or opacity-only transitions (`motion-reduce:transition-none`, `motion-reduce:animate-none`).

## 5. Restraint (Zero AI Slop)

- **No generic AI tropes:** Avoid purple-to-cyan neon gradients, glowing glassmorphism cards over dark blobs, gratuitous floating sparkles, or fake 3-card feature grids with generic icons unless genuinely requested.
- **No decorative clutter:** Remove redundant borders, nested cards-inside-cards, and unrequested marketing fluff.
- **Precision over volume:** Prefer fewer, sharper visual elements with deliberate alignment over busy layouts.
