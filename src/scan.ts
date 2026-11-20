import { buildAnalysis } from "./engine.js";
import { ALL_CHECKS } from "./checks/index.js";
import { loadProject } from "./project.js";
import { SEVERITY_ORDER } from "./types.js";
import type { Finding, SourceFile } from "./types.js";

export interface ScanResult {
  root: string;
  projectFile?: string;
  files: SourceFile[];
  findings: Finding[];
  warnings: string[];
}

/** Analyze a single already-loaded source file. */
export function scanFile(file: SourceFile): Finding[] {
  const analysis = buildAnalysis(file);
  const findings: Finding[] = [];
  for (const check of ALL_CHECKS) {
    try {
      findings.push(...check.run(analysis));
    } catch (e) {
      // A check throwing should never abort the whole scan.
      findings.push({
        checkId: "internal-error",
        title: `Check "${check.id}" errored on this file`,
        severity: "info",
        file: file.displayPath,
        line: 1,
        snippet: "",
        why: `rbxguard hit an internal error running this check: ${(e as Error).message}`,
        fix: "This is a scanner bug, not a game bug. Please report it with the offending file.",
      });
    }
  }
  return findings;
}

function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    a.file.localeCompare(b.file) ||
    a.line - b.line);
}

export function scan(inputPath: string): ScanResult {
  const loaded = loadProject(inputPath);
  const findings: Finding[] = [];
  for (const file of loaded.files) findings.push(...scanFile(file));
  return {
    root: loaded.root,
    projectFile: loaded.projectFile,
    files: loaded.files,
    findings: sortFindings(findings),
    warnings: loaded.warnings,
  };
}
