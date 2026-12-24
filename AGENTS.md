# AGENTS.md — AgentGuard Open-Core Engineering Guardrails

## Runtime & Dependencies
- Runtime: Node.js `>=22.0.0` with ESM (`"type": "module"`).
- Strict zero external runtime dependencies (`"dependencies": {}`). Use `node:*` built-in modules only.
- Test command: `npm test` (`node --test tests`).

## Security & MCP Protocol Boundaries
- Never hardcode credentials, tokens, or private keys in source or test files. Construct test fixtures dynamically.
- Never write non-protocol logs to `stdout` inside `src/mcp/server.mjs`; send diagnostics to `stderr` only.
- Frame `Content-Length` MCP payloads strictly by UTF-8 `Buffer.byteLength`, never `string.length`.
- Do not emit `stdout` responses for JSON-RPC notifications lacking an `id`.
