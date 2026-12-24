# CLAUDE.md — Claude Code / AI Assistant Instructions

Read `AGENTS.md` before making changes.

## Project Architecture
- `src/rules/core-rules.mjs` & `src/rules/catalog.mjs`: 10 deterministic Open-Core static audit rules.
- `src/scanner/engine.mjs`: Recursive directory scanner, `.gitignore` matcher, 0–100 weighted scoring, and `file:line:column` findings.
- `src/reporters/`: Console and Markdown report renderers (plus Pro upgrade notices for HTML/SARIF).
- `src/mcp/server.mjs`: Symmetric `stdio` JSON-RPC 2.0 MCP server (NDJSON & `Content-Length`).
- `src/cli.mjs`: CLI entrypoint (`scan`, `mcp`, `--help`, `--version`).

## Verification Commands
- `npm test`
- `node src/cli.mjs scan . --fail-on high`
