export interface Env {
  DB: D1Database;
  TELEGRAM_WEBHOOK_SECRET: string;
  INGEST_API_TOKEN?: string;
  TELEGRAM_TOPIC_ID?: string;
  TOPIC_CATEGORY_MAP?: string; // JSON map of Telegram message_thread_id -> category slug
}

interface TelegramEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

interface TelegramMessage {
  message_id?: number;
  message_thread_id?: number;
  text?: string;
  caption?: string;
  entities?: TelegramEntity[];
  caption_entities?: TelegramEntity[];
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  channel_post?: TelegramMessage;
}

interface ResourceRow {
  id: number;
  url: string;
  title: string;
  summary: string;
  category: string;
  tags: string;
  license: string;
  install_cmd: string;
  overlaps_coss: number;
  status: string;
  created_at: string;
}

const TRACKING_PARAMS = new Set([
  "fbclid",
  "mcp_token",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ref_src",
  "ref_url",
  "si",
  "s",
  "t",
]);

const URL_REGEX = /https?:\/\/[^\s<>"'`)\]}]+/gi;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

export function normalizeUrl(raw: string): string | null {
  const cleaned = raw.trim().replace(/[.,;:!?]+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  parsed.hostname = parsed.hostname.toLowerCase();

  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      parsed.searchParams.delete(key);
    }
  }

  parsed.searchParams.sort();
  parsed.hash = "";

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

function extractUrlsFromMessage(msg: TelegramMessage): string[] {
  const rawUrls: string[] = [];

  const collect = (text?: string, entities?: TelegramEntity[]) => {
    if (entities) {
      for (const entity of entities) {
        if (entity.type === "text_link" && entity.url) {
          rawUrls.push(entity.url);
        } else if (entity.type === "url" && text) {
          rawUrls.push(text.slice(entity.offset, entity.offset + entity.length));
        }
      }
    }
    if (text) {
      for (const match of text.matchAll(URL_REGEX)) {
        rawUrls.push(match[0]);
      }
    }
  };

  collect(msg.text, msg.entities);
  collect(msg.caption, msg.caption_entities);

  const unique = new Set<string>();
  for (const raw of rawUrls) {
    const normalized = normalizeUrl(raw);
    if (normalized) unique.add(normalized);
  }
  return [...unique];
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num: string) =>
      String.fromCodePoint(Number.parseInt(num, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
      "i"
    ),
    new RegExp(
      `<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return "";
}

async function fetchMetadata(url: string): Promise<{ title: string; summary: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "frontend-kit-resource-bot/1.0 (+https://github.com)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) return { title: "", summary: "" };
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return { title: "", summary: "" };

    const html = (await res.text()).slice(0, 65536);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : "") ||
      extractMetaContent(html, "property", "og:title");
    const summary =
      extractMetaContent(html, "name", "description") ||
      extractMetaContent(html, "property", "og:description");

    return {
      title: title.slice(0, 240),
      summary: summary.slice(0, 600),
    };
  } catch {
    return { title: "", summary: "" };
  } finally {
    clearTimeout(timeout);
  }
}

function buildFtsQuery(input: string): string {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["*^():]/g, "").trim())
    .filter(Boolean);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t}"*`).join(" ");
}

function formatRow(row: ResourceRow) {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags);
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    summary: row.summary,
    category: row.category,
    tags,
    license: row.license,
    install_cmd: row.install_cmd,
    overlaps_coss: Boolean(row.overlaps_coss),
    status: row.status,
    created_at: row.created_at,
  };
}

function resolveTopicCategory(msg: TelegramMessage, env: Env): string {
  const threadId = msg.message_thread_id;
  if (!threadId) return "general";
  if (!env.TOPIC_CATEGORY_MAP) return "uncategorized";
  try {
    const map = JSON.parse(env.TOPIC_CATEGORY_MAP) as Record<string, string>;
    const mapped = map[String(threadId)];
    if (typeof mapped === "string" && mapped.trim()) {
      return mapped.trim().toLowerCase();
    }
  } catch {
    // ignore invalid JSON map
  }
  return "uncategorized";
}

async function handleWebhook(request: Request, env: Env): Promise<Response> {
  if (!env.TELEGRAM_WEBHOOK_SECRET) {
    return jsonResponse({ error: "TELEGRAM_WEBHOOK_SECRET is not configured" }, 500);
  }

  const providedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!providedSecret || !timingSafeEqual(providedSecret, env.TELEGRAM_WEBHOOK_SECRET)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const msg = update.message ?? update.edited_message ?? update.channel_post;
  if (!msg) {
    return jsonResponse({ ok: true, inserted: 0, skipped: 0 });
  }

  if (env.TELEGRAM_TOPIC_ID) {
    const expectedTopic = Number.parseInt(env.TELEGRAM_TOPIC_ID, 10);
    if (Number.isFinite(expectedTopic) && msg.message_thread_id !== expectedTopic) {
      return jsonResponse({ ok: true, ignored: true, reason: "topic_mismatch" });
    }
  }

  const urls = extractUrlsFromMessage(msg);
  const category = resolveTopicCategory(msg, env);
  let inserted = 0;
  let skipped = 0;

  for (const url of urls) {
    const existing = await env.DB.prepare("SELECT id FROM resources WHERE url = ?1")
      .bind(url)
      .first<{ id: number }>();

    if (existing) {
      skipped++;
      continue;
    }

    const meta = await fetchMetadata(url);
    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO resources (url, title, summary, category, status)
       VALUES (?1, ?2, ?3, ?4, 'inbox')`
    )
      .bind(url, meta.title, meta.summary, category)
      .run();

    if ((result.meta?.changes ?? 0) > 0) {
      inserted++;
    } else {
      skipped++;
    }
  }

  return jsonResponse({ ok: true, category, found: urls.length, inserted, skipped });
}

async function handleIngest(request: Request, env: Env): Promise<Response> {
  if (!env.INGEST_API_TOKEN) {
    return jsonResponse({ error: "INGEST_API_TOKEN is not configured" }, 500);
  }

  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !timingSafeEqual(token, env.INGEST_API_TOKEN)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let body: {
    entries?: Array<{
      url: string;
      title?: string;
      summary?: string;
      category?: string;
      tags?: string[];
      license?: string;
      install_cmd?: string;
      overlaps_coss?: boolean | number;
      status?: string;
    }>;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const entries = Array.isArray(body.entries) ? body.entries : [];
  let inserted = 0;
  let skipped = 0;

  for (const item of entries) {
    const url = normalizeUrl(item.url || "");
    if (!url) {
      skipped++;
      continue;
    }

    const title = (item.title || "").trim().slice(0, 240);
    const summary = (item.summary || "").trim().slice(0, 600);
    const category = (item.category || "uncategorized").trim().toLowerCase();
    const tags = JSON.stringify(
      Array.isArray(item.tags) ? item.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : []
    );
    const license = (item.license || "").trim();
    const installCmd = (item.install_cmd || "").trim();
    const overlapsCoss = item.overlaps_coss ? 1 : 0;
    const status =
      item.status && ["inbox", "approved", "rejected", "archived"].includes(item.status)
        ? item.status
        : "inbox";

    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO resources
        (url, title, summary, category, tags, license, install_cmd, overlaps_coss, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
    )
      .bind(url, title, summary, category, tags, license, installCmd, overlapsCoss, status)
      .run();

    if ((result.meta?.changes ?? 0) > 0) inserted++;
    else skipped++;
  }

  return jsonResponse({ ok: true, inserted, skipped });
}

async function handleSearch(request: Request, env: Env): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const category = (searchParams.get("category") || "").trim().toLowerCase();
  const tag = (searchParams.get("tag") || "").trim().toLowerCase();
  const status = (searchParams.get("status") || "").trim().toLowerCase();
  const excludeOverlaps = searchParams.get("exclude_overlaps") === "1";

  const rawLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 20;
  const rawOffset = Number.parseInt(searchParams.get("offset") || "0", 10);
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

  const where: string[] = [];
  const binds: unknown[] = [];
  let joinClause = "";
  let orderBy = "r.created_at DESC";

  const ftsQuery = buildFtsQuery(q);
  if (ftsQuery) {
    joinClause = "JOIN resources_fts f ON f.rowid = r.id";
    binds.push(ftsQuery);
    where.push(`resources_fts MATCH ?${binds.length}`);
    orderBy = "bm25(resources_fts), r.created_at DESC";
  }

  if (category) {
    binds.push(category);
    where.push(`LOWER(r.category) = ?${binds.length}`);
  }

  if (tag) {
    binds.push(`%"${tag}"%`);
    where.push(`LOWER(r.tags) LIKE ?${binds.length}`);
  }

  if (status) {
    binds.push(status);
    where.push(`LOWER(r.status) = ?${binds.length}`);
  }

  if (excludeOverlaps) {
    where.push("r.overlaps_coss = 0");
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  binds.push(limit);
  const limitParam = `?${binds.length}`;
  binds.push(offset);
  const offsetParam = `?${binds.length}`;

  const sql = `
    SELECT r.id, r.url, r.title, r.summary, r.category, r.tags,
           r.license, r.install_cmd, r.overlaps_coss, r.status, r.created_at
    FROM resources r
    ${joinClause}
    ${whereSql}
    ORDER BY ${orderBy}
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `;

  const { results } = await env.DB.prepare(sql)
    .bind(...binds)
    .all<ResourceRow>();

  return jsonResponse({
    count: results.length,
    limit,
    offset,
    results: results.map(formatRow),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true });
    }

    if (request.method === "GET" && url.pathname === "/search") {
      return handleSearch(request, env);
    }

    if (request.method === "POST" && url.pathname === "/webhook") {
      return handleWebhook(request, env);
    }

    if (request.method === "POST" && url.pathname === "/ingest") {
      return handleIngest(request, env);
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};
