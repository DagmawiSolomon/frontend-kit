#!/usr/bin/env node
/**
 * One-command installable bootstrap for `frontend-kit` and new/existing frontend projects.
 *
 * Run directly from GitHub in any project directory:
 *   pnpm dlx github:DagmawiSolomon/frontend-kit
 *   pnpm dlx github:DagmawiSolomon/frontend-kit --neutral zinc --primary indigo --components button,input,dialog
 *
 * Or run locally from the cloned kit:
 *   pnpm setup                          # Set up frontend-kit itself
 *   pnpm start -- ../my-app [options]   # Bootstrap a target project
 *
 * Options:
 *   --kit                   Install kit dependencies (services/resource-api) and verify theme files
 *   --api-url <url>         Deployed Resource API URL for MCP config (default: http://127.0.0.1:8787)
 *   --neutral <name>        Optional brand neutral palette (zinc, slate, gray, stone, neutral)
 *   --primary <color>       Optional brand primary color (e.g. indigo or #2563eb)
 *   --radius <value>        Optional base border radius (e.g. 0.5rem)
 *   --sans <stack>          Optional --font-sans override
 *   --heading <stack>       Optional --font-heading override
 *   --mono <stack>          Optional --font-mono override
 *   --components <list>     Comma-separated @coss/* components to install (e.g. button,input,dialog)
 *   --skip-shadcn           Skip running `pnpm dlx shadcn@latest init @coss/style`
 *   --skip-mcp              Skip copying MCP server & writing `.mcp.json` / `.cursor/mcp.json`
 *   --help                  Show help
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const result = { positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") continue;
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

function runCommand(cmd, args, cwd) {
  const isWin = process.platform === "win32";
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: isWin,
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function upsertMcpJson(filePath, serverName, serverConfig) {
  let existing = {};
  if (fs.existsSync(filePath)) {
    try {
      existing = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
      existing = {};
    }
  }
  const merged = {
    ...existing,
    mcpServers: {
      ...(existing.mcpServers || {}),
      [serverName]: serverConfig,
    },
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
}

function printHelp() {
  console.log(`Usage:
  pnpm dlx github:DagmawiSolomon/frontend-kit [target-dir] [options]
  pnpm start -- [target-dir] [options]
  pnpm setup

If [target-dir] is omitted, bootstraps the current working directory (.).

Options:
  --kit                   Set up the frontend-kit repo itself (installs resource-api deps + generates theme)
  --api-url <url>         Resource API URL for MCP server (default: http://127.0.0.1:8787)
  --neutral <name>        Optional brand neutral palette (zinc, slate, gray, stone, neutral)
  --primary <color>       Optional brand primary color (e.g. indigo or #2563eb)
  --radius <value>        Optional base border radius (e.g. 0.5rem)
  --sans <stack>          Optional --font-sans override
  --heading <stack>       Optional --font-heading override
  --mono <stack>          Optional --font-mono override
  --components <list>     Comma-separated @coss/* components to install (e.g. button,input,dialog)
  --skip-shadcn           Skip running shadcn init/add commands
  --skip-mcp              Skip installing MCP server & writing MCP config files
  --help                  Show this help message`);
}

function setupKit() {
  console.log("Setting up frontend-kit repository...");
  execFileSync(process.execPath, [path.join(KIT_ROOT, "scripts", "generate-theme.mjs")], {
    cwd: KIT_ROOT,
    stdio: "inherit",
  });
  runCommand("pnpm", ["install"], path.join(KIT_ROOT, "services", "resource-api"));
  runCommand("pnpm", ["typecheck"], path.join(KIT_ROOT, "services", "resource-api"));
  console.log("\nfrontend-kit is ready. Next: run `pnpm start -- <your-project-dir>` to bootstrap a project.");
}

function bootstrapProject(targetDir, flags) {
  const projectRoot = path.resolve(targetDir);
  if (projectRoot === KIT_ROOT) {
    throw new Error(
      "Refusing to bootstrap frontend-kit onto itself. Pass a target project directory or run `pnpm setup`."
    );
  }
  if (!fs.existsSync(projectRoot)) {
    fs.mkdirSync(projectRoot, { recursive: true });
  }

  console.log(`Bootstrapping frontend project at ${projectRoot}\n`);

  // 1. Copy AGENTS.md and skills/ into project (and .agents/skills for universal agent discovery)
  fs.copyFileSync(path.join(KIT_ROOT, "AGENTS.md"), path.join(projectRoot, "AGENTS.md"));
  copyDir(path.join(KIT_ROOT, "skills"), path.join(projectRoot, "skills"));
  copyDir(path.join(KIT_ROOT, "skills"), path.join(projectRoot, ".agents", "skills"));
  console.log("✓ Installed AGENTS.md, skills/, and .agents/skills/");

  // 2. Initialize @coss/style and optional @coss/* components
  if (!flags["skip-shadcn"]) {
    console.log("\nRunning `pnpm dlx shadcn@latest init @coss/style`...");
    runCommand("pnpm", ["dlx", "shadcn@latest", "init", "@coss/style"], projectRoot);

    if (flags.components) {
      const list = String(flags.components)
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => (c.startsWith("@coss/") ? c : `@coss/${c}`));
      if (list.length > 0) {
        console.log(`\nInstalling components: ${list.join(", ")}...`);
        runCommand("pnpm", ["dlx", "shadcn@latest", "add", ...list], projectRoot);
      }
    }
  } else {
    console.log("• Skipped shadcn init/add (--skip-shadcn)");
  }

  // 3. Optional brand theme overrides
  const hasThemeFlags = Boolean(
    flags.neutral || flags.primary || flags.radius || flags.sans || flags.heading || flags.mono
  );
  if (hasThemeFlags) {
    const themeArgs = [
      path.join(KIT_ROOT, "scripts", "generate-theme.mjs"),
      "--out-css",
      path.join(projectRoot, "theme", "overrides.css"),
      "--out-json",
      path.join(projectRoot, "public", "r", "theme.json"),
    ];
    for (const key of ["neutral", "primary", "radius", "sans", "heading", "mono"]) {
      if (flags[key]) themeArgs.push(`--${key}`, String(flags[key]));
    }
    execFileSync(process.execPath, themeArgs, { cwd: KIT_ROOT, stdio: "inherit" });
    console.log("✓ Generated theme/overrides.css and public/r/theme.json");
  }

  // 4. Copy portable zero-dependency MCP server into project & configure `.mcp.json` / `.cursor/mcp.json`
  if (!flags["skip-mcp"]) {
    const apiUrl = String(flags["api-url"] || process.env.RESOURCE_API_URL || "http://127.0.0.1:8787");
    const mcpSrc = path.join(KIT_ROOT, "services", "resource-api", "src", "mcp.ts");
    const mcpRelPath = ".agents/mcp/resource-api.mts";
    const mcpDest = path.join(projectRoot, ".agents", "mcp", "resource-api.mts");
    fs.mkdirSync(path.dirname(mcpDest), { recursive: true });
    fs.copyFileSync(mcpSrc, mcpDest);

    const serverConfig = {
      command: "node",
      args: [mcpRelPath],
      env: {
        RESOURCE_API_URL: apiUrl,
      },
    };

    upsertMcpJson(path.join(projectRoot, ".mcp.json"), "frontend-kit-resources", serverConfig);
    upsertMcpJson(
      path.join(projectRoot, ".cursor", "mcp.json"),
      "frontend-kit-resources",
      serverConfig
    );
    console.log(
      `✓ Installed portable MCP server at ${mcpRelPath} and configured .mcp.json + .cursor/mcp.json (${apiUrl})`
    );
  } else {
    console.log("• Skipped MCP config (--skip-mcp)");
  }

  console.log("\nDone! Next steps:");
  if (hasThemeFlags) {
    console.log("  - Import `theme/overrides.css` after your @coss/style globals.css");
  }
  console.log("  - Add components on demand: `pnpm dlx shadcn@latest add @coss/<component>`");
  console.log("  - Your AI agent will read AGENTS.md, .agents/skills/, and .mcp.json automatically.");
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    process.exit(0);
  }

  if (flags.kit) {
    setupKit();
    return;
  }

  const targetDir = positional[0] || ".";
  bootstrapProject(targetDir, flags);
}

main();
