# Agent Guide (`AGENT_GUIDE.md`)

Quick-start playbook for AI coding agents (**Antigravity**, **Claude Code**, **Cursor**, **Codex**) and developers using `frontend-kit`.

---

## 1. One-Command Bootstrap

### First-time kit setup (run once in `D:\frontend-kit`)

```bash
pnpm setup
```

Installs `services/resource-api` dependencies, typechecks the Worker + MCP server, and ensures default theme files are up to date.

### Bootstrap a new or existing frontend project

Run from `D:\frontend-kit` pointing at your app directory:

```bash
pnpm start -- ../my-app \
  --api-url https://<your-worker>.workers.dev \
  --components button,input,dialog
```

Add optional brand theme flags only when the project needs custom styling:

```bash
pnpm start -- ../my-app \
  --neutral zinc \
  --primary indigo \
  --radius 0.5rem \
  --api-url https://<your-worker>.workers.dev
```

What `pnpm start` does automatically:
1. Copies `AGENTS.md` to `<project>/AGENTS.md`.
2. Copies all 3 skills (`coss-setup`, `design-craft`, `resource-finder`) to `<project>/skills/` and `<project>/.agents/skills/`.
3. Runs `pnpm dlx shadcn@latest init @coss/style` (plus `--components` if specified; pass `--skip-shadcn` to skip).
4. Runs `scripts/generate-theme.mjs` if brand flags are provided, emitting `<project>/theme/overrides.css` and `<project>/public/r/theme.json`.
5. Writes/merges the `frontend-kit-resources` MCP server into `<project>/.mcp.json` and `<project>/.cursor/mcp.json`.

---

## 2. How Each Agent Discovers Rules, Skills & MCP

| Agent | Rules File | Skills Directory | MCP Config |
| --- | --- | --- | --- |
| **Antigravity** | `AGENTS.md` (workspace root) | `.agents/skills/*/SKILL.md` | Add `frontend-kit-resources` to global MCP settings (or copy from `.mcp.json`) |
| **Claude Code** | `AGENTS.md` | `skills/*/SKILL.md` / `.agents/skills/` | `.mcp.json` (auto-created by `pnpm start`) |
| **Cursor** | `AGENTS.md` | `.agents/skills/*/SKILL.md` | `.cursor/mcp.json` (auto-created by `pnpm start`) |
| **Codex** | `AGENTS.md` | `.agents/skills/*/SKILL.md` | `.mcp.json` (auto-created by `pnpm start`) |

---

## 3. Agent Decision Flow (Every UI Task)

1. **Read `AGENTS.md`** before touching UI code.
2. **Default to `coss.com/ui`**: Install only needed primitives (`pnpm dlx shadcn@latest add @coss/<name>`). Never rebuild or fork base components.
3. **Brand via CSS variables only**: Use `theme/overrides.css` / `public/r/theme.json` — never rewrite `@coss/*` internals.
4. **Apply `skills/design-craft/SKILL.md`**: Clear type scale, `tabular-nums`, visible focus rings, `prefers-reduced-motion`, zero AI slop.
5. **Query `search_resources` only for genuine gaps**: Charts, editors, maps, WebGL/shaders, DnD boards, etc. Discard anything with `overlaps_coss = true`.
