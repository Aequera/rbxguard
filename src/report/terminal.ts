import type { Finding, Severity } from "../types.js";
import { SEVERITY_ORDER } from "../types.js";
import type { ScanResult } from "../scan.js";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const c = {
  bold: wrap("1"),
  dim: wrap("2"),
  red: wrap("31"),
  yellow: wrap("33"),
  blue: wrap("34"),
  cyan: wrap("36"),
  green: wrap("32"),
  magenta: wrap("35"),
};

const SEV_STYLE: Record<Severity, (s: string) => string> = {
  critical: (s) => c.bold(c.magenta(s)),
  high: (s) => c.bold(c.red(s)),
  medium: (s) => c.yellow(s),
  low: (s) => c.blue(s),
  info: (s) => c.dim(s),
};

const SEV_LABEL: Record<Severity, string> = {
  critical: "CRITICAL", high: "HIGH", medium: "MEDIUM", low: "LOW", info: "INFO",
};

export function renderTerminal(result: ScanResult): string {
  const out: string[] = [];
  const { findings, files, warnings } = result;

  out.push("");
  out.push(c.bold(c.cyan("  rbxguard")) + c.dim("  · Roblox defensive security scan"));
  out.push(c.dim(`  scanned ${files.length} script(s)` + (result.projectFile ? ` from ${result.projectFile}` : ` under ${result.root}`)));
  out.push("");

  for (const w of warnings) out.push(c.yellow("  ! ") + c.dim(w));
  if (warnings.length) out.push("");

  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;

  const summaryParts = (Object.keys(counts) as Severity[])
    .filter((s) => counts[s] > 0)
    .map((s) => SEV_STYLE[s](`${counts[s]} ${SEV_LABEL[s].toLowerCase()}`));
  if (findings.length === 0) {
    out.push(c.green("  ✓ No issues found by the current checks."));
    out.push(c.dim("    (Absence of findings is not proof of safety — review remotes manually too.)"));
    out.push("");
    return out.join("\n");
  }
  out.push(c.bold(`  ${findings.length} finding(s): `) + summaryParts.join(c.dim(" · ")));
  out.push("");

  const ordered = [...findings].sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    a.file.localeCompare(b.file) || a.line - b.line);

  for (const f of ordered) {
    const tag = SEV_STYLE[f.severity](`[${SEV_LABEL[f.severity]}]`);
    out.push(`  ${tag} ${c.bold(f.title)}  ${c.dim(`(${f.checkId})`)}`);
    out.push(`    ${c.cyan(f.file)}:${c.cyan(String(f.line))}`);
    if (f.snippet) out.push(`    ${c.dim("│ " + f.snippet)}`);
    out.push(`    ${c.bold("why:")} ${f.why}`);
    out.push(`    ${c.bold("fix:")} ${c.green(f.fix)}`);
    out.push("");
  }

  out.push(c.dim("  Review each finding in Studio and confirm before changing code; static analysis flags patterns, not proven exploits."));
  out.push("");
  return out.join("\n");
}
