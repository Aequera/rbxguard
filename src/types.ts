// Core shared types for rbxguard.

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

/** Where a file lives in the Roblox data model, inferred from the Rojo mapping. */
export type RobloxContext = "server" | "client" | "shared" | "unknown";

export interface Finding {
  /** Stable id of the check that produced this, e.g. "remote-unvalidated-arg". */
  checkId: string;
  /** Short human title. */
  title: string;
  severity: Severity;
  file: string;
  line: number;
  /** The offending source line (trimmed), for context. */
  snippet: string;
  /** Why an exploiter cares. */
  why: string;
  /** Concrete, plain-English fix. */
  fix: string;
}

/** A single source file to analyze, plus everything a check needs about it. */
export interface SourceFile {
  /** Absolute path on disk. */
  absPath: string;
  /** Path shown to the user (relative to the scanned project when possible). */
  displayPath: string;
  /** Raw file contents. */
  text: string;
  /** Inferred Roblox context from the Rojo tree (server/client/shared). */
  context: RobloxContext;
  /** The Roblox instance path this file maps to, e.g. "ServerScriptService/Main". */
  instancePath?: string;
}

export interface Token {
  type: "name" | "keyword" | "number" | "string" | "comment" | "op";
  value: string;
  /** 1-based line of the token's first character. */
  line: number;
  /** 0-based index into the original source of the token's first character. */
  start: number;
  /** 0-based index one past the token's last character. */
  end: number;
}

/** Pre-computed artifacts shared by all checks for one file (so we lex once). */
export interface FileAnalysis {
  file: SourceFile;
  tokens: Token[];
  /** Original source split into lines (0-based array, 1-based line numbers). */
  lines: string[];
  /**
   * Source with every comment and string body replaced by spaces (newlines
   * preserved). Lets checks regex/scan for code patterns without matching
   * inside strings or comments. Same length & line layout as the original.
   */
  codeMask: string;
}

export type Check = (a: FileAnalysis) => Finding[];

export interface CheckMeta {
  id: string;
  run: Check;
}
