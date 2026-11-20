import { codeTokens, lineText } from "../engine.js";
import type { CheckMeta, Finding, FileAnalysis } from "../types.js";

/** Check 4 — server calling RemoteFunction:InvokeClient (can hang the server). */
function run(a: FileAnalysis): Finding[] {
  if (a.file.context === "client") return [];
  const ct = codeTokens(a);
  const findings: Finding[] = [];
  for (let i = 0; i < ct.length; i++) {
    const t = ct[i];
    if (t.type === "name" && t.value === "InvokeClient" && ct[i + 1]?.value === "(") {
      findings.push({
        checkId: "server-invoke-client",
        title: "Server calls RemoteFunction:InvokeClient",
        severity: "medium",
        file: a.file.displayPath,
        line: t.line,
        snippet: lineText(a, t.line),
        why: "InvokeClient yields the server thread until the client replies. A malicious or disconnecting client can delay or never return, hanging the calling code — and the client can return any value, which the server then trusts. This is a known footgun.",
        fix: "Don't call InvokeClient from the server. Use RemoteEvent:FireClient for one-way notifications, and have the client send data back via its own RemoteEvent/RemoteFunction that the server validates. If you must round-trip, wrap it in a timeout and treat the response as untrusted.",
      });
    }
  }
  return findings;
}

export const invokeClientCheck: CheckMeta = { id: "invoke-client", run };
