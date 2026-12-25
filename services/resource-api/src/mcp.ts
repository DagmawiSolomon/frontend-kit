#!/usr/bin/env node
/**
 * Minimal stdio MCP server exposing:
 *   - `search_resources(query, category, tag)` backed by GET /search
 *   - `inspect_resource(url)` to crawl/verify shortlisted URLs before installing
 *
 * Environment variables:
 *   RESOURCE_API_URL  Base URL of the deployed Worker (default: http://127.0.0.1:8787)
 */

import * as readline from "node:readline";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface SearchArgs {
  query?: string;
  category?: string;
  tag?: string;
}

interface InspectArgs {
  url?: string;
}

const API_BASE = (process.env.RESOURCE_API_URL || "http://127.0.0.1:8787").replace(
  /\/+$/,
  ""
);

const TOOLS = [
  {
    name: "search_resources",
    description:
      "Search the personal frontend resource catalog for libraries, shaders, audio/voice visualizers, editors, charts, typography, or inspiration NOT covered by coss.com/ui. Automatically excludes entries overlapping coss.com/ui. Run multiple targeted queries across categories to build candidates, filter down to 3-6 best matches, then call inspect_resource(url) to verify each shortlisted site before installing anything.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Full-text search keywords (e.g. 'audio', 'shader', 'rich text editor', 'fonts').",
        },
        category: {
          type: "string",
          description:
            "Optional category filter (e.g. 'frontend-components', 'tools', 'ui-ux', 'research', 'skills').",
        },
        tag: {
          type: "string",
          description:
            "Optional lowercase tag filter (e.g. 'react', 'shader', 'audio', 'icons', 'animation').",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "inspect_resource",
    description:
      "Fetch and extract readable details (title, meta description, headings, and text excerpt) from a shortlisted public HTTP/HTTPS resource URL returned by search_resources. Use this to verify what a library or tool actually does, whether it is maintained, its license, and install instructions before choosing it.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public HTTP or HTTPS URL of a shortlisted resource to inspect.",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
  },
];

function send(message: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id: string | number | null | undefined, result: unknown): void {
  if (id === undefined) return;
  send({ jsonrpc: "2.0", id, result });
}

function sendError(
  id: string | number | null | undefined,
  code: number,
  message: string
): void {
  if (id === undefined) return;
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h === "::1" ||
    h === "0.0.0.0"
  ) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, n: string) =>
      String.fromCodePoint(Number.parseInt(n, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) =>
      String.fromCodePoint(Number.parseInt(h, 16))
    )
    .replace(/\s+/g, " ")
    .trim();
}

function extractMeta(html: string, attr: string, val: string): string {
  const escaped = val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]*\\b${attr}=["']${escaped}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
      "i"
    ),
    new RegExp(
      `<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attr}=["']${escaped}["'][^>]*>`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return decodeEntities(match[1]);
  }
  return "";
}

function extractReadableSummary(rawHtml: string) {
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title =
    (titleMatch?.[1] ? decodeEntities(titleMatch[1]) : "") ||
    extractMeta(rawHtml, "property", "og:title");
  const description =
    extractMeta(rawHtml, "name", "description") ||
    extractMeta(rawHtml, "property", "og:description");

  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");

  const headings: string[] = [];
  for (const match of stripped.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)) {
    const clean = decodeEntities(match[1].replace(/<[^>]+>/g, " "));
    if (clean && !headings.includes(clean)) headings.push(clean.slice(0, 120));
    if (headings.length >= 12) break;
  }

  const text = decodeEntities(stripped.replace(/<[^>]+>/g, " ")).slice(0, 2500);
  return {
    title: title.slice(0, 240),
    description: description.slice(0, 600),
    headings,
    excerpt: text,
  };
}

async function runSearchResources(args: SearchArgs): Promise<{
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}> {
  const params = new URLSearchParams();
  if (args.query) params.set("q", String(args.query));
  if (args.category) params.set("category", String(args.category));
  if (args.tag) params.set("tag", String(args.tag));
  params.set("exclude_overlaps", "1");

  const endpoint = `${API_BASE}/search?${params.toString()}`;
  try {
    const response = await fetch(endpoint, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Resource API returned HTTP ${response.status} from ${endpoint}`,
          },
        ],
      };
    }
    const payload = await response.json();
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(payload, null, 2),
        },
      ],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Failed to reach Resource API at ${endpoint}: ${message}`,
        },
      ],
    };
  }
}

async function runInspectResource(args: InspectArgs): Promise<{
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}> {
  const rawUrl = String(args.url || "").trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      isError: true,
      content: [{ type: "text", text: `Invalid URL: ${rawUrl}` }],
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      isError: true,
      content: [{ type: "text", text: `Only HTTP/HTTPS URLs are supported.` }],
    };
  }

  if (isBlockedHost(parsed.hostname)) {
    return {
      isError: true,
      content: [{ type: "text", text: `Blocked host: ${parsed.hostname}` }],
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "frontend-kit-resource-inspector/1.0 (+https://github.com)",
        accept: "text/html,application/xhtml+xml,text/plain,text/markdown",
      },
    });
    const finalUrl = response.url;
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `HTTP ${response.status} fetching ${finalUrl}`,
          },
        ],
      };
    }

    const body = (await response.text()).slice(0, 200_000);
    if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) {
      const info = extractReadableSummary(body);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ url: rawUrl, finalUrl, status: response.status, ...info }, null, 2),
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              url: rawUrl,
              finalUrl,
              status: response.status,
              contentType,
              excerpt: body.slice(0, 2500),
            },
            null,
            2
          ),
        },
      ],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      content: [{ type: "text", text: `Failed to inspect ${rawUrl}: ${message}` }],
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function handleMessage(req: JsonRpcRequest): Promise<void> {
  switch (req.method) {
    case "initialize":
      sendResult(req.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: {
          name: "frontend-kit-resources",
          version: "1.1.0",
        },
      });
      return;

    case "notifications/initialized":
      return;

    case "ping":
      sendResult(req.id, {});
      return;

    case "tools/list":
      sendResult(req.id, { tools: TOOLS });
      return;

    case "tools/call": {
      const name = req.params?.name;
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      if (name === "search_resources") {
        sendResult(req.id, await runSearchResources(args as SearchArgs));
        return;
      }
      if (name === "inspect_resource") {
        sendResult(req.id, await runInspectResource(args as InspectArgs));
        return;
      }
      sendError(req.id, -32602, `Unknown tool: ${String(name)}`);
      return;
    }

    default:
      if (req.id !== undefined) {
        sendError(req.id, -32601, `Method not found: ${req.method}`);
      }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed: JsonRpcRequest;
  try {
    parsed = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    sendError(null, -32700, "Parse error");
    return;
  }
  void handleMessage(parsed);
});
