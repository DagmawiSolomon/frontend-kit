# Agent Guide (`AGENT_GUIDE.md`)

Quick-start playbook for AI coding agents (**Antigravity**, **Claude Code**, **Cursor**, **Codex**) and developers using `frontend-kit`.

---

## 1. One-Command Installable Bootstrap

### Run directly from GitHub inside any project (recommended)

```bash
pnpm dlx github:DagmawiSolomon/frontend-kit \
  --api-url https://<your-worker>.workers.dev \
  --components button,input,dialog
```

Add optional brand theme flags only when the project needs custom styling:

```bash
pnpm dlx github:DagmawiSolomon/frontend-kit \
  --neutral zinc \
  --primary indigo \
  --radius 0.5rem \
  --api-url https://<your-worker>.workers.dev
```

### Or run locally from `D:\frontend-kit`

```bash
pnpm setup                           # One-time setup of frontend-kit itself
pnpm start -- ../my-app [options]    # Bootstrap a target project directory
```

What the bootstrap command does automatically:
1. Copies `AGENTS.md` to `<project>/AGENTS.md`.
2. Copies all 3 skills (`coss-setup`, `design-craft`, `resource-finder`) to `<project>/skills/` and `<project>/.agents/skills/`.
3. Runs `pnpm dlx shadcn@latest init @coss/style` (plus `--components` if specified; pass `--skip-shadcn` to skip).
4. Runs `scripts/generate-theme.mjs` if brand flags are provided, emitting `<project>/theme/overrides.css` and `<project>/public/r/theme.json`.
5. Copies the zero-dependency MCP server to `<project>/.agents/mcp/resource-api.mts` and writes/merges `frontend-kit-resources` into `<project>/.mcp.json` and `<project>/.cursor/mcp.json`.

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
