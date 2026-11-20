import { codeTokens, lineText } from "../engine.js";
import type { CheckMeta, Finding, FileAnalysis, Token } from "../types.js";

/** Check 6 — backdoor / remote-code patterns common in free models. */
function run(a: FileAnalysis): Finding[] {
  const ct = codeTokens(a);
  const findings: Finding[] = [];

  const push = (checkId: string, title: string, severity: Finding["severity"], line: number, why: string, fix: string) => {
    findings.push({ checkId, title, severity, file: a.file.displayPath, line, snippet: lineText(a, line), why, fix });
  };

  for (let i = 0; i < ct.length; i++) {
    const t = ct[i];
    if (t.type !== "name") continue;

    // require(<number>) — loads a model/asset by id at runtime.
    if (t.value === "require" && ct[i + 1]?.value === "(") {
      // allow a leading '-' then a number
      let k = i + 2;
      if (ct[k]?.value === "-") k++;
      if (ct[k]?.type === "number") {
        push("backdoor-require-id", "require() of a numeric asset id (remote-code backdoor)", "critical", t.line,
          "require(<assetId>) pulls a module from the Roblox catalog at runtime and executes it. This is the classic free-model backdoor: the loaded asset can be swapped by its owner at any time to run arbitrary code in your game (steal data, grant themselves admin, destroy the place).",
          "Delete this. Never require() a bare numeric id you don't control. Vendor the code into your own source tree and require it by instance reference instead.");
      }
    }

    // loadstring(...) — executes arbitrary strings.
    if (t.value === "loadstring" && ct[i + 1]?.value === "(") {
      push("backdoor-loadstring", "loadstring() executes arbitrary code", "high", t.line,
        "loadstring compiles and runs a string as Lua at runtime. If any part of that string can be influenced (remote, HTTP, datastore, an obfuscated blob), it becomes arbitrary code execution. It's disabled by default for good reason and is a hallmark of backdoors.",
        "Remove loadstring. Replace dynamic code with explicit functions/dispatch tables. If you only enabled it to run a free model, that model is almost certainly backdoored — rip it out.");
    }

    // getfenv / setfenv — environment manipulation / obfuscation.
    if ((t.value === "getfenv" || t.value === "setfenv") && ct[i + 1]?.value === "(") {
      push("backdoor-getfenv", `${t.value}() environment manipulation`, "high", t.line,
        `${t.value} reads/rewrites a function's environment. Legitimate modern Luau almost never needs it; it's mainly used to hide behavior, defeat analysis, or sandbox-escape — a common ingredient in obfuscated backdoors.`,
        "Remove getfenv/setfenv and refactor to pass dependencies explicitly. If it came with a pasted script you didn't write, treat the whole script as suspect.");
    }

    // string.char( with many numeric args — byte-array obfuscation.
    if (t.value === "string" && ct[i + 1]?.value === "." && ct[i + 2]?.value === "char" && ct[i + 3]?.value === "(") {
      let nums = 0;
      for (let j = i + 4; j < ct.length && ct[j].value !== ")"; j++) if (ct[j].type === "number") nums++;
      if (nums >= 8) {
        push("backdoor-obfuscation", "Obfuscated payload via string.char(...) byte array", "high", t.line,
          `string.char() is being used with ${nums} numeric codes to assemble a string at runtime — a standard way to hide a URL, a loadstring payload, or a backdoor trigger from casual inspection.`,
          "Decode what this builds (print it in Studio). If it reconstructs code, a remote URL, or a require id, remove it. Legitimate text should be written as plain string literals.");
      }
    }
  }

  // Obfuscated string literals: many escape sequences or long hex/byte blobs.
  for (const tok of a.tokens as Token[]) {
    if (tok.type !== "string") continue;
    const v = tok.value;
    const escapes = (v.match(/\\x[0-9a-fA-F]{2}/g)?.length ?? 0) + (v.match(/\\\d{2,3}/g)?.length ?? 0);
    if (escapes >= 8) {
      findings.push({
        checkId: "backdoor-obfuscation", title: "Heavily escaped/obfuscated string literal", severity: "high",
        file: a.file.displayPath, line: tok.line, snippet: lineText(a, tok.line),
        why: `This string literal contains ${escapes} byte/hex escape sequences — a common way to hide a payload (URL, code, or trigger) from readers and scanners.`,
        fix: "Decode and inspect the string. If it hides code, a URL, or a require id, remove it. Store real text as readable literals.",
      });
      continue;
    }
    const inner = v.replace(/^['"`\[=]+/, "").replace(/['"`\]=]+$/, "");
    if (inner.length >= 120 && /^[0-9a-fA-F]+$/.test(inner)) {
      findings.push({
        checkId: "backdoor-obfuscation", title: "Long hex blob string literal", severity: "medium",
        file: a.file.displayPath, line: tok.line, snippet: `${lineText(a, tok.line).slice(0, 80)}…`,
        why: `A ${inner.length}-char hex blob is embedded as a string. Benign code rarely ships large hex literals; this often decodes to a hidden payload.`,
        fix: "Decode the blob and confirm what it is. Remove it if it reconstructs code or network/asset references.",
      });
    }
  }

  return findings;
}

export const backdoorsCheck: CheckMeta = { id: "backdoors", run };
