import path from 'node:path';

export function rx(parts, flags = '') {
  return new RegExp(parts.join(''), flags);
}

export const CODE_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts',
  '.py', '.rb', '.go', '.rs', '.java', '.php', '.sh', '.bash',
  '.zsh', '.ps1', '.sql', '.html', '.htm', '.vue', '.svelte'
]);

export const TEXT_CONFIG_EXTENSIONS = new Set([
  ...CODE_EXTENSIONS,
  '.json', '.yml', '.yaml', '.toml', '.ini', '.conf', '.env', '.md', '.txt'
]);

export const PLACEHOLDER_RE = rx([
  '(?:your_|example|sample|placeholder|changeme|replace_me|dummy|mock_|fake_|test_key|',
  'process\\.env|import\\.meta\\.env|<[A-Z0-9_]+>|\\$\\{)'
], 'i');

export function findLineContaining(text, needle) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes(needle)) return i + 1;
  }
  return 1;
}

export const CORE_RULES = [
  {
    id: 'SEC-001',
    title: 'OpenAI API Key Exposure',
    category: 'secrets',
    severity: 'critical',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-798',
    extensions: TEXT_CONFIG_EXTENSIONS,
    pattern: rx(['\\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\\b']),
    description: 'Detected a literal OpenAI API key pattern in repository files.',
    remediation: 'Revoke the key immediately in the OpenAI dashboard and load it via process.env.OPENAI_API_KEY.'
  },
  {
    id: 'SEC-002',
    title: 'Anthropic API Key Exposure',
    category: 'secrets',
    severity: 'critical',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-798',
    extensions: TEXT_CONFIG_EXTENSIONS,
    pattern: rx(['\\bsk-ant-(?:api\\d{2}-)?[A-Za-z0-9_-]{20,}\\b']),
    description: 'Detected a literal Anthropic Claude API key pattern.',
    remediation: 'Rotate the Anthropic API key and inject it via environment variables.'
  },
  {
    id: 'SEC-003',
    title: 'GitHub Token Exposure',
    category: 'secrets',
    severity: 'critical',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-798',
    extensions: TEXT_CONFIG_EXTENSIONS,
    pattern: rx(['\\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\\b|\\bgithub_pat_[A-Za-z0-9_]{22,}\\b']),
    description: 'Detected a GitHub personal access or OAuth token literal.',
    remediation: 'Revoke the token in GitHub Developer Settings and use GITHUB_TOKEN secrets in CI.'
  },
  {
    id: 'SEC-004',
    title: 'AWS Access Key ID Exposure',
    category: 'secrets',
    severity: 'critical',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-798',
    extensions: TEXT_CONFIG_EXTENSIONS,
    pattern: rx(['\\b(?:AK', 'IA|AS', 'IA)[0-9A-Z]{16}\\b']),
    description: 'Detected an AWS IAM Access Key ID literal.',
    remediation: 'Deactivate the IAM access key and use IAM roles or AWS SSO credentials.'
  },
  {
    id: 'SEC-007',
    title: 'Hardcoded Credential or Secret Assignment',
    category: 'secrets',
    severity: 'high',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-798',
    extensions: CODE_EXTENSIONS,
    matchLine(line) {
      const assignRe = rx([
        '(?:^|[^A-Za-z0-9_])',
        '(?:api[_-]?key|secret[_-]?key|auth[_-]?token|access[_-]?token|',
        'db[_-]?pass(?:word)?|client[_-]?secret|private[_-]?key|jwt[_-]?secret)',
        '\\s*[:=]\\s*([\'"`])([^\'"`\\r\\n]{12,})\\1'
      ], 'i');
      const m = assignRe.exec(line);
      if (!m) return null;
      const val = m[2];
      if (PLACEHOLDER_RE.test(val)) return null;
      if (/^[a-z_]+$/i.test(val) || /^https?:\/\//i.test(val)) return null;
      return { index: m.index, matchText: m[0].slice(0, 48) };
    },
    description: 'Detected a hardcoded credential or secret string assigned directly in code.',
    remediation: 'Move sensitive values to environment variables and reference them via process.env.'
  },
  {
    id: 'INJ-001',
    title: 'Dynamic Code Execution via eval / Function',
    category: 'security',
    severity: 'high',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-95',
    extensions: CODE_EXTENSIONS,
    pattern: rx(['(?:^|[^A-Za-z0-9_.])(?:ev', 'al\\s*\\(|new\\s+Func', 'tion\\s*\\()']),
    description: 'Dynamic code evaluation enables arbitrary code execution when tainted input reaches it.',
    remediation: 'Replace dynamic evaluation with JSON.parse, explicit dispatch maps, or structured parsers.'
  },
  {
    id: 'INJ-002',
    title: 'Shell Command Injection Risk in child_process',
    category: 'security',
    severity: 'high',
    tier: 'core',
    kind: 'line',
    cwe: 'CWE-78',
    extensions: CODE_EXTENSIONS,
    matchLine(line) {
      const shellRe = rx([
        '(?:child_process\\.)?(?:ex', 'ec|ex', 'ecSync)\\s*\\(',
        '([^)]*(?:\\$\\{|\\+\\s*[A-Za-z_$])[^)]*)'
      ]);
      const m = shellRe.exec(line);
      if (!m) return null;
      return { index: m.index, matchText: m[0].slice(0, 60) };
    },
    description: 'Interpolating or concatenating variables into shell exec commands risks OS command injection.',
    remediation: 'Use execFile / spawn with shell: false and pass arguments as an explicit string array.'
  },
  {
    id: 'REL-001',
    title: 'Unpinned Wildcard or Latest Dependency Version',
    category: 'reliability',
    severity: 'medium',
    tier: 'core',
    kind: 'file',
    cwe: 'CWE-1104',
    checkFile(fileCtx) {
      if (path.basename(fileCtx.relPath) !== 'package.json') return null;
      let pkg;
      try {
        pkg = JSON.parse(fileCtx.content);
      } catch {
        return null;
      }
      const findings = [];
      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const deps = pkg[section];
        if (!deps || typeof deps !== 'object') continue;
        for (const [name, ver] of Object.entries(deps)) {
          if (typeof ver === 'string' && /^(?:\*|latest|x)$/i.test(ver.trim())) {
            const lineIdx = findLineContaining(fileCtx.content, `"${name}"`);
            findings.push({
              line: lineIdx,
              column: 1,
              snippet: `${section}.${name}: "${ver}"`
            });
          }
        }
      }
      return findings.length > 0 ? findings : null;
    },
    description: 'Unpinned wildcard or latest dependencies expose builds to breaking or malicious upstream updates.',
    remediation: 'Pin explicit semver ranges and commit lockfiles for reproducible builds.'
  },
  {
    id: 'REL-002',
    title: 'Missing .gitignore or Critical Secret/Build Ignores',
    category: 'reliability',
    severity: 'high',
    tier: 'core',
    kind: 'repo',
    cwe: 'CWE-538',
    checkRepo(repoCtx) {
      const gi = repoCtx.readRootText('.gitignore');
      if (gi === null) {
        return [{
          relPath: '.gitignore',
          line: 1,
          column: 1,
          snippet: 'Repository root is missing a .gitignore file.'
        }];
      }
      const missing = [];
      if (!/(?:^|\r?\n)\s*\.env(?:\s|$|\r)/m.test(gi)) missing.push('.env');
      if (repoCtx.hasFile('package.json') && !/(?:^|\r?\n)\s*node_modules\/?(?:\s|$|\r)/m.test(gi)) {
        missing.push('node_modules/');
      }
      if (missing.length === 0) return null;
      return [{
        relPath: '.gitignore',
        line: 1,
        column: 1,
        snippet: `Missing ignore entries: ${missing.join(', ')}`
      }];
    },
    description: 'Missing .gitignore rules can lead to accidentally committing .env secrets or node_modules.',
    remediation: 'Add .env, .env.local, and node_modules/ to .gitignore.'
  },
  {
    id: 'AI-001',
    title: 'Missing AI Coding Guardrail Instructions',
    category: 'ai-readiness',
    severity: 'medium',
    tier: 'core',
    kind: 'repo',
    checkRepo(repoCtx) {
      const candidates = [
        'AGENTS.md',
        'CLAUDE.md',
        '.cursorrules',
        '.cursor/rules',
        '.github/copilot-instructions.md'
      ];
      const found = candidates.some((p) => repoCtx.hasPath(p));
      if (found) return null;
      return [{
        relPath: '.',
        line: 1,
        column: 1,
        snippet: 'No AGENTS.md, CLAUDE.md, .cursorrules, or .cursor/rules found.'
      }];
    },
    description: 'Without explicit AI guardrail files, coding agents lack repository conventions and security rules.',
    remediation: 'Run `agentguard init-rules . --write` to generate AGENTS.md, CLAUDE.md, and .cursor/rules/agentguard.mdc.'
  }
];
