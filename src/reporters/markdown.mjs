function escapeMd(text) {
  return String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function formatMarkdownReport(report) {
  const { summary, stats, targetDir, scannedAt, findings, edition } = report;
  const lines = [
    `# AgentGuard (${edition.toUpperCase()}) Audit Report`,
    '',
    `- **Target**: \`${targetDir}\``,
    `- **Scanned At**: \`${scannedAt}\``,
    `- **Files Scanned**: ${stats.filesScanned} (${stats.filesSkipped} skipped)`,
    `- **Rules Evaluated**: ${stats.rulesEvaluated}`,
    `- **Overall Score**: **${summary.score}/100 (Grade ${summary.grade})**`,
    '',
    '## Severity Summary',
    '',
    '| Critical | High | Medium | Low | Total |',
    '| :---: | :---: | :---: | :---: | :---: |',
    `| ${summary.counts.critical} | ${summary.counts.high} | ${summary.counts.medium} | ${summary.counts.low} | ${summary.counts.total} |`,
    '',
    '## Dimension Breakdown',
    '',
    '| Dimension | Score | Grade | Findings |',
    '| :--- | :---: | :---: | :---: |'
  ];

  for (const [dim, info] of Object.entries(summary.dimensions)) {
    lines.push(`| ${dim} | ${info.score}/100 | ${info.grade} | ${info.findings} |`);
  }

  lines.push('', '## Findings', '');
  if (findings.length === 0) {
    lines.push('No findings detected.');
  } else {
    lines.push('| Severity | Rule | Location | Message | Remediation |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const f of findings) {
      lines.push(
        `| ${f.severity.toUpperCase()} | \`${f.ruleId}\` ${escapeMd(f.title)} | \`${escapeMd(f.file)}:${f.line}:${f.column}\` | ${escapeMd(f.snippet || f.description)} | ${escapeMd(f.remediation)} |`
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}
