#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanRepository, exitCodeForFailOn } from './scanner/engine.mjs';
import { formatConsoleReport } from './reporters/console.mjs';
import { formatMarkdownReport } from './reporters/markdown.mjs';
import { formatSarifReport } from './reporters/sarif.mjs';
import { formatHtmlReport } from './reporters/html.mjs';
import { generateGuardrails } from './generators/guardrails.mjs';
import { startMcpServer } from './mcp/server.mjs';
import { startReportServer } from './server/report-server.mjs';

const VERSION = '1.0.0';
const EDITION = 'core';

function getHelpText() {
  return `AgentGuard (${EDITION.toUpperCase()}) v${VERSION} — Zero-dependency AI Coding Security Audit & MCP Workbench

Usage:
  agentguard scan [dir] [options]
  agentguard init-rules [dir] [--write]
  agentguard mcp
  agentguard serve-report [dir] [--port <port>]

Options:
  --format <text|json|md|sarif|html>   Output format for scan (default: text)
  --out <file>                         Write report output to file
  --fail-on <critical|high|medium|none> Exit 1 if findings >= severity (default: none)
  --ignore <csv>                       Comma-separated extra paths/dirs to ignore
  --edition <core|pro>                 Rule set tier to evaluate (default: ${EDITION})
  --write                              Persist generated guardrail files in init-rules
  --port <number>                      Port for serve-report (default: 4318; 0 = ephemeral)
  -h, --help                           Show this help message
  -v, --version                        Show version
`;
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      flags.help = true;
    } else if (token === '-v' || token === '--version') {
      flags.version = true;
    } else if (token === '--write') {
      flags.write = true;
    } else if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function renderReport(report, format) {
  switch (format) {
    case 'text':
    case 'console':
      return formatConsoleReport(report);
    case 'json':
      return `${JSON.stringify(report, null, 2)}\n`;
    case 'md':
    case 'markdown':
      return formatMarkdownReport(report);
    case 'sarif':
      return formatSarifReport(report);
    case 'html':
      return formatHtmlReport(report);
    default:
      throw new Error(`Unsupported report format: ${format}`);
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseArgs(argv);

  if (flags.help || positionals.length === 0) {
    process.stdout.write(getHelpText());
    return 0;
  }

  if (flags.version) {
    process.stdout.write(`agentguard v${VERSION} (${EDITION})\n`);
    return 0;
  }

  const command = positionals[0];

  if (command === 'scan') {
    const targetDir = positionals[1] || '.';
    const format = String(flags.format || 'text').toLowerCase();
    const edition = flags.edition === 'core' ? 'core' : EDITION;
    const failOn = String(flags['fail-on'] || 'none').toLowerCase();

    const report = scanRepository(targetDir, {
      edition,
      ignore: flags.ignore
    });

    let rendered;
    try {
      rendered = renderReport(report, format);
    } catch (err) {
      if (err && err.code === 'PRO_FEATURE_REQUIRED') {
        process.stderr.write(`${err.message}\n`);
        return 2;
      }
      throw err;
    }

    if (flags.out) {
      const outPath = path.resolve(String(flags.out));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, rendered, 'utf8');
      process.stdout.write(
        `Report written to ${outPath} (Score: ${report.summary.score}/100, Grade ${report.summary.grade})\n`
      );
    } else {
      process.stdout.write(rendered);
    }

    return exitCodeForFailOn(report, failOn);
  }

  if (command === 'init-rules') {
    const targetDir = positionals[1] || '.';
    let result;
    try {
      result = generateGuardrails(targetDir, { write: Boolean(flags.write) });
    } catch (err) {
      if (err && err.code === 'PRO_FEATURE_REQUIRED') {
        process.stderr.write(`${err.message}\n`);
        return 2;
      }
      throw err;
    }

    process.stdout.write(`Detected stack profile: ${result.profile} (${result.profileLabel})\n`);
    for (const file of result.files) {
      const action = file.written ? 'WROTE' : 'PREVIEW';
      process.stdout.write(`  [${action}] ${file.path}\n`);
    }
    if (!flags.write) {
      process.stdout.write('Run with --write to persist generated guardrails to disk.\n');
    }
    return 0;
  }

  if (command === 'mcp') {
    startMcpServer();
    return null; // Keep process alive reading stdin
  }

  if (command === 'serve-report') {
    const targetDir = positionals[1] || '.';
    const port = flags.port !== undefined ? Number(flags.port) : 4318;
    let instance;
    try {
      instance = await startReportServer({
        targetDir,
        port: Number.isFinite(port) ? port : 4318,
        edition: flags.edition === 'core' ? 'core' : EDITION
      });
    } catch (err) {
      if (err && err.code === 'PRO_FEATURE_REQUIRED') {
        process.stderr.write(`${err.message}\n`);
        return 2;
      }
      throw err;
    }
    process.stdout.write(
      `AgentGuard Report Server listening at ${instance.url} (Score: ${instance.report.summary.score}/100, Grade ${instance.report.summary.grade})\n`
    );
    return null;
  }

  process.stderr.write(`Unknown command: ${command}\n\n${getHelpText()}`);
  return 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().then((code) => {
    if (typeof code === 'number') {
      process.exitCode = code;
    }
  }).catch((err) => {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
