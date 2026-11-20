import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { scanFile } from "../src/scan.js";
import { inferContext } from "../src/project.js";
import { renderHtml } from "../src/report/html.js";
import { scan } from "../src/scan.js";
import type { Finding, SourceFile } from "../src/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(here, "../../test/fixtures");

function loadFixture(rel: string): SourceFile {
  const abs = path.join(FIX, rel);
  const base = path.basename(abs);
  return {
    absPath: abs,
    displayPath: base,
    text: fs.readFileSync(abs, "utf8"),
    context: inferContext("", base),
  };
}

function ids(findings: Finding[]): Set<string> {
  return new Set(findings.map((f) => f.checkId));
}

const EXPECTED: Record<string, string[]> = {
  "vulnerable/remote_unvalidated_sink.server.lua": ["remote-unvalidated-sink", "remote-no-debounce"],
  "vulnerable/remote_no_validation.server.lua": ["remote-no-validation"],
  "vulnerable/remote_trusts_client.server.lua": ["remote-trusts-client-value"],
  "vulnerable/invoke_client.server.lua": ["server-invoke-client"],
  "vulnerable/backdoors.server.lua": ["backdoor-require-id", "backdoor-loadstring", "backdoor-getfenv", "backdoor-obfuscation"],
  "vulnerable/client_writes.client.lua": ["client-writes-currency"],
};

for (const [rel, expectedIds] of Object.entries(EXPECTED)) {
  test(`fires expected checks on ${rel}`, () => {
    const findings = scanFile(loadFixture(rel));
    const got = ids(findings);
    for (const id of expectedIds) {
      assert.ok(got.has(id), `expected check "${id}" to fire on ${rel}; got [${[...got].join(", ")}]`);
    }
  });
}

test("remote_no_validation does NOT over-escalate to the high sink finding", () => {
  const got = ids(scanFile(loadFixture("vulnerable/remote_no_validation.server.lua")));
  assert.ok(!got.has("remote-unvalidated-sink"), "should not report a sink finding when there is no sink");
});

const SAFE = [
  "safe/safe_remote.server.lua",
  "safe/safe_client.client.lua",
  "safe/safe_module.lua",
];

for (const rel of SAFE) {
  test(`no findings on safe fixture ${rel}`, () => {
    const findings = scanFile(loadFixture(rel));
    assert.equal(findings.length, 0, `expected 0 findings on ${rel}, got: ${findings.map((f) => f.checkId + "@" + f.line).join(", ")}`);
  });
}

test("comments and strings do not trigger false positives", () => {
  const file: SourceFile = {
    absPath: "/virtual/strings.server.lua",
    displayPath: "strings.server.lua",
    text: [
      '-- this mentions loadstring and require(123456) and getfenv in a comment',
      'local doc = "call loadstring or require(999999) here"',
      'local ok = "leaderstats.Cash.Value = 1 is just text"',
      'print(doc, ok)',
    ].join("\n"),
    context: "server",
  };
  const findings = scanFile(file);
  assert.equal(findings.length, 0, `strings/comments should be inert, got: ${findings.map((f) => f.checkId).join(", ")}`);
});

test("renderHtml produces a self-contained document without throwing", () => {
  const result = scan(FIX);
  const html = renderHtml(result);
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /rbxguard report/);
  assert.ok(result.findings.length > 0, "fixture tree should yield findings");
});
