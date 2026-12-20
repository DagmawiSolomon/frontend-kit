#!/usr/bin/env node
/**
 * Parse a Telegram Desktop HTML export (`messages.html` or a directory of `messages*.html`),
 * extract/normalize/deduplicate external URLs, and output JSON, SQL, or POST to Resource API.
 *
 * Usage:
 *   node scripts/import-export.mjs <path-to-messages.html-or-dir>
 *   node scripts/import-export.mjs ./export/messages.html --out ./backfill.json
 *   node scripts/import-export.mjs ./export --sql ./backfill.sql
 *   INGEST_API_TOKEN=xxx node scripts/import-export.mjs ./export/messages.html --post https://your-worker.workers.dev/ingest
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const HREF_REGEX = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const PLAIN_URL_REGEX = /https?:\/\/[^\s<>"'`)\]}]+/gi;

function parseArgs(argv) {
  const result = { positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        result.flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          result.flags[key] = next;
          i++;
        } else {
          result.flags[key] = true;
        }
      }
    } else {
      result.positional.push(token);
    }
  }
  return result;
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUrl(raw) {
  const cleaned = raw.trim().replace(/[.,;:!?]+$/, "");
  let parsed;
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

function collectHtmlFiles(inputPath) {
  const resolved = path.resolve(inputPath);
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  if (stat.isDirectory()) {
    return fs
      .readdirSync(resolved)
      .filter((name) => /^messages\d*\.html$/i.test(name))
      .sort()
      .map((name) => path.join(resolved, name));
  }
  throw new Error(`Unsupported path: ${inputPath}`);
}

export function parseTelegramHtml(html) {
  const byUrl = new Map();

  for (const match of html.matchAll(HREF_REGEX)) {
    const rawHref = decodeHtmlEntities(match[1]);
    const label = decodeHtmlEntities(match[2]);
    const normalized = normalizeUrl(rawHref);
    if (!normalized) continue;

    if (!byUrl.has(normalized)) {
      const title =
        label && !label.startsWith("http://") && !label.startsWith("https://")
          ? label.slice(0, 240)
          : "";
      byUrl.set(normalized, {
        url: normalized,
        title,
        summary: "",
        status: "inbox",
      });
    }
  }

  for (const match of html.matchAll(PLAIN_URL_REGEX)) {
    const normalized = normalizeUrl(decodeHtmlEntities(match[0]));
    if (!normalized) continue;
    if (!byUrl.has(normalized)) {
      byUrl.set(normalized, {
        url: normalized,
        title: "",
        summary: "",
        status: "inbox",
      });
    }
  }

  return [...byUrl.values()];
}

function sqlEscape(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function buildSql(entries) {
  return (
    entries
      .map(
        (e) =>
          `INSERT OR IGNORE INTO resources (url, title, summary, status) VALUES (${sqlEscape(e.url)}, ${sqlEscape(e.title)}, ${sqlEscape(e.summary)}, 'inbox');`
      )
      .join("\n") + "\n"
  );
}

async function postEntries(endpoint, entries, token) {
  const batchSize = 50;
  let totalInserted = 0;
  let totalSkipped = 0;

  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ entries: batch }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`POST ${endpoint} failed (${res.status}): ${text}`);
    }
    const data = await res.json();
    totalInserted += data.inserted ?? 0;
    totalSkipped += data.skipped ?? 0;
  }

  return { totalInserted, totalSkipped };
}

function printHelp() {
  console.log(`Usage: node scripts/import-export.mjs <messages.html|export-dir> [options]

Options:
  --out <path.json>   Write deduplicated entries as JSON
  --sql <path.sql>    Write idempotent INSERT OR IGNORE SQL statements
  --post <url>        POST entries to Resource API (/ingest) using INGEST_API_TOKEN env var
  --help              Show this help message`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || positional.length === 0) {
    printHelp();
    process.exit(positional.length === 0 && !flags.help ? 1 : 0);
  }

  const files = collectHtmlFiles(positional[0]);
  const deduped = new Map();

  for (const file of files) {
    const html = fs.readFileSync(file, "utf8");
    for (const entry of parseTelegramHtml(html)) {
      if (!deduped.has(entry.url)) {
        deduped.set(entry.url, entry);
      } else if (!deduped.get(entry.url).title && entry.title) {
        deduped.get(entry.url).title = entry.title;
      }
    }
  }

  const entries = [...deduped.values()];

  if (flags.out) {
    fs.writeFileSync(path.resolve(flags.out), `${JSON.stringify(entries, null, 2)}\n`, "utf8");
    console.error(`Wrote ${entries.length} entries to ${flags.out}`);
  }

  if (flags.sql) {
    fs.writeFileSync(path.resolve(flags.sql), buildSql(entries), "utf8");
    console.error(`Wrote ${entries.length} SQL statements to ${flags.sql}`);
  }

  if (flags.post) {
    const token = process.env.INGEST_API_TOKEN || "";
    const { totalInserted, totalSkipped } = await postEntries(flags.post, entries, token);
    console.error(
      `Posted ${entries.length} entries to ${flags.post} (inserted: ${totalInserted}, skipped: ${totalSkipped}).`
    );
  }

  if (!flags.out && !flags.sql && !flags.post) {
    process.stdout.write(`${JSON.stringify(entries, null, 2)}\n`);
  }
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
