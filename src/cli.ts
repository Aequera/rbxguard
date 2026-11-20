#!/usr/bin/env node
import * as fs from "node:fs";
import * as path from "node:path";
import { scan } from "./scan.js";
import { renderTerminal } from "./report/terminal.js";
import { renderHtml } from "./report/html.js";
import type { Severity } from "./types.js";

const HELP = `rbxguard — defensive security scanner for Roblox Rojo projects

USAGE
  rbxguard <path-to-rojo-project> [options]

  <path> may be a Rojo project (dir with default.project.json), a *.project.json
  file, a plain folder of scripts, or a single .lua/.luau file.

OPTIONS
  --out <file>    HTML report path (default: ./report.html)
  --no-html       Skip writing the HTML report
  --json          Print findings as JSON to stdout (implies --no-html unless --out given)
  --ci            Exit non-zero if any high/critical findings are present
  -h, --help      Show this help

EXIT CODES
  0  scan completed (no high/critical, or --ci not set)
  1  --ci set and high/critical findings present
  2  usage / runtime error
`;

interface Args { path?: string; out: string; html: boolean; json: boolean; ci: boolean; help: boolean; }

function parseArgs(argv: string[]): Args {
  const a: Args = { out: "report.html", html: true, json: false, ci: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") a.help = true;
    else if (arg === "--no-html") a.html = false;
    else if (arg === "--json") a.json = true;
    else if (arg === "--ci") a.ci = true;
    else if (arg === "--out") { a.out = argv[++i] ?? a.out; }
    else if (arg.startsWith("--out=")) a.out = arg.slice("--out=".length);
    else if (arg.startsWith("-")) { console.error(`Unknown option: ${arg}`); process.exit(2); }
    else if (!a.path) a.path = arg;
  }
  return a;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.path) {
    console.log(HELP);
    process.exit(args.help ? 0 : 2);
  }

  let result;
  try {
    result = scan(args.path);
  } catch (e) {
    console.error(`rbxguard: ${(e as Error).message}`);
    process.exit(2);
  }

  if (args.json) {
    const explicitOut = process.argv.includes("--out") || process.argv.some((x) => x.startsWith("--out="));
    console.log(JSON.stringify({ root: result.root, projectFile: result.projectFile, warnings: result.warnings, findings: result.findings }, null, 2));
    if (args.html && explicitOut) fs.writeFileSync(args.out, renderHtml(result), "utf8");
  } else {
    process.stdout.write(renderTerminal(result));
    if (args.html) {
      const outPath = path.resolve(args.out);
      fs.writeFileSync(outPath, renderHtml(result), "utf8");
      console.log(`  report written to ${outPath}\n`);
    }
  }

  if (args.ci) {
    const bad = result.findings.some((f) => (f.severity as Severity) === "critical" || f.severity === "high");
    process.exit(bad ? 1 : 0);
  }
  process.exit(0);
}

main();
