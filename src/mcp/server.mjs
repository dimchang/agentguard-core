import { scanRepository, auditSnippet, exitCodeForFailOn } from '../scanner/engine.mjs';
import { listRuleSummaries } from '../rules/catalog.mjs';
import { generateGuardrails } from '../generators/guardrails.mjs';
import { formatMarkdownReport } from '../reporters/markdown.mjs';

const SERVER_INFO = Object.freeze({
  name: 'agentguard-mcp',
  version: '1.0.0'
});

const SUPPORTED_PROTOCOL_VERSION = '2024-11-05';

const IS_PRO_EDITION = !Boolean(generateGuardrails && generateGuardrails.isProStub);

const TOOLS = [
  {
    name: 'scan_repo',
    description: 'Scan a local repository directory for secrets, security vulnerabilities, supply-chain risks, and AI-readiness gaps.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Path to the repository directory to scan.' },
        edition: { type: 'string', enum: ['pro', 'core'], default: 'pro' }
      },
      required: ['targetDir']
    }
  },
  {
    name: 'audit_file_snippet',
    description: 'Audit an in-memory code snippet against AgentGuard deterministic rules before writing it to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Source code snippet to audit.' },
        filename: { type: 'string', description: 'Virtual filename (e.g. src/api.ts) to select language rules.', default: 'snippet.js' },
        edition: { type: 'string', enum: ['pro', 'core'], default: 'pro' }
      },
      required: ['code']
    }
  },
  {
    name: 'generate_guardrails',
    description: 'Inspect repository stack (node-backend, react-next-frontend, cli-mcp-tool, general-web) and generate tailored .cursor/rules, AGENTS.md, CLAUDE.md, CI workflow, and .env.example.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Path to target project root.' },
        write: { type: 'boolean', description: 'Write generated files to disk when true.', default: false }
      },
      required: ['targetDir']
    }
  },
  {
    name: 'check_ci_gate',
    description: 'Evaluate whether a repository passes an AgentGuard CI severity threshold (critical, high, medium, none).',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Path to repository root.' },
        failOn: { type: 'string', enum: ['critical', 'high', 'medium', 'none'], default: 'high' }
      },
      required: ['targetDir']
    }
  },
  {
    name: 'list_rules',
    description: 'List deterministic AgentGuard audit rules, severities, categories, and remediation advice.',
    inputSchema: {
      type: 'object',
      properties: {
        edition: { type: 'string', enum: ['pro', 'core'], default: 'pro' },
        category: { type: 'string', enum: ['secrets', 'security', 'reliability', 'ai-readiness'] }
      }
    }
  }
];

const RESOURCES = [
  {
    uri: 'agentguard://rules/catalog',
    name: 'AgentGuard Rule Catalog',
    description: 'Complete JSON catalog of deterministic security, reliability, and AI-readiness audit rules.',
    mimeType: 'application/json'
  },
  {
    uri: 'agentguard://templates/ci-gate',
    name: 'AgentGuard GitHub Actions CI Gate Template',
    description: 'Zero-dependency Node.js CI workflow template for automated PR gating.',
    mimeType: 'text/yaml'
  }
];

const PROMPTS = [
  {
    name: 'security-review',
    description: 'Structured AI code security & secrets review checklist powered by AgentGuard.',
    arguments: [
      { name: 'targetDir', description: 'Repository directory to inspect', required: true }
    ]
  },
  {
    name: 'ai-readiness-fix',
    description: 'Guided plan to elevate a repository to Grade A AI-readiness.',
    arguments: [
      { name: 'targetDir', description: 'Repository directory to upgrade', required: true }
    ]
  }
];

function toolTextResult(data, isError = false) {
  return {
    isError,
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      }
    ]
  };
}

function handleToolCall(name, args = {}) {
  switch (name) {
    case 'scan_repo': {
      const report = scanRepository(args.targetDir || '.', {
        edition: args.edition === 'core' ? 'core' : 'pro'
      });
      return toolTextResult({
        summary: report.summary,
        stats: report.stats,
        findings: report.findings,
        markdownPreview: formatMarkdownReport(report)
      });
    }
    case 'audit_file_snippet': {
      const result = auditSnippet({
        code: args.code || '',
        filename: args.filename || 'snippet.js',
        edition: args.edition === 'core' ? 'core' : 'pro'
      });
      return toolTextResult(result);
    }
    case 'generate_guardrails': {
      try {
        const res = generateGuardrails(args.targetDir || '.', {
          write: Boolean(args.write)
        });
        return toolTextResult(res);
      } catch (err) {
        if (err && err.code === 'PRO_FEATURE_REQUIRED') {
          return toolTextResult({ upgradeRequired: true, message: err.message }, true);
        }
        throw err;
      }
    }
    case 'check_ci_gate': {
      const failOn = args.failOn || 'high';
      const report = scanRepository(args.targetDir || '.', { edition: 'pro' });
      const exitCode = exitCodeForFailOn(report, failOn);
      return toolTextResult({
        passed: exitCode === 0,
        exitCode,
        failOn,
        score: report.summary.score,
        grade: report.summary.grade,
        counts: report.summary.counts
      });
    }
    case 'list_rules': {
      const all = listRuleSummaries({ edition: args.edition === 'core' ? 'core' : 'pro' });
      const filtered = args.category ? all.filter((r) => r.category === args.category) : all;
      return toolTextResult({ total: filtered.length, rules: filtered });
    }
    default:
      return toolTextResult({ error: `Unknown tool: ${name}` }, true);
  }
}

function handleResourceRead(uri) {
  if (uri === 'agentguard://rules/catalog') {
    const rules = listRuleSummaries({ edition: 'pro' });
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify({ total: rules.length, rules }, null, 2)
        }
      ]
    };
  }
  if (uri === 'agentguard://templates/ci-gate') {
    const yaml = [
      'name: AgentGuard CI Gate',
      'on: [push, pull_request]',
      'jobs:',
      '  audit:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '      - uses: actions/setup-node@v4',
      "        with: { node-version: '22' }",
      '      - run: npx --no-install agentguard scan . --fail-on high'
    ].join('\n');
    return {
      contents: [
        {
          uri,
          mimeType: 'text/yaml',
          text: yaml
        }
      ]
    };
  }
  throw new Error(`Resource not found: ${uri}`);
}

function handlePromptGet(name, args = {}) {
  const targetDir = args.targetDir || '.';
  if (name === 'security-review') {
    return {
      description: 'Run AgentGuard security audit and remediate critical/high findings.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Run scan_repo on "${targetDir}". Prioritize critical secret exposures and high injection risks first, explain each root cause using file:line:column, and verify fixes with audit_file_snippet and check_ci_gate.`
          }
        }
      ]
    };
  }
  if (name === 'ai-readiness-fix') {
    return {
      description: 'Elevate repository AI-readiness score to Grade A.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Inspect "${targetDir}" with scan_repo and generate_guardrails. Ensure .gitignore, AGENTS.md, CLAUDE.md, .cursor/rules/agentguard.mdc, automated tests, and .env.example are present and passing check_ci_gate.`
          }
        }
      ]
    };
  }
  throw new Error(`Prompt not found: ${name}`);
}

export function createMcpDispatcher({ log = () => {} } = {}) {
  let initialized = false;

  return function dispatch(message) {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') {
      const hasId = message && Object.prototype.hasOwnProperty.call(message, 'id') && message.id !== undefined;
      if (!hasId) return null;
      return {
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32600, message: 'Invalid Request' }
      };
    }

    const hasId = Object.prototype.hasOwnProperty.call(message, 'id') && message.id !== undefined;
    const { id, method, params } = message;

    // Notifications carry no id and MUST NOT produce any stdout response
    if (!hasId) {
      if (method === 'notifications/initialized') {
        initialized = true;
        log('Client sent notifications/initialized');
      } else {
        log(`Ignored notification: ${method || 'unknown'}`);
      }
      return null;
    }

    try {
      switch (method) {
        case 'initialize': {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: params?.protocolVersion || SUPPORTED_PROTOCOL_VERSION,
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false },
                prompts: { listChanged: false }
              },
              serverInfo: SERVER_INFO
            }
          };
        }
        case 'ping':
          return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list': {
          const activeTools = IS_PRO_EDITION
            ? TOOLS
            : TOOLS.filter((t) => t.name !== 'generate_guardrails');
          return { jsonrpc: '2.0', id, result: { tools: activeTools } };
        }
        case 'tools/call': {
          const toolName = params?.name;
          const toolArgs = params?.arguments || {};
          return { jsonrpc: '2.0', id, result: handleToolCall(toolName, toolArgs) };
        }
        case 'resources/list':
          return { jsonrpc: '2.0', id, result: { resources: RESOURCES } };
        case 'resources/read':
          return { jsonrpc: '2.0', id, result: handleResourceRead(params?.uri) };
        case 'prompts/list':
          return { jsonrpc: '2.0', id, result: { prompts: PROMPTS } };
        case 'prompts/get':
          return { jsonrpc: '2.0', id, result: handlePromptGet(params?.name, params?.arguments) };
        default:
          return {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32601,
              message: `Method not found: ${method} (initialized=${initialized})`
            }
          };
      }
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : String(err)
        }
      };
    }
  };
}

export function startMcpServer({
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr
} = {}) {
  const log = (msg) => {
    try {
      stderr.write(`[agentguard-mcp] ${msg}\n`);
    } catch {
      // ignore stderr write failure
    }
  };

  const dispatch = createMcpDispatcher({ log });
  let buffer = Buffer.alloc(0);
  let framingMode = null; // 'ndjson' | 'content-length' (locked symmetrically on first frame)

  function writeFrame(payloadObj) {
    if (!payloadObj) return;
    const json = JSON.stringify(payloadObj);
    const activeMode = framingMode || 'ndjson';
    if (activeMode === 'content-length') {
      const byteLength = Buffer.byteLength(json, 'utf8');
      stdout.write(`Content-Length: ${byteLength}\r\n\r\n${json}`, 'utf8');
    } else {
      stdout.write(`${json}\n`, 'utf8');
    }
  }

  function processJsonText(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      log(`JSON parse error: ${err.message}`);
      writeFrame({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' }
      });
      return;
    }

    if (Array.isArray(parsed)) {
      const replies = [];
      for (const item of parsed) {
        const res = dispatch(item);
        if (res) replies.push(res);
      }
      if (replies.length > 0) writeFrame(replies);
      return;
    }

    const res = dispatch(parsed);
    if (res) writeFrame(res);
  }

  function trimLeadingNewlines() {
    let offset = 0;
    while (offset < buffer.length && (buffer[offset] === 0x0d || buffer[offset] === 0x0a)) {
      offset += 1;
    }
    if (offset > 0) buffer = buffer.subarray(offset);
  }

  function drainBuffer() {
    while (buffer.length > 0) {
      trimLeadingNewlines();
      if (buffer.length === 0) break;

      const peek = buffer.subarray(0, Math.min(buffer.length, 48)).toString('utf8').toLowerCase();
      const trimmedPeek = peek.trimStart();
      const looksLikeHeader =
        !trimmedPeek.startsWith('{') &&
        !trimmedPeek.startsWith('[') &&
        (
          trimmedPeek.startsWith('content-length') ||
          trimmedPeek.startsWith('content-type') ||
          'content-length:'.startsWith(trimmedPeek) ||
          'content-type:'.startsWith(trimmedPeek)
        );

      if (looksLikeHeader) {
        const crlfIdx = buffer.indexOf('\r\n\r\n');
        const lfIdx = buffer.indexOf('\n\n');
        let sepIdx = -1;
        let sepLen = 0;
        if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx <= lfIdx)) {
          sepIdx = crlfIdx;
          sepLen = 4;
        } else if (lfIdx !== -1) {
          sepIdx = lfIdx;
          sepLen = 2;
        }

        if (sepIdx === -1) {
          // Wait for complete header block
          break;
        }

        const headerText = buffer.subarray(0, sepIdx).toString('utf8');
        const clMatch = /^content-length:\s*(\d+)/im.exec(headerText);
        if (!clMatch) {
          log(`Invalid Content-Length header block: ${headerText}`);
          buffer = buffer.subarray(sepIdx + sepLen);
          continue;
        }

        const contentLength = Number.parseInt(clMatch[1], 10);
        const bodyStart = sepIdx + sepLen;
        if (buffer.length < bodyStart + contentLength) {
          // Wait for full UTF-8 byte payload
          break;
        }

        if (!framingMode) framingMode = 'content-length';
        const bodyBuf = buffer.subarray(bodyStart, bodyStart + contentLength);
        buffer = buffer.subarray(bodyStart + contentLength);
        processJsonText(bodyBuf.toString('utf8'));
      } else {
        const nlIdx = buffer.indexOf(0x0a);
        if (nlIdx === -1) {
          // Wait for newline terminator in NDJSON mode
          break;
        }

        const lineBuf = buffer.subarray(0, nlIdx);
        buffer = buffer.subarray(nlIdx + 1);
        const lineText = lineBuf.toString('utf8').trim();
        if (!lineText) continue;

        if (!framingMode) framingMode = 'ndjson';
        processJsonText(lineText);
      }
    }
  }

  stdin.on('data', (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
    buffer = Buffer.concat([buffer, buf]);
    drainBuffer();
  });

  stdin.on('end', () => {
    // Handle trailing NDJSON line without final newline if valid JSON
    const leftover = buffer.toString('utf8').trim();
    if (leftover && leftover.startsWith('{')) {
      if (!framingMode) framingMode = 'ndjson';
      processJsonText(leftover);
    }
    log('stdin closed');
  });

  log('AgentGuard MCP stdio server ready');
  return {
    getFramingMode: () => framingMode || 'ndjson'
  };
}
