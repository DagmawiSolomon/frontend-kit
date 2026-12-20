#!/usr/bin/env node
/**
 * Minimal stdio MCP server exposing `search_resources(query, category, tag)`
 * backed by the Resource API's read-only `GET /search` endpoint.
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

const API_BASE = (process.env.RESOURCE_API_URL || "http://127.0.0.1:8787").replace(
  /\/+$/,
  ""
);

const TOOL_DEFINITION = {
  name: "search_resources",
  description:
    "Search the personal frontend resource catalog for libraries, shaders, editors, charts, or tools NOT covered by coss.com/ui. Automatically excludes entries overlapping coss.com/ui.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Full-text search keywords (e.g. 'rich text editor', 'webgl shader').",
      },
      category: {
        type: "string",
        description: "Optional category filter (e.g. 'charts', 'editor', 'animation', 'canvas').",
      },
      tag: {
        type: "string",
        description: "Optional lowercase tag filter (e.g. 'react', 'tailwind', 'accessible').",
      },
    },
    additionalProperties: false,
  },
};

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

async function handleMessage(req: JsonRpcRequest): Promise<void> {
  switch (req.method) {
    case "initialize":
      sendResult(req.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: {
          name: "frontend-kit-resources",
          version: "1.0.0",
        },
      });
      return;

    case "notifications/initialized":
      return;

    case "ping":
      sendResult(req.id, {});
      return;

    case "tools/list":
      sendResult(req.id, { tools: [TOOL_DEFINITION] });
      return;

    case "tools/call": {
      const name = req.params?.name;
      const args = (req.params?.arguments ?? {}) as SearchArgs;
      if (name !== "search_resources") {
        sendError(req.id, -32602, `Unknown tool: ${String(name)}`);
        return;
      }
      const result = await runSearchResources(args);
      sendResult(req.id, result);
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
