import * as fs from "node:fs";
import * as path from "node:path";
import type { RobloxContext, SourceFile } from "./types.js";

const SCRIPT_EXT = new Set([".lua", ".luau"]);

const SERVER_SERVICES = new Set(["ServerScriptService", "ServerStorage"]);
const CLIENT_SERVICES = new Set([
  "StarterPlayer", "StarterPlayerScripts", "StarterCharacterScripts",
  "StarterGui", "StarterPack", "ReplicatedFirst",
]);

export interface LoadResult {
  /** Root directory used to compute display paths. */
  root: string;
  /** Path to the project file actually used, if any. */
  projectFile?: string;
  files: SourceFile[];
  warnings: string[];
}

/** Infer server/client/shared from the Rojo instance path + Rojo file suffix. */
export function inferContext(instancePath: string, fileName: string): RobloxContext {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".server.lua") || lower.endsWith(".server.luau")) return "server";
  if (lower.endsWith(".client.lua") || lower.endsWith(".client.luau")) return "client";

  const segments = instancePath.split("/").filter(Boolean);
  for (const seg of segments) {
    if (SERVER_SERVICES.has(seg)) return "server";
    if (CLIENT_SERVICES.has(seg)) return "client";
  }
  if (segments.some((s) => s === "ReplicatedStorage" || s === "Workspace")) return "shared";
  return "unknown";
}

function isScript(file: string): boolean {
  return SCRIPT_EXT.has(path.extname(file).toLowerCase());
}

function walkDir(dir: string): string[] {
  const out: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === ".git") continue;
      out.push(...walkDir(full));
    } else if (e.isFile() && isScript(e.name)) {
      out.push(full);
    }
  }
  return out;
}

interface TreeNode {
  [key: string]: unknown;
}

/**
 * Walk a Rojo tree, resolving `$path` mappings to files and recording the
 * Roblox instance path for context inference.
 */
function collectFromTree(
  node: TreeNode,
  instancePath: string,
  projectDir: string,
  seen: Map<string, string>, // absPath -> instancePath
  warnings: string[],
): void {
  const mapped = node["$path"];
  if (typeof mapped === "string") {
    const abs = path.resolve(projectDir, mapped);
    try {
      const stat = fs.statSync(abs);
      if (stat.isDirectory()) {
        for (const f of walkDir(abs)) if (!seen.has(f)) seen.set(f, instancePath);
      } else if (stat.isFile() && isScript(abs)) {
        if (!seen.has(abs)) seen.set(abs, instancePath);
      }
    } catch {
      warnings.push(`$path not found on disk: ${mapped} (instance ${instancePath || "<root>"})`);
    }
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$")) continue;
    if (value && typeof value === "object") {
      collectFromTree(value as TreeNode, instancePath ? `${instancePath}/${key}` : key, projectDir, seen, warnings);
    }
  }
}

function makeSourceFiles(seen: Map<string, string>, root: string): SourceFile[] {
  const files: SourceFile[] = [];
  for (const [abs, instancePath] of seen) {
    let text: string;
    try {
      text = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    files.push({
      absPath: abs,
      displayPath: path.relative(root, abs) || path.basename(abs),
      text,
      context: inferContext(instancePath, path.basename(abs)),
      instancePath: instancePath || undefined,
    });
  }
  files.sort((a, b) => a.displayPath.localeCompare(b.displayPath));
  return files;
}

/**
 * Load scripts to scan from a path that may be: a Rojo project file
 * (*.project.json), a directory containing default.project.json, or any
 * directory / single script (fallback walk).
 */
export function loadProject(inputPath: string): LoadResult {
  const warnings: string[] = [];
  const abs = path.resolve(inputPath);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    throw new Error(`Path does not exist: ${inputPath}`);
  }

  let projectFile: string | undefined;
  if (stat.isFile() && abs.endsWith(".project.json")) {
    projectFile = abs;
  } else if (stat.isDirectory()) {
    const candidate = path.join(abs, "default.project.json");
    if (fs.existsSync(candidate)) projectFile = candidate;
  } else if (stat.isFile() && isScript(abs)) {
    // Single script: scan just it.
    const text = fs.readFileSync(abs, "utf8");
    return {
      root: path.dirname(abs),
      files: [{
        absPath: abs,
        displayPath: path.basename(abs),
        text,
        context: inferContext("", path.basename(abs)),
      }],
      warnings,
    };
  }

  if (projectFile) {
    const projectDir = path.dirname(projectFile);
    let parsed: { name?: string; tree?: TreeNode };
    try {
      parsed = JSON.parse(fs.readFileSync(projectFile, "utf8"));
    } catch (e) {
      throw new Error(`Failed to parse ${projectFile}: ${(e as Error).message}`);
    }
    const seen = new Map<string, string>();
    if (parsed.tree) {
      collectFromTree(parsed.tree, "", projectDir, seen, warnings);
    } else {
      warnings.push("Project file has no 'tree'; falling back to a directory walk.");
    }
    if (seen.size === 0) {
      warnings.push("No scripts found via the Rojo tree; falling back to a directory walk.");
      for (const f of walkDir(projectDir)) seen.set(f, "");
    }
    return { root: projectDir, projectFile, files: makeSourceFiles(seen, projectDir), warnings };
  }

  // Fallback: plain directory walk with heuristic context from path segments.
  warnings.push(`No default.project.json found under ${abs}; scanning all .lua/.luau files found.`);
  const seen = new Map<string, string>();
  for (const f of walkDir(abs)) {
    const rel = path.relative(abs, f);
    seen.set(f, rel.split(path.sep).slice(0, -1).join("/"));
  }
  return { root: abs, files: makeSourceFiles(seen, abs), warnings };
}
