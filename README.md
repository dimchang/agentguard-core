# AgentGuard Core (Open-Core · MIT)

**English** | [简体中文](./README_CN.md)

**Zero-dependency Node.js (`>=22.0.0`) local AI-coding security scanner & native `stdio` MCP server.**

Catch leaked API keys, shell/eval injection risks, missing `.gitignore` protections, and missing AI coding guardrails locally—with **zero third-party runtime dependencies (`"dependencies": {}`)**, **zero telemetry**, and **100% offline execution**.

---

## Why AgentGuard?

When coding rapidly with Cursor, Claude Code, Windsurf, or Cline, AI assistants can accidentally introduce hardcoded secrets, `child_process.exec` command injection, unpinned dependencies, or omit `.gitignore` / project guardrails.

- **Zero Supply-Chain Risk**: Built exclusively with Node.js built-in `node:*` modules (`package.json` has `"dependencies": {}`). No `npm install` required—inspect every line of code yourself.
- **100% Local & Private**: Your source code never leaves your machine.
- **Native `stdio` MCP Server**: Plug directly into Cursor, Claude Desktop, Windsurf, or any MCP client so your AI assistant can self-audit code before writing or committing it.
- **CI Gate Ready**: Exit non-zero automatically via `--fail-on critical|high|medium` in GitHub Actions or pre-commit hooks.

---

## Quickstart

Requires **Node.js `>=22.0.0`**. No `npm install` needed.

```bash
# 1. Clone the repository
git clone https://github.com/dimchang/agentguard-core.git
cd agentguard-core

# 2. Run built-in tests
npm test

# 3. Scan the current repository (or any local project path)
node src/cli.mjs scan .
node src/cli.mjs scan /path/to/your-project

# 4. Export Markdown or JSON reports & enforce a CI gate
node src/cli.mjs scan . --format md --out agentguard-report.md
node src/cli.mjs scan . --format json --fail-on high
```

---

## Included in Open-Core (10 Deterministic Rules)

| Rule ID | Category | Severity | What It Detects |
| :--- | :--- | :---: | :--- |
| `SEC-001` | Secrets | Critical | Literal OpenAI API key patterns |
| `SEC-002` | Secrets | Critical | Literal Anthropic Claude API key patterns |
| `SEC-003` | Secrets | Critical | GitHub PAT / OAuth token literals |
| `SEC-004` | Secrets | Critical | AWS IAM Access Key ID literals |
| `SEC-007` | Secrets | High | Hardcoded credential / secret string assignments |
| `INJ-001` | Security | High | Dynamic code execution via `eval` / `Function` constructor |
| `INJ-002` | Security | High | Shell command injection via interpolated `child_process.exec` / `execSync` |
| `REL-001` | Reliability | Medium | Unpinned `*` / `latest` / `x` versions in `package.json` |
| `REL-002` | Reliability | High | Missing `.gitignore` or missing `.env` / `node_modules/` ignores |
| `AI-001` | AI-Readiness | Medium | Missing AI guardrail files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules`) |

Every scan outputs a weighted **0–100 health score**, **A–F grade**, and exact `file:line:column` remediation advice.

---

## Native `stdio` MCP Server Setup

AgentGuard Core ships a standards-compliant **JSON-RPC 2.0 MCP Server over `stdio`**:
- Symmetrically auto-detects `NDJSON` and UTF-8 byte-counted `Content-Length` framing
- Strictly keeps `stdout` protocol-clean (notifications emit nothing; logs go to `stderr` only)
- Exposes **4 tools** (`scan_repo`, `audit_file_snippet`, `check_ci_gate`, `list_rules`), **2 resources** (`agentguard://rules/catalog`, `agentguard://templates/ci-gate`), and **2 prompt templates** (`security-review`, `ai-readiness-fix`)

Add this snippet to your **Cursor** (`.cursor/mcp.json`), **Claude Desktop** (`claude_desktop_config.json`), or **Windsurf** (`mcp_config.json`), replacing the path with your local clone:

```json
{
  "mcpServers": {
    "agentguard": {
      "command": "node",
      "args": [
        "/ABS/PATH/TO/agentguard-core/src/cli.mjs",
        "mcp"
      ]
    }
  }
}
```

---

## CLI Options

```text
Usage:
  node src/cli.mjs scan [dir] [options]
  node src/cli.mjs mcp

Options:
  --format <text|json|md>               Output format (default: text)
  --out <file>                          Write report output to file
  --fail-on <critical|high|medium|none> Exit 1 if findings >= severity (default: none)
  --ignore <csv>                        Comma-separated extra paths/dirs to ignore
  -h, --help                            Show help
  -v, --version                         Show version
```

---

## Open-Core vs. AgentGuard Pro

| Feature | AgentGuard Core (MIT) | AgentGuard Pro (Commercial) |
| :--- | :---: | :---: |
| Zero external runtime dependencies (`"dependencies": {}`) | Yes | Yes |
| Deterministic static audit rules | 10 core rules | **29 full rules** (Stripe/PEM/JWT/SQLi/XSS/TLS/Proto pollution/weak hash/AI-readiness) |
| Terminal, JSON & Markdown reports + CI gate | Yes | Yes |
| Native `stdio` MCP Server | 4 tools | **5 tools** (adds `generate_guardrails`) |
| **SARIF 2.1.0** export (GitHub Code Scanning / VS Code) | — | **Yes** |
| **Zero-CDN interactive HTML dashboard** + `serve-report` preview | — | **Yes** |
| **4-stack dynamic guardrail generator** (`.cursor/rules`, `AGENTS.md`, `CLAUDE.md`, CI, `.env.example`) | — | **Yes** (`node-backend`, `react-next-frontend`, `cli-mcp-tool`, `general-web`) |
| License | MIT | Personal & Team Commercial Source License |

### Upgrading to AgentGuard Pro
Need the full **29-rule catalog**, **SARIF 2.1.0**, **interactive HTML dashboard**, and **4-stack dynamic guardrail generator** for your team?
- Watch **GitHub Releases** or open a **GitHub Issue** for the direct Personal / Team Commercial License package.

---

## License

Released under the [MIT License](./LICENSE).
