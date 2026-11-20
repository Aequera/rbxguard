import type { Finding, Severity } from "../types.js";
import { SEVERITY_ORDER } from "../types.js";
import type { ScanResult } from "../scan.js";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const SEV_LABEL: Record<Severity, string> = {
  critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info",
};
const SEV_COLOR: Record<Severity, string> = {
  critical: "#7c3aed", high: "#dc2626", medium: "#d97706", low: "#2563eb", info: "#6b7280",
};

export function renderHtml(result: ScanResult): string {
  const { findings, files, warnings } = result;
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;

  const ordered = [...findings].sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    a.file.localeCompare(b.file) || a.line - b.line);

  const severities = (Object.keys(counts) as Severity[]).filter((s) => counts[s] > 0);

  const card = (f: Finding) => `
    <div class="finding" data-sev="${f.severity}">
      <div class="f-head">
        <span class="pill" style="background:${SEV_COLOR[f.severity]}">${SEV_LABEL[f.severity]}</span>
        <span class="f-title">${esc(f.title)}</span>
        <span class="f-check">${esc(f.checkId)}</span>
      </div>
      <div class="f-loc">${esc(f.file)}<span class="muted">:</span>${f.line}</div>
      ${f.snippet ? `<pre class="f-snip">${esc(f.snippet)}</pre>` : ""}
      <div class="f-row"><span class="lbl">Why it matters</span><p>${esc(f.why)}</p></div>
      <div class="f-row"><span class="lbl fix">How to fix</span><p>${esc(f.fix)}</p></div>
    </div>`;

  const group = (s: Severity) => `
    <section>
      <h2 style="border-color:${SEV_COLOR[s]}"><span class="dot" style="background:${SEV_COLOR[s]}"></span>${SEV_LABEL[s]} <span class="count">${counts[s]}</span></h2>
      ${ordered.filter((f) => f.severity === s).map(card).join("")}
    </section>`;

  const summary = severities.map((s) =>
    `<span class="chip" style="--c:${SEV_COLOR[s]}">${counts[s]} ${SEV_LABEL[s]}</span>`).join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>rbxguard report</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7f9; --fg:#111827; --card:#fff; --muted:#6b7280; --line:#e5e7eb; }
  @media (prefers-color-scheme: dark){ :root{ --bg:#0f1115; --fg:#e5e7eb; --card:#171a21; --muted:#9ca3af; --line:#2a2f3a; } }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
  .wrap { max-width:900px; margin:0 auto; padding:32px 20px 64px; }
  header h1 { margin:0 0 4px; font-size:22px; }
  header .sub { color:var(--muted); }
  .chips { margin:18px 0 8px; display:flex; flex-wrap:wrap; gap:8px; }
  .chip { border:1px solid var(--c); color:var(--c); border-radius:999px; padding:3px 10px; font-weight:600; font-size:12px; }
  .warn { background:#d9770622; border:1px solid #d97706; border-radius:8px; padding:8px 12px; margin:10px 0; color:var(--fg); }
  section { margin-top:28px; }
  h2 { font-size:15px; text-transform:uppercase; letter-spacing:.04em; border-left:4px solid; padding-left:10px; display:flex; align-items:center; gap:8px; }
  h2 .count { color:var(--muted); font-weight:600; }
  .dot { width:9px; height:9px; border-radius:50%; display:inline-block; }
  .finding { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; margin:12px 0; }
  .f-head { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .pill { color:#fff; font-size:11px; font-weight:700; padding:2px 8px; border-radius:6px; text-transform:uppercase; letter-spacing:.03em; }
  .f-title { font-weight:700; font-size:15px; }
  .f-check { color:var(--muted); font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; margin-left:auto; }
  .f-loc { color:var(--muted); font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; margin:6px 0; }
  .f-snip { background:#00000010; border:1px solid var(--line); border-radius:6px; padding:8px 10px; overflow-x:auto; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12.5px; margin:8px 0; }
  @media (prefers-color-scheme: dark){ .f-snip{ background:#ffffff0d; } }
  .f-row { margin-top:8px; }
  .lbl { display:inline-block; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); }
  .lbl.fix { color:#16a34a; }
  .f-row p { margin:3px 0 0; }
  .muted { color:var(--muted); }
  footer { margin-top:40px; color:var(--muted); font-size:12px; border-top:1px solid var(--line); padding-top:14px; }
  code { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
</style></head>
<body><div class="wrap">
  <header>
    <h1>rbxguard report</h1>
    <div class="sub">${esc(result.projectFile ? result.projectFile : result.root)} · ${files.length} script(s) scanned · ${findings.length} finding(s)</div>
  </header>
  <div class="chips">${summary || '<span class="chip" style="--c:#16a34a">No issues found</span>'}</div>
  ${warnings.map((w) => `<div class="warn">${esc(w)}</div>`).join("")}
  ${severities.map(group).join("")}
  <footer>
    Generated by rbxguard. Findings are static-analysis signals, not proven exploits — confirm each in Studio before acting.
    Absence of findings is not proof of safety.
  </footer>
</div></body></html>`;
}
