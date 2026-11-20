# rbxguard

A defensive CLI that scans a Roblox **Rojo** project you own and reports
security issues an exploiter could abuse — then tells you, in plain English,
why each one matters and how to fix it. Static analysis only; it never connects
to Roblox, runs your code, or touches the network.

```
rbxguard <path-to-rojo-project>
```

## What it checks

Each finding carries a **severity**, **file:line**, **why it matters**, and a
**how to fix**. Checks are scoped by where a script runs (server vs. client),
inferred from the Rojo tree and `.server.lua` / `.client.lua` suffixes.

| # | Check | Severity | What it catches |
|---|-------|----------|-----------------|
| 1 | `remote-unvalidated-sink` | high | `OnServerEvent` / `OnServerInvoke` handler that changes currency, stats, damage, position, or inventory using **client-sent args with no validation**. |
| 2 | `remote-no-validation` | medium | Remote handler uses client args with **no type/range checks** at all. |
| 3 | `remote-no-debounce` | low | A state-changing remote with **no rate limit / debounce** (spammable). |
| 4 | `server-invoke-client` | medium | Server calls `RemoteFunction:InvokeClient` (can **hang the server**, and the client's reply is trusted). |
| 5 | `remote-trusts-client-value` | medium | Server trusts a **client-reported** authoritative value (hit, damage, cooldown, distance, price, admin flag) instead of computing it. |
| 6 | `backdoor-*` | critical/high | Free-model backdoor patterns: `require(<number>)`, `loadstring`, `getfenv`/`setfenv`, and obfuscated strings / `string.char` byte arrays. |
| 7 | `client-writes-currency` | high | A **LocalScript** writing to `leaderstats`/currency — ineffective and a sign of client-side authority. |

## Install & build

Requires Node 20+.

```bash
npm install
npm run build
npm test        # runs the check suite against the fixtures
```

Then run it (without a global install):

```bash
node dist/src/cli.js <path-to-rojo-project>
# or, after `npm link` / global install:
rbxguard <path-to-rojo-project>
```

## Usage

```
rbxguard <path> [options]

  <path>   a Rojo project dir (with default.project.json), a *.project.json
           file, a plain folder of scripts, or a single .lua/.luau file.

  --out <file>   HTML report path (default: ./report.html)
  --no-html      skip the HTML report
  --json         print findings as JSON to stdout
  --ci           exit non-zero if any high/critical findings exist
  -h, --help     help
```

It prints a colored terminal summary and writes a self-contained **`report.html`**
(findings grouped by severity, each with a plain-English fix; works in light and
dark mode, no external assets).

## How it reads your project

Given a Rojo project, rbxguard parses `default.project.json`, walks every
`$path` mapping, and collects the `.lua`/`.luau` files it maps — recording each
file's Roblox instance path so it knows what's server vs. client. If there's no
project file, it falls back to walking the folder for scripts and infers context
from path segments and filename suffixes.

## On the parser (honest note)

The spec suggested a full Luau parser (e.g. full-moon via a wasm binding). To
keep rbxguard dependency-light and avoid a native-build/wasm toolchain, it uses
a **purpose-built Luau-aware lexer** instead of a full AST: it tokenizes the
source, blanks out comments and string bodies (so patterns never match inside
them), and tracks block/handler scopes well enough for these structural checks.
This is the "careful pattern matching" fallback the spec allows. It handles Luau
syntax (type annotations, compound assignment, backtick strings, numeric
separators). Swapping in a real AST (full-moon / tree-sitter-luau) is a clean
future upgrade and would improve dataflow-based checks.

## Triage & limitations

- **Findings are signals, not proven exploits.** Static analysis flags risky
  *shapes*; confirm each in Studio before changing code. Expect some false
  positives (the checks favor catching real issues) and triage them.
- Validation/authority detection is heuristic: it recognizes `typeof`/`type`,
  `assert`, `tonumber`, `math.clamp/min/max`, range comparisons, and `if`
  guards that reference a client argument. Validation done in a helper function
  far from the handler may not be seen — verify before dismissing.
- **Absence of findings is not proof of safety.** rbxguard does not model data
  flow across files, understand your ModuleScripts' semantics, or replace a
  manual review of your remotes.

## Project layout

```
src/
  cli.ts            # argument parsing + entry
  scan.ts           # orchestration
  project.ts        # Rojo default.project.json loading + context inference
  lexer.ts          # Luau-aware tokenizer + comment/string masking
  engine.ts         # handler extraction + shared detectors
  checks/           # one module per check group (1-3&5, 4, 6, 7)
  report/           # terminal + html renderers
test/
  fixtures/vulnerable/   # each triggers a specific check
  fixtures/safe/         # must stay quiet
  scanner.test.ts        # proves each check fires on bad code, not on good
```

MIT licensed. Defensive use only.
