const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  magenta: '\x1b[35m'
};

function colorize(text, code, useColor) {
  return useColor ? `${code}${text}${ANSI.reset}` : text;
}

function severityBadge(sev, useColor) {
  const upper = sev.toUpperCase().padEnd(8, ' ');
  if (!useColor) return `[${upper.trim()}]`;
  if (sev === 'critical') return colorize(`[${upper.trim()}]`, `${ANSI.bold}${ANSI.red}`, true);
  if (sev === 'high') return colorize(`[${upper.trim()}]`, ANSI.red, true);
  if (sev === 'medium') return colorize(`[${upper.trim()}]`, ANSI.yellow, true);
  return colorize(`[${upper.trim()}]`, ANSI.cyan, true);
}

export function formatConsoleReport(report, { color = process.stdout?.isTTY } = {}) {
  const lines = [];
  const { summary, stats, targetDir, findings, edition } = report;

  lines.push(colorize(`=== AgentGuard (${edition.toUpperCase()}) Security & AI-Readiness Audit ===`, ANSI.bold, color));
  lines.push(`Target : ${targetDir}`);
  lines.push(`Files  : ${stats.filesScanned} scanned (${stats.filesSkipped} skipped) | Rules: ${stats.rulesEvaluated}`);

  const gradeColor = summary.grade === 'A' ? ANSI.green : summary.grade === 'B' ? ANSI.cyan : summary.grade === 'C' ? ANSI.yellow : ANSI.red;
  lines.push(
    `Score  : ${colorize(`${summary.score}/100 (Grade ${summary.grade})`, `${ANSI.bold}${gradeColor}`, color)} | ` +
    `Critical: ${summary.counts.critical}, High: ${summary.counts.high}, Medium: ${summary.counts.medium}, Low: ${summary.counts.low}`
  );
  lines.push('');

  lines.push(colorize('Dimension Breakdown:', ANSI.bold, color));
  for (const [dim, info] of Object.entries(summary.dimensions)) {
    lines.push(`  - ${dim.padEnd(13, ' ')}: ${String(info.score).padStart(3, ' ')}/100 (Grade ${info.grade}, ${info.findings} findings)`);
  }
  lines.push('');

  if (findings.length === 0) {
    lines.push(colorize('No issues detected. Repository passes all evaluated checks.', ANSI.green, color));
  } else {
    lines.push(colorize(`Findings (${findings.length}):`, ANSI.bold, color));
    for (const f of findings) {
      lines.push(`  ${severityBadge(f.severity, color)} ${f.ruleId} ${f.title}`);
      lines.push(`    Location : ${f.file}:${f.line}:${f.column}`);
      if (f.snippet) {
        lines.push(`    Evidence : ${f.snippet}`);
      }
      lines.push(`    Fix      : ${f.remediation}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
