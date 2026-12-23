# frontend-kit

Personal, zero-bloat Frontend System kit for you and your AI coding agents (**Antigravity**, **Claude Code**, **Cursor**, **Codex**).

- **Default UI & Style:** [`coss.com/ui`](https://coss.com/ui) (`@coss/style` + selective `@coss/*` installs) — never rebuilt, forked, or bloated.
- **Brand Layer:** Optional per-project CSS variable overrides (`theme/brand.config.json` + `scripts/generate-theme.mjs`) emitting `theme/overrides.css` and a shadcn `registry:theme` JSON (`public/r/theme.json`).
- **Decoupled Resource Catalog:** Telegram topic capture → Cloudflare Worker + D1 (SQLite + FTS5) → on-demand MCP `search_resources` for genuine gaps outside `coss.com/ui`.

---

## Architecture: What Gets Hosted vs. What Runs Locally

```text
Telegram Topic ──(webhook)──▶ Cloudflare Worker + D1 (Hosted, Free Tier)
                                   │  GET /search (FTS5)
                                   ▼
AI Agent (Antigravity / Claude / Cursor / Codex)
  └── spawns local stdio MCP (.agents/mcp/resource-api.mts) ──▶ calls Worker /search
```

- **Hosted (1 service, free tier):** **Cloudflare Worker + D1** (`services/resource-api/`) stores your catalog in SQLite + FTS5 and handles `POST /webhook`, `GET /search`, and `POST /ingest`. You do **not** need Neon or a separate database server.
- **Local (zero hosting):** The **MCP server** (`.agents/mcp/resource-api.mts`) runs locally over `stdio`—your AI editor starts it automatically and it queries your Worker's `GET /search`.

---

## Repository Structure

```text
frontend-kit/
├── AGENTS.md                        # Cross-agent frontend rules
├── AGENT_GUIDE.md                   # Quick-start playbook for all AI agents
├── package.json                     # Installable CLI via `pnpm dlx github:DagmawiSolomon/frontend-kit`
├── skills/
│   ├── coss-setup/SKILL.md          # @coss/style init + selective @coss/* installs
│   ├── design-craft/SKILL.md        # Typography, focus, motion & anti-slop rules
│   └── resource-finder/SKILL.md     # On-demand search_resources workflow
├── theme/
│   ├── coss-defaults.json           # Verified @coss/style Tailwind v4 token contract
│   ├── brand.config.json            # Optional per-project overrides (null = pure @coss/style)
│   └── overrides.css                # Generated CSS overrides
├── public/r/
│   └── theme.json                   # Generated shadcn registry:theme item
├── scripts/
│   ├── start.mjs                    # One-command project bootstrapper (CLI entry)
│   ├── generate-theme.mjs           # Theme generator (config + CLI flags)
│   └── import-export.mjs            # Telegram Desktop messages.html backfill importer
└── services/resource-api/           # Cloudflare Worker + D1 + FTS5 + stdio MCP server
    ├── schema.sql
    ├── wrangler.toml
    └── src/
        ├── index.ts                 # POST /webhook, GET /search, POST /ingest, GET /health
        └── mcp.ts                   # Minimal stdio MCP server exposing search_resources
```

---

## 1. One-Command Installable Start (Zero Clone)

Inside **any** new or existing frontend project directory, run directly from GitHub:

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

Or run locally from this repo:

```bash
pnpm setup                           # First-time setup inside frontend-kit
pnpm start -- ../my-app [options]    # Bootstrap another directory
```

See [AGENT_GUIDE.md](./AGENT_GUIDE.md) for the full agent playbook (Antigravity, Claude Code, Cursor, Codex).

### Manual Setup / Optional Brand Theme Overrides

```bash
pnpm dlx shadcn@latest init @coss/style
pnpm dlx shadcn@latest add @coss/button @coss/input @coss/dialog
```

Leave `theme/brand.config.json` fields `null` for pure `@coss/style`, or generate overrides via CLI:

```bash
node scripts/generate-theme.mjs \
  --neutral zinc \
  --primary indigo \
  --radius 0.5rem \
  --sans "Inter, ui-sans-serif, system-ui, sans-serif" \
  --heading "Cal Sans, ui-sans-serif, system-ui, sans-serif" \
  --mono "JetBrains Mono, ui-monospace, monospace"
```

This writes:
- `theme/overrides.css` — import after your `@coss/style` globals.
- `public/r/theme.json` — valid shadcn `registry:theme` (`pnpm dlx shadcn@latest add ./public/r/theme.json`).

---

## 2. Deploy the Resource API (Cloudflare Worker + D1)

```bash
cd services/resource-api
pnpm install

# 1. Create D1 database and paste database_id into wrangler.toml
pnpm dlx wrangler d1 create frontend-kit-resources

# 2. Apply schema (tables + FTS5 + triggers)
pnpm db:migrate:remote

# 3. Set secrets (never hardcode in wrangler.toml)
pnpm dlx wrangler secret put TELEGRAM_WEBHOOK_SECRET
pnpm dlx wrangler secret put INGEST_API_TOKEN

# 4. Deploy Worker
pnpm deploy
```

> Optional: Set `TELEGRAM_TOPIC_ID` under `[vars]` in `wrangler.toml` to restrict capture to a single Telegram forum topic.

---

## 3. Connect Telegram Bot Webhook (`@BotFather`)

1. Create a bot via `@BotFather` and add it to your capture group/topic (with privacy mode disabled via `/setprivacy` → `Disable` so it can read topic messages).
2. Register the webhook with the same secret you stored in `TELEGRAM_WEBHOOK_SECRET`:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<your-worker>.workers.dev/webhook",
    "secret_token": "<YOUR_TELEGRAM_WEBHOOK_SECRET>"
  }'
```

### Backfill Existing Telegram Export

Export your Telegram topic as HTML (`messages.html`) from Telegram Desktop, then backfill:

```bash
# Preview deduplicated JSON
node scripts/import-export.mjs ./path/to/messages.html --out ./backfill.json

# Or POST directly to your deployed Worker
INGEST_API_TOKEN="<YOUR_INGEST_API_TOKEN>" \
  node scripts/import-export.mjs ./path/to/messages.html \
  --post https://<your-worker>.workers.dev/ingest

# Or generate SQL and apply via wrangler d1 execute
node scripts/import-export.mjs ./path/to/messages.html --sql ./backfill.sql
```

---

## 4. Connect the MCP Server to Your AI Agents

When you run `pnpm dlx github:DagmawiSolomon/frontend-kit --api-url https://<your-worker>.workers.dev`, it **automatically**:
1. Copies the zero-dependency stdio MCP server into `.agents/mcp/resource-api.mts` inside your project.
2. Writes `.mcp.json` (Claude Code / Codex) and `.cursor/mcp.json` (Cursor).

For global agent settings (such as **Antigravity**), add this once:

```json
{
  "mcpServers": {
    "frontend-kit-resources": {
      "command": "node",
      "args": [".agents/mcp/resource-api.mts"],
      "env": {
        "RESOURCE_API_URL": "https://<your-worker>.workers.dev"
      }
    }
  }
}
```

> **Prerequisites:** Node.js 22.6+ / 24+ (runs `.mts` TypeScript natively with zero build step) and `pnpm`.

---

## License

MIT — see [LICENSE](./LICENSE).
