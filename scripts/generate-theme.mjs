#!/usr/bin/env node
/**
 * Generate per-project brand overrides on top of @coss/style.
 *
 * Reads `theme/brand.config.json` (or `--config <path>`) and optional CLI flags,
 * preserves `@coss/style`'s exact defaults when fields are null/unset, and writes:
 *   1. `theme/overrides.css` (or `--out-css <path>`)
 *   2. `public/r/theme.json` (or `--out-json <path>`) — valid shadcn `registry:theme`
 *
 * Usage:
 *   node scripts/generate-theme.mjs
 *   node scripts/generate-theme.mjs --neutral zinc --primary indigo --radius 0.5rem
 *   node scripts/generate-theme.mjs --sans "Inter, sans-serif" --heading "Cal Sans, sans-serif" --mono "JetBrains Mono, monospace"
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const NEUTRAL_PALETTES = new Set([
  "neutral",
  "slate",
  "gray",
  "zinc",
  "stone",
  "mauve",
  "olive",
  "mist",
  "taupe",
]);

const TAILWIND_COLORS = new Set([
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
  "slate",
  "gray",
  "zinc",
  "neutral",
  "stone",
]);

const LIGHT_HUE_COLORS = new Set(["amber", "yellow", "lime"]);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1) {
      const key = token.slice(2, eqIndex);
      args[key] = token.slice(eqIndex + 1);
    } else {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function normalizeNullable(value) {
  if (value === undefined || value === null || value === "" || value === "null") {
    return null;
  }
  return String(value).trim();
}

function printHelp() {
  console.log(`Usage: node scripts/generate-theme.mjs [options]

Options:
  --config <path>     Path to brand config JSON (default: theme/brand.config.json)
  --out-css <path>    Output CSS overrides path (default: theme/overrides.css)
  --out-json <path>   Output shadcn registry:theme JSON path (default: public/r/theme.json)
  --neutral <name>    Tailwind neutral palette (neutral, slate, gray, zinc, stone)
  --primary <color>   Tailwind color name (e.g. indigo) or CSS color value (e.g. #2563eb)
  --radius <value>    Base border radius (e.g. 0.5rem, 0.375rem, 0px)
  --sans <stack>      Override --font-sans
  --heading <stack>   Override --font-heading
  --mono <stack>      Override --font-mono
  --name <id>         Registry item name (default from config or "brand-theme")
  --help              Show this help message`);
}

function swapNeutral(vars, neutral) {
  const result = {};
  for (const [key, value] of Object.entries(vars)) {
    result[key] = value.replaceAll("var(--color-neutral-", `var(--color-${neutral}-`);
  }
  return result;
}

function applyPrimary(light, dark, primary, neutralName) {
  const darkFg = `var(--color-${neutralName || "neutral"}-950)`;
  if (TAILWIND_COLORS.has(primary)) {
    const useDarkFg = LIGHT_HUE_COLORS.has(primary);
    const fg = useDarkFg ? darkFg : "var(--color-white)";
    light.primary = `var(--color-${primary}-600)`;
    light["primary-foreground"] = fg;
    light.ring = `var(--color-${primary}-500)`;
    light["sidebar-primary"] = `var(--color-${primary}-600)`;
    light["sidebar-primary-foreground"] = fg;
    light["sidebar-ring"] = `var(--color-${primary}-500)`;

    dark.primary = `var(--color-${primary}-500)`;
    dark["primary-foreground"] = fg;
    dark.ring = `var(--color-${primary}-400)`;
    dark["sidebar-primary"] = `var(--color-${primary}-500)`;
    dark["sidebar-primary-foreground"] = fg;
    dark["sidebar-ring"] = `var(--color-${primary}-400)`;
    return;
  }

  light.primary = primary;
  light["sidebar-primary"] = primary;
  dark.primary = primary;
  dark["sidebar-primary"] = primary;
}

function applySemantic(light, dark, key, value) {
  if (!value) return;
  if (typeof value === "string") {
    if (TAILWIND_COLORS.has(value)) {
      light[key] = `var(--color-${value}-500)`;
      light[`${key}-foreground`] = `var(--color-${value}-700)`;
      dark[key] =
        key === "destructive"
          ? `color-mix(in srgb, var(--color-${value}-500) 90%, var(--color-white))`
          : `var(--color-${value}-500)`;
      dark[`${key}-foreground`] = `var(--color-${value}-400)`;
    } else {
      light[key] = value;
      dark[key] = value;
    }
    return;
  }

  if (typeof value === "object") {
    if (value.light) light[key] = value.light;
    if (value.lightForeground) light[`${key}-foreground`] = value.lightForeground;
    if (value.dark) dark[key] = value.dark;
    if (value.darkForeground) dark[`${key}-foreground`] = value.darkForeground;
  }
}

function diffVars(base, next) {
  const diff = {};
  for (const [key, value] of Object.entries(next)) {
    if (base[key] !== value) {
      diff[key] = value;
    }
  }
  return diff;
}

function formatCssBlock(selector, vars) {
  const entries = Object.entries(vars);
  if (entries.length === 0) return "";
  const lines = entries.map(([key, value]) => `  --${key}: ${value};`);
  return `${selector} {\n${lines.join("\n")}\n}`;
}

function buildOverridesCss(themeDiff, lightDiff, darkDiff) {
  const header = [
    "/*",
    " * Brand Theme Overrides — layered on top of @coss/style.",
    " * Generated by scripts/generate-theme.mjs. Do not edit by hand.",
    " * Import this file AFTER your @coss/style globals.css definitions.",
    " */",
  ].join("\n");

  const blocks = [
    formatCssBlock("@theme inline", themeDiff),
    formatCssBlock(":root", lightDiff),
    formatCssBlock(".dark", darkDiff),
  ].filter(Boolean);

  if (blocks.length === 0) {
    return `${header}\n\n/* No overrides active — using pure @coss/style defaults. */\n`;
  }

  return `${header}\n\n${blocks.join("\n\n")}\n`;
}

function main() {
  const cli = parseArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }

  const defaultsPath = path.join(ROOT, "theme", "coss-defaults.json");
  const configPath = cli.config
    ? path.resolve(cli.config)
    : path.join(ROOT, "theme", "brand.config.json");
  const outCssPath = cli["out-css"]
    ? path.resolve(cli["out-css"])
    : path.join(ROOT, "theme", "overrides.css");
  const outJsonPath = cli["out-json"]
    ? path.resolve(cli["out-json"])
    : path.join(ROOT, "public", "r", "theme.json");

  const defaults = JSON.parse(fs.readFileSync(defaultsPath, "utf8")).cssVars;
  const config = fs.existsSync(configPath)
    ? JSON.parse(fs.readFileSync(configPath, "utf8"))
    : {};

  const neutral = normalizeNullable(cli.neutral ?? config.neutral);
  if (neutral && !NEUTRAL_PALETTES.has(neutral)) {
    throw new Error(
      `Unsupported --neutral palette "${neutral}". Expected one of: ${[...NEUTRAL_PALETTES].join(", ")}`
    );
  }

  const primary = normalizeNullable(cli.primary ?? config.primary);
  const radius = normalizeNullable(cli.radius ?? config.radius);
  const fontSans = normalizeNullable(cli.sans ?? config.fonts?.sans);
  const fontHeading = normalizeNullable(cli.heading ?? config.fonts?.heading);
  const fontMono = normalizeNullable(cli.mono ?? config.fonts?.mono);

  const theme = { ...defaults.theme };
  let light = { ...defaults.light };
  let dark = { ...defaults.dark };

  if (neutral && neutral !== "neutral") {
    light = swapNeutral(light, neutral);
    dark = swapNeutral(dark, neutral);
  }

  if (primary) {
    applyPrimary(light, dark, primary, neutral);
  }

  if (radius) {
    light.radius = radius;
  }

  if (fontSans) theme["font-sans"] = fontSans;
  if (fontHeading) theme["font-heading"] = fontHeading;
  if (fontMono) theme["font-mono"] = fontMono;

  for (const semanticKey of ["info", "success", "warning", "destructive"]) {
    const val = config.semantic?.[semanticKey] ?? null;
    if (val) applySemantic(light, dark, semanticKey, val);
  }

  if (config.light && typeof config.light === "object") {
    for (const [k, v] of Object.entries(config.light)) {
      if (v !== null && v !== undefined && v !== "") light[k] = String(v);
    }
  }
  if (config.dark && typeof config.dark === "object") {
    for (const [k, v] of Object.entries(config.dark)) {
      if (v !== null && v !== undefined && v !== "") dark[k] = String(v);
    }
  }

  const themeDiff = diffVars(defaults.theme, theme);
  const lightDiff = diffVars(defaults.light, light);
  const darkDiff = diffVars(defaults.dark, dark);

  const cssOutput = buildOverridesCss(themeDiff, lightDiff, darkDiff);
  fs.mkdirSync(path.dirname(outCssPath), { recursive: true });
  fs.writeFileSync(outCssPath, cssOutput, "utf8");

  const registryTheme = {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: normalizeNullable(cli.name ?? config.name) || "brand-theme",
    type: "registry:theme",
    title: config.title || "Brand Theme Overrides",
    description:
      config.description ||
      "Brand theme layered cleanly on top of @coss/style.",
    cssVars: {
      theme,
      light,
      dark,
    },
  };

  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(
    outJsonPath,
    `${JSON.stringify(registryTheme, null, 2)}\n`,
    "utf8"
  );

  const overrideCount =
    Object.keys(themeDiff).length +
    Object.keys(lightDiff).length +
    Object.keys(darkDiff).length;

  console.log(
    `Generated ${path.relative(ROOT, outCssPath)} and ${path.relative(ROOT, outJsonPath)} (${overrideCount} override${overrideCount === 1 ? "" : "s"} active).`
  );
}

main();
