import {
  codeTokens, findHandlers, slice, referencesAny, hasValidation, findSinks,
  hasDebounce, lineText, AUTHORITATIVE_ARG,
} from "../engine.js";
import type { CheckMeta, Finding, FileAnalysis } from "../types.js";

/**
 * Checks 1, 2, 3, 5 — all about server RemoteEvent/RemoteFunction handlers that
 * trust client-supplied arguments. The first handler parameter is the Player
 * (injected by Roblox); every other parameter is attacker-controlled.
 */
function run(a: FileAnalysis): Finding[] {
  // Only server/shared/unknown scripts define authoritative handlers worth checking.
  if (a.file.context === "client") return [];

  const ct = codeTokens(a);
  const handlers = findHandlers(ct);
  const findings: Finding[] = [];

  for (const h of handlers) {
    const clientArgs = h.params.slice(1).filter((p) => p !== "...");
    const argSet = new Set(clientArgs);
    const body = slice(ct, h.bodyStart, h.endIdx);
    const usesArg = clientArgs.length > 0 && referencesAny(body, argSet);
    const validated = clientArgs.length === 0 ? true : hasValidation(body, argSet);
    const sinks = findSinks(body);
    const debounced = hasDebounce(body);
    const trusted = clientArgs.filter((p) => AUTHORITATIVE_ARG.test(p));
    const remoteKind = h.kind === "event" ? "RemoteEvent.OnServerEvent" : "RemoteFunction.OnServerInvoke";

    let flaggedByOne = false;

    // Check 1 — sensitive state mutated from client args without validation.
    if (sinks.length > 0 && usesArg && !validated) {
      flaggedByOne = true;
      const sinkLine = sinks[0].line;
      findings.push({
        checkId: "remote-unvalidated-sink",
        title: "Remote handler mutates sensitive state from unvalidated client input",
        severity: "high",
        file: a.file.displayPath,
        line: sinkLine,
        snippet: lineText(a, sinkLine),
        why: `This ${remoteKind} handler changes game state (${sinks[0].kind}) using argument(s) sent by the client (${clientArgs.join(", ")}) with no type/range/ownership validation. An exploiter can call the remote directly with any values to grant currency, set stats, deal damage, teleport, or buy items for free.`,
        fix: "Treat every client argument as hostile. Validate type (e.g. typeof(x) == 'number'), bounds (x > 0 and x <= MAX), and authority (does this player own / can they afford this?) on the server before applying any change. Never derive currency/stat deltas from client-sent numbers.",
      });
    }

    // Check 5 — server trusts a client-reported authoritative value.
    if (trusted.length > 0 && !validated) {
      findings.push({
        checkId: "remote-trusts-client-value",
        title: "Server trusts a client-reported value it should compute itself",
        severity: "medium",
        file: a.file.displayPath,
        line: h.line,
        snippet: lineText(a, h.line),
        why: `This ${remoteKind} handler accepts client-controlled argument(s) named "${trusted.join(", ")}" that look authoritative (hit result, damage, cooldown, distance, price, admin flag, ...). The client can send anything, so trusting these lets an exploiter fake hits, zero out cooldowns, shrink distances, or claim admin.`,
        fix: "Compute these values on the server from server-held state (recompute distance from server positions, look up price from a server table, derive damage from the weapon definition, check admin from a server list). Use the client message only as an intent signal, never as the source of truth.",
      });
    }

    // Check 2 — general: client args used with no validation at all.
    if (!flaggedByOne && trusted.length === 0 && usesArg && !validated) {
      findings.push({
        checkId: "remote-no-validation",
        title: "Remote handler uses client arguments without type/range checks",
        severity: "medium",
        file: a.file.displayPath,
        line: h.line,
        snippet: lineText(a, h.line),
        why: `This ${remoteKind} handler consumes client argument(s) (${clientArgs.join(", ")}) without validating their type or range. Even if today's use looks harmless, missing checks invite crashes (nil/NaN), huge/negative numbers, or type confusion when the remote is fuzzed.`,
        fix: "Add explicit guards at the top of the handler: check each argument's type with typeof(), reject out-of-range numbers (negative, non-integer where integers are expected, absurdly large), and return early on anything unexpected.",
      });
    }

    // Check 3 — state-changing remote with no rate limiting / debounce.
    if (sinks.length > 0 && !debounced) {
      findings.push({
        checkId: "remote-no-debounce",
        title: "State-changing remote has no rate limiting / debounce",
        severity: "low",
        file: a.file.displayPath,
        line: h.line,
        snippet: lineText(a, h.line),
        why: `This ${remoteKind} handler changes state (${sinks[0].kind}) but has no visible per-player debounce or rate limit. An exploiter can fire it in a tight loop to spam the effect (mass currency, repeated purchases, action spam) or pressure the server.`,
        fix: "Track the last-handled time per player (os.clock()) or a per-player debounce table, and drop/queue calls that arrive faster than the action legitimately allows.",
      });
    }
  }

  return findings;
}

export const remotesCheck: CheckMeta = { id: "remotes", run };
