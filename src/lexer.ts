import type { Token } from "./types.js";

const KEYWORDS = new Set([
  "and", "break", "do", "else", "elseif", "end", "false", "for", "function",
  "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true",
  "until", "while",
]);

const OPS3 = new Set(["...", "..="]);
const OPS2 = new Set([
  "==", "~=", "<=", ">=", "..", "::", "->", "+=", "-=", "*=", "/=", "%=", "^=", "//",
]);

const isNameStart = (c: string) => /[A-Za-z_]/.test(c);
const isNameChar = (c: string) => /[A-Za-z0-9_]/.test(c);
const isDigit = (c: string) => c >= "0" && c <= "9";

export interface LexResult {
  tokens: Token[];
  /**
   * Source with every comment and string body replaced by spaces, newlines
   * preserved. Same length and line layout as the input.
   */
  codeMask: string;
}

/**
 * A pragmatic Luau lexer. It is NOT a full parser — it produces a token stream
 * and a "code mask" (source with comments/strings blanked) good enough for the
 * structural, scope-aware pattern checks rbxguard performs. It tolerates Luau
 * syntax (type annotations, compound assignment, backtick strings, numeric
 * separators) by treating unknown punctuation as single-char operators.
 */
export function lex(src: string): LexResult {
  const tokens: Token[] = [];
  const mask = src.split("");
  const n = src.length;
  let i = 0;
  let line = 1;

  const blank = (start: number, end: number) => {
    for (let k = start; k < end; k++) if (mask[k] !== "\n") mask[k] = " ";
  };
  const countLines = (start: number, end: number) => {
    for (let k = start; k < end; k++) if (src[k] === "\n") line++;
  };

  // Read a long bracket starting at `[` (open index). Returns end index
  // (exclusive) or -1 if this isn't actually a long bracket.
  const readLongBracket = (openIdx: number): number => {
    let j = openIdx + 1;
    let level = 0;
    while (src[j] === "=") { level++; j++; }
    if (src[j] !== "[") return -1;
    j++;
    const close = "]" + "=".repeat(level) + "]";
    const idx = src.indexOf(close, j);
    return idx === -1 ? n : idx + close.length;
  };

  while (i < n) {
    const c = src[i];

    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      if (c === "\n") line++;
      i++;
      continue;
    }

    // Comments: -- line, or --[[ ]] long.
    if (c === "-" && src[i + 1] === "-") {
      const startLine = line;
      if (src[i + 2] === "[") {
        const end = readLongBracket(i + 2);
        if (end !== -1) {
          countLines(i, end);
          tokens.push({ type: "comment", value: src.slice(i, end), line: startLine, start: i, end });
          blank(i, end);
          i = end;
          continue;
        }
      }
      let k = i + 2;
      while (k < n && src[k] !== "\n") k++;
      tokens.push({ type: "comment", value: src.slice(i, k), line: startLine, start: i, end: k });
      blank(i, k);
      i = k;
      continue;
    }

    // Long strings: [[ ]] / [==[ ]==]
    if (c === "[" && (src[i + 1] === "[" || src[i + 1] === "=")) {
      const end = readLongBracket(i);
      if (end !== -1) {
        const startLine = line;
        countLines(i, end);
        tokens.push({ type: "string", value: src.slice(i, end), line: startLine, start: i, end });
        blank(i, end);
        i = end;
        continue;
      }
    }

    // Short strings.
    if (c === '"' || c === "'") {
      const startLine = line;
      let j = i + 1;
      while (j < n) {
        const d = src[j];
        if (d === "\\") { j += 2; continue; }
        if (d === c) { j++; break; }
        if (d === "\n") break; // unterminated
        j++;
      }
      countLines(i, j);
      tokens.push({ type: "string", value: src.slice(i, j), line: startLine, start: i, end: j });
      blank(i, j);
      i = j;
      continue;
    }

    // Backtick interpolated strings (Luau). Masked whole, holes included.
    if (c === "`") {
      const startLine = line;
      let j = i + 1;
      while (j < n) {
        const d = src[j];
        if (d === "\\") { j += 2; continue; }
        if (d === "`") { j++; break; }
        j++;
      }
      countLines(i, j);
      tokens.push({ type: "string", value: src.slice(i, j), line: startLine, start: i, end: j });
      blank(i, j);
      i = j;
      continue;
    }

    // Numbers (hex, binary, decimal, float, exponent, underscore separators).
    if (isDigit(c) || (c === "." && isDigit(src[i + 1]))) {
      let j = i;
      if (c === "0" && (src[i + 1] === "x" || src[i + 1] === "X")) {
        j = i + 2;
        while (j < n && /[0-9a-fA-F_]/.test(src[j])) j++;
      } else if (c === "0" && (src[i + 1] === "b" || src[i + 1] === "B")) {
        j = i + 2;
        while (j < n && /[01_]/.test(src[j])) j++;
      } else {
        while (j < n && /[0-9_]/.test(src[j])) j++;
        if (src[j] === ".") { j++; while (j < n && /[0-9_]/.test(src[j])) j++; }
        if (src[j] === "e" || src[j] === "E") {
          j++;
          if (src[j] === "+" || src[j] === "-") j++;
          while (j < n && /[0-9_]/.test(src[j])) j++;
        }
      }
      tokens.push({ type: "number", value: src.slice(i, j), line, start: i, end: j });
      i = j;
      continue;
    }

    // Names / keywords.
    if (isNameStart(c)) {
      let j = i + 1;
      while (j < n && isNameChar(src[j])) j++;
      const val = src.slice(i, j);
      tokens.push({ type: KEYWORDS.has(val) ? "keyword" : "name", value: val, line, start: i, end: j });
      i = j;
      continue;
    }

    // Operators / punctuation (longest match wins).
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    let opLen = 1;
    if (OPS3.has(three)) opLen = 3;
    else if (OPS2.has(two)) opLen = 2;
    tokens.push({ type: "op", value: src.slice(i, i + opLen), line, start: i, end: i + opLen });
    i += opLen;
  }

  return { tokens, codeMask: mask.join("") };
}
