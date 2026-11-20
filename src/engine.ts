import { lex } from "./lexer.js";
import type { FileAnalysis, SourceFile, Token } from "./types.js";

export function buildAnalysis(file: SourceFile): FileAnalysis {
  const { tokens, codeMask } = lex(file.text);
  return { file, tokens, lines: file.text.split("\n"), codeMask };
}

/** The trimmed source line for a 1-based line number. */
export function lineText(a: FileAnalysis, line: number): string {
  return (a.lines[line - 1] ?? "").trim();
}

/** Tokens with comments removed (structure only). */
export function codeTokens(a: FileAnalysis): Token[] {
  return a.tokens.filter((t) => t.type !== "comment");
}

const OPENERS = new Set(["function", "if", "do", "repeat"]);
const CLOSERS = new Set(["end", "until"]);

/** Given the index of a `function` keyword, return the index of its matching `end`. */
export function matchEnd(toks: Token[], funcIdx: number): number {
  let depth = 0;
  for (let i = funcIdx; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === "keyword") {
      if (OPENERS.has(t.value)) depth++;
      else if (CLOSERS.has(t.value)) {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return toks.length - 1;
}

export interface FnInfo {
  params: string[];
  /** index of first body token (after the param list's `)`). */
  bodyStart: number;
  /** index of the matching `end`. */
  endIdx: number;
}

/** Extract params + body range for a `function` keyword at funcIdx. */
export function extractFunction(toks: Token[], funcIdx: number): FnInfo | null {
  let i = funcIdx + 1;
  // Skip an optional function name (foo, foo.bar, foo:bar) before '('.
  while (i < toks.length && toks[i].value !== "(" && toks[i].value !== "end") {
    if (toks[i].type === "name" || toks[i].value === "." || toks[i].value === ":") i++;
    else break;
  }
  if (i >= toks.length || toks[i].value !== "(") return null;
  const params: string[] = [];
  let depth = 0;
  let expectParam = true;
  let j = i;
  for (; j < toks.length; j++) {
    const t = toks[j];
    if (t.value === "(") { depth++; continue; }
    if (t.value === ")") { depth--; if (depth === 0) { j++; break; } continue; }
    if (depth === 1) {
      if (t.value === ",") { expectParam = true; continue; }
      if (expectParam && (t.type === "name" || (t.type === "op" && t.value === "..."))) {
        params.push(t.value);
        expectParam = false;
      }
    }
  }
  return { params, bodyStart: j, endIdx: matchEnd(toks, funcIdx) };
}

/** Collect simple named function definitions: name -> index of its `function` keyword. */
export function namedFunctions(toks: Token[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    // local function NAME(  /  function NAME(
    if (t.type === "keyword" && t.value === "function") {
      const prev = toks[i - 1];
      const name = toks[i + 1];
      if (name && name.type === "name" && toks[i + 2] && toks[i + 2].value === "(") {
        map.set(name.value, i);
      }
      void prev;
    }
    // NAME = function(  /  local NAME = function(
    if (t.type === "name" && toks[i + 1] && toks[i + 1].value === "=" &&
        toks[i + 2] && toks[i + 2].type === "keyword" && toks[i + 2].value === "function") {
      map.set(t.value, i + 2);
    }
  }
  return map;
}

export interface Handler {
  kind: "event" | "invoke";
  /** line to anchor handler-level findings (the connect/assignment site). */
  line: number;
  params: string[];
  bodyStart: number;
  endIdx: number;
}

/**
 * Find server remote handlers: `X.OnServerEvent:Connect(fn)` and
 * `X.OnServerInvoke = fn`, where `fn` is inline or a named function.
 */
export function findHandlers(toks: Token[]): Handler[] {
  const named = namedFunctions(toks);
  const handlers: Handler[] = [];

  const fromFunctionAt = (funcIdx: number, kind: Handler["kind"], line: number) => {
    const info = extractFunction(toks, funcIdx);
    if (info) handlers.push({ kind, line, params: info.params, bodyStart: info.bodyStart, endIdx: info.endIdx });
  };

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type !== "name") continue;

    if (t.value === "OnServerEvent") {
      // OnServerEvent : Connect ( <handler>
      if (toks[i + 1]?.value === ":" && toks[i + 2]?.value === "Connect" && toks[i + 3]?.value === "(") {
        const h = toks[i + 4];
        if (h?.type === "keyword" && h.value === "function") fromFunctionAt(i + 4, "event", t.line);
        else if (h?.type === "name" && named.has(h.value)) fromFunctionAt(named.get(h.value)!, "event", t.line);
      }
    } else if (t.value === "OnServerInvoke") {
      // OnServerInvoke = <handler>
      if (toks[i + 1]?.value === "=") {
        const h = toks[i + 2];
        if (h?.type === "keyword" && h.value === "function") fromFunctionAt(i + 2, "invoke", t.line);
        else if (h?.type === "name" && named.has(h.value)) fromFunctionAt(named.get(h.value)!, "invoke", t.line);
      }
    }
  }
  return handlers;
}

// ---- Shared detectors over a token slice ----------------------------------

export function slice(toks: Token[], start: number, end: number): Token[] {
  return toks.slice(start, end);
}

export function referencesAny(toks: Token[], names: Set<string>): boolean {
  return toks.some((t) => t.type === "name" && names.has(t.value));
}

/** True if `fn(` appears (fn is any name in the set). */
export function callsAny(toks: Token[], fnNames: Set<string>): boolean {
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === "name" && fnNames.has(t.value) && toks[i + 1]?.value === "(") return true;
  }
  return false;
}

const VALIDATION_FNS = new Set(["type", "typeof", "tonumber", "assert"]);
const COMPARISON = new Set(["<", "<=", ">", ">=", "==", "~="]);

/** Heuristic: does the body validate (type/range/guard) at least one client arg? */
export function hasValidation(body: Token[], clientArgs: Set<string>): boolean {
  if (callsAny(body, VALIDATION_FNS)) return true;
  // math.clamp / math.min / math.max
  for (let i = 0; i < body.length; i++) {
    if (body[i].type === "name" && body[i].value === "math" && body[i + 1]?.value === "." &&
        ["clamp", "min", "max"].includes(body[i + 2]?.value ?? "")) return true;
  }
  // comparison involving a client arg, or an `if` whose condition names a client arg
  for (let i = 0; i < body.length; i++) {
    const t = body[i];
    if (t.type === "name" && clientArgs.has(t.value)) {
      const prev = body[i - 1];
      const next = body[i + 1];
      if ((prev && prev.type === "op" && COMPARISON.has(prev.value)) ||
          (next && next.type === "op" && COMPARISON.has(next.value))) return true;
    }
    if (t.type === "keyword" && t.value === "if") {
      // scan condition until `then`
      for (let j = i + 1; j < body.length && body[j].value !== "then"; j++) {
        if (body[j].type === "name" && clientArgs.has(body[j].value)) return true;
      }
    }
  }
  return false;
}

// A function call counts as a sensitive sink only when its name pairs an
// economy/stat verb with an economy/stat noun (GiveCash, AddCoins, SetMoney,
// AwardPoints, TakeDamage...) or is itself an inherently sensitive action
// (purchase, buy, teleport, promote...). This avoids flagging benign engine
// calls like SetAttribute, AddTag, or SetPrimaryPartCFrame.
const SINK_FN = /^((give|grant|award|add|set|increment|deduct|remove|reward|credit|pay|take|spend|charge|change|update)\w*(cash|coin|gold|money|currenc|credit|gem|point|token|buck|robux|xp|exp|level|stat|item|gift|reward|balance|wallet|score|wins?|kills?|health|hp|damage|dmg|speed|ammo|inventory)|purchase|buy|teleport|promote|setadmin|givetool|giveitem)/i;
const SINK_PROP = new Set(["WalkSpeed", "Health", "MaxHealth", "Position", "CFrame", "JumpPower", "HipHeight"]);
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "^=", "..="]);

export interface SinkHit { line: number; kind: string; }

/** Find state-mutating sinks in a body. */
export function findSinks(body: Token[]): SinkHit[] {
  const hits: SinkHit[] = [];
  for (let i = 0; i < body.length; i++) {
    const t = body[i];
    // `.Value =` style write
    if (t.value === "." && body[i + 1]?.value === "Value") {
      const op = body[i + 2];
      if (op && op.type === "op" && ASSIGN.has(op.value) && op.value !== "==") {
        hits.push({ line: body[i + 1].line, kind: ".Value assignment" });
      }
    }
    // `.WalkSpeed =` style property write
    if (t.value === "." && body[i + 1]?.type === "name" && SINK_PROP.has(body[i + 1].value)) {
      const op = body[i + 2];
      if (op && op.type === "op" && ASSIGN.has(op.value)) {
        hits.push({ line: body[i + 1].line, kind: `${body[i + 1].value} write` });
      }
    }
    // currency/state function call
    if (t.type === "name" && SINK_FN.test(t.value) && body[i + 1]?.value === "(") {
      hits.push({ line: t.line, kind: `${t.value}() call` });
    }
  }
  return hits;
}

const DEBOUNCE_WORDS = new Set([
  "debounce", "Debounce", "cooldown", "Cooldown", "cooldowns", "Cooldowns",
  "ratelimit", "rateLimit", "RateLimit", "lastFired", "lastCall", "lastRequest",
  "canFire", "throttle", "Throttle",
]);

export function hasDebounce(body: Token[]): boolean {
  if (referencesAny(body, DEBOUNCE_WORDS)) return true;
  for (let i = 0; i < body.length; i++) {
    const t = body[i];
    if (t.type === "name" && (t.value === "os" || t.value === "task") && body[i + 1]?.value === ".") {
      const m = body[i + 2]?.value;
      if (m === "clock" || m === "time" || m === "wait") return true;
    }
    if (t.type === "name" && t.value === "tick" && body[i + 1]?.value === "(") return true;
  }
  return false;
}

export const AUTHORITATIVE_ARG = /^(dmg|damage|hit|hp|health|cooldown|cd|distance|dist|speed|walkspeed|pos|position|cframe|score|kills?|gold|coins?|cash|money|amount|price|cost|qty|quantity|count|level|xp|exp|valid|isadmin|admin|owner)$/i;

export const CURRENCY = /^(leaderstats|cash|coins?|gold|money|currency|credits?|gems?|points?|tokens?|bucks|robux|xp|exp|level|stars?|wins?|kills?)$/i;
