import { codeTokens, lineText, CURRENCY } from "../engine.js";
import type { CheckMeta, Finding, FileAnalysis } from "../types.js";

const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%="]);

/**
 * Check 7 — client (LocalScript) code trying to write leaderstats/currency.
 * The server never trusts client-set values, so this is both ineffective and a
 * strong signal that game logic wrongly lives on the client.
 */
function run(a: FileAnalysis): Finding[] {
  if (a.file.context !== "client") return [];
  const ct = codeTokens(a);
  const findings: Finding[] = [];

  for (let i = 0; i < ct.length; i++) {
    // pattern: `.Value <assign>`
    if (ct[i].value === "." && ct[i + 1]?.value === "Value") {
      const op = ct[i + 2];
      if (!op || op.type !== "op" || !ASSIGN.has(op.value)) continue;
      // look back a few tokens for a currency/leaderstats member in the chain
      let currencyName: string | null = null;
      for (let k = i - 1; k >= 0 && k >= i - 7; k--) {
        const tk = ct[k];
        if (tk.type === "name" && CURRENCY.test(tk.value)) { currencyName = tk.value; break; }
        // stop if we leave the member-access chain
        if (tk.type === "op" && tk.value !== "." && tk.value !== ":" && tk.value !== "]" && tk.value !== "[") break;
      }
      if (currencyName) {
        findings.push({
          checkId: "client-writes-currency",
          title: "Client script writes to leaderstats/currency",
          severity: "high",
          file: a.file.displayPath,
          line: ct[i + 1].line,
          snippet: lineText(a, ct[i + 1].line),
          why: `This LocalScript assigns to a currency/stat Value ("${currencyName}"). Client-side writes to leaderstats do not replicate to the server, so either this does nothing (and hides a bug), or real currency logic is running on the client where exploiters fully control it.`,
          fix: "Move all currency/stat mutation to the server. The client should only request changes via a validated RemoteEvent; the server owns and writes leaderstats.",
        });
      }
    }
  }
  return findings;
}

export const clientWritesCheck: CheckMeta = { id: "client-writes", run };
