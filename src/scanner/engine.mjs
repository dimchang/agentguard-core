import fs from 'node:fs';
import path from 'node:path';
import {
  CATEGORIES,
  SEVERITY_ORDER,
  SEVERITY_WEIGHTS,
  getRules
} from '../rules/catalog.mjs';

const DEFAULT_IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  '__pycache__'
]);

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.svgz',
  '.zip', '.tar', '.gz', '.bz2', '.xz', '.7z', '.rar',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.pdf', '.exe', '.dll', '.so', '.dylib', '.bin', '.wasm',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.webm', '.sqlite', '.db'
]);

const DEFAULT_MAX_FILE_BYTES = 512 * 1024;

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function escapeRegex(text) {
  return text.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

function compileGitignoreRules(gitignoreContent) {
  if (!gitignoreContent) return [];
  const matchers = [];
  for (const rawLine of gitignoreContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    let pattern = negated ? line.slice(1).trim() : line;
    if (!pattern) continue;
    const dirOnly = pattern.endsWith('/');
    if (dirOnly) pattern = pattern.slice(0, -1);
    const anchored = pattern.startsWith('/');
    if (anchored) pattern = pattern.slice(1);

    const hasSlash = pattern.includes('/');
    const regexBody = escapeRegex(pattern)
      .replace(/\\\*\\\*/g, '.*')
      .replace(/\\\*/g, '[^/]*')
      .replace(/\\\?/g, '[^/]');

    const re = anchored || hasSlash
      ? new RegExp(`^${regexBody}(?:/.*)?$`)
      : new RegExp(`(?:^|/)${regexBody}(?:/.*)?$`);

    matchers.push({ negated, dirOnly, re });
  }
  return matchers;
}

function isIgnoredByRules(relPosix, isDir, matchers) {
  let ignored = false;
  for (const m of matchers) {
    if (m.dirOnly && !isDir && !relPosix.includes('/')) continue;
    if (m.re.test(relPosix)) {
      ignored = !m.negated;
    }
  }
  return ignored;
}

function parseExtraIgnoreSet(extraIgnore) {
  if (!extraIgnore) return [];
  const list = Array.isArray(extraIgnore)
    ? extraIgnore
    : String(extraIgnore).split(',').map((s) => s.trim()).filter(Boolean);
  return list.map((item) => item.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''));
}

function matchesExtraIgnore(relPosix, extraList) {
  return extraList.some((pat) => {
    if (!pat) return false;
    return relPosix === pat || relPosix.startsWith(`${pat}/`) || relPosix.split('/').includes(pat);
  });
}

function isProbablyBinary(buf) {
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export function scoreToGrade(score) {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 55) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

export function exitCodeForFailOn(report, failOn = 'none') {
  const mode = String(failOn || 'none').toLowerCase();
  const counts = report?.summary?.counts || {};
  if (mode === 'critical') return (counts.critical || 0) > 0 ? 1 : 0;
  if (mode === 'high') return (counts.critical || 0) + (counts.high || 0) > 0 ? 1 : 0;
  if (mode === 'medium') return (counts.critical || 0) + (counts.high || 0) + (counts.medium || 0) > 0 ? 1 : 0;
  return 0;
}

function collectFiles(rootDir, { maxFileBytes = DEFAULT_MAX_FILE_BYTES, ignore = [] } = {}) {
  const extraIgnores = parseExtraIgnoreSet(ignore);
  const rootGitignorePath = path.join(rootDir, '.gitignore');
  const rootGitignore = fs.existsSync(rootGitignorePath)
    ? fs.readFileSync(rootGitignorePath, 'utf8')
    : '';
  const gitignoreMatchers = compileGitignoreRules(rootGitignore);

  const files = [];
  const allDirs = new Set();
  const skipped = [];

  function walk(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = toPosix(path.relative(rootDir, fullPath));

      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        if (DEFAULT_IGNORE_DIRS.has(entry.name)) continue;
        if (matchesExtraIgnore(relPosix, extraIgnores)) continue;
        if (isIgnoredByRules(relPosix, true, gitignoreMatchers)) continue;
        allDirs.add(relPosix);
        walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (matchesExtraIgnore(relPosix, extraIgnores)) continue;
      if (entry.name !== '.gitignore' && isIgnoredByRules(relPosix, false, gitignoreMatchers)) {
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext) || entry.name.endsWith('.min.js') || entry.name.endsWith('.min.css')) {
        skipped.push({ relPath: relPosix, reason: 'binary-or-minified' });
        continue;
      }

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      if (stat.size > maxFileBytes) {
        files.push({
          relPath: relPosix,
          fullPath,
          ext,
          sizeBytes: stat.size,
          content: '',
          lines: [],
          oversizedSkipped: true
        });
        skipped.push({ relPath: relPosix, reason: `exceeds-${maxFileBytes}-bytes` });
        continue;
      }

      let rawBuf;
      try {
        rawBuf = fs.readFileSync(fullPath);
      } catch {
        continue;
      }
      if (isProbablyBinary(rawBuf)) {
        skipped.push({ relPath: relPosix, reason: 'binary-content' });
        continue;
      }

      const content = rawBuf.toString('utf8');
      files.push({
        relPath: relPosix,
        fullPath,
        ext,
        sizeBytes: stat.size,
        content,
        lines: content.split(/\r?\n/),
        oversizedSkipped: false
      });
    }
  }

  walk(rootDir);
  return { files, allDirs, skipped };
}

function buildScoreSummary(findings) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, total: findings.length };
  const dimensionDeductions = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  let totalDeduction = 0;

  for (const f of findings) {
    if (counts[f.severity] !== undefined) {
      counts[f.severity] += 1;
    }
    const weight = SEVERITY_WEIGHTS[f.severity] || 0;
    totalDeduction += weight;
    if (dimensionDeductions[f.category] !== undefined) {
      dimensionDeductions[f.category] += weight;
    }
  }

  const overallScore = Math.max(0, Math.min(100, 100 - totalDeduction));
  const dimensions = {};
  for (const cat of CATEGORIES) {
    const score = Math.max(0, Math.min(100, 100 - dimensionDeductions[cat]));
    dimensions[cat] = {
      score,
      grade: scoreToGrade(score),
      findings: findings.filter((f) => f.category === cat).length
    };
  }

  return {
    score: overallScore,
    grade: scoreToGrade(overallScore),
    counts,
    dimensions
  };
}

function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const sevDiff = (SEVERITY_ORDER[b.severity] || 0) - (SEVERITY_ORDER[a.severity] || 0);
    if (sevDiff !== 0) return sevDiff;
    const fileDiff = a.file.localeCompare(b.file);
    if (fileDiff !== 0) return fileDiff;
    if (a.line !== b.line) return a.line - b.line;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

export function scanRepository(targetDir, options = {}) {
  const resolvedRoot = path.resolve(targetDir || '.');
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Target directory does not exist: ${resolvedRoot}`);
  }

  const edition = options.edition === 'core' ? 'core' : 'pro';
  const maxFileBytes = Number(options.maxFileBytes) > 0 ? Number(options.maxFileBytes) : DEFAULT_MAX_FILE_BYTES;
  const rules = getRules({ edition });

  const { files, allDirs, skipped } = collectFiles(resolvedRoot, {
    maxFileBytes,
    ignore: options.ignore
  });

  const fileMap = new Map(files.map((f) => [f.relPath, f]));
  const repoCtx = {
    rootDir: resolvedRoot,
    files,
    hasFile: (relPosix) => fileMap.has(relPosix) || fs.existsSync(path.join(resolvedRoot, relPosix)),
    hasPath: (relPosix) => fileMap.has(relPosix) || allDirs.has(relPosix) || fs.existsSync(path.join(resolvedRoot, relPosix)),
    readRootText: (relPosix) => {
      if (fileMap.has(relPosix)) return fileMap.get(relPosix).content;
      const abs = path.join(resolvedRoot, relPosix);
      if (!fs.existsSync(abs)) return null;
      try {
        return fs.readFileSync(abs, 'utf8');
      } catch {
        return null;
      }
    }
  };

  const findings = [];

  for (const rule of rules) {
    if (rule.kind === 'repo') {
      const hits = rule.checkRepo(repoCtx);
      if (Array.isArray(hits)) {
        for (const h of hits) {
          findings.push({
            ruleId: rule.id,
            title: rule.title,
            category: rule.category,
            severity: rule.severity,
            tier: rule.tier,
            cwe: rule.cwe || null,
            file: h.relPath || '.',
            line: h.line || 1,
            column: h.column || 1,
            snippet: h.snippet || '',
            description: rule.description,
            remediation: rule.remediation
          });
        }
      }
      continue;
    }

    for (const fileCtx of files) {
      if (rule.kind === 'file') {
        const hits = rule.checkFile(fileCtx);
        if (Array.isArray(hits)) {
          for (const h of hits) {
            findings.push({
              ruleId: rule.id,
              title: rule.title,
              category: rule.category,
              severity: rule.severity,
              tier: rule.tier,
              cwe: rule.cwe || null,
              file: fileCtx.relPath,
              line: h.line || 1,
              column: h.column || 1,
              snippet: h.snippet || '',
              description: rule.description,
              remediation: rule.remediation
            });
          }
        }
        continue;
      }

      if (rule.kind === 'line' && !fileCtx.oversizedSkipped) {
        if (rule.extensions && !rule.extensions.has(fileCtx.ext)) continue;
        for (let idx = 0; idx < fileCtx.lines.length; idx += 1) {
          const lineText = fileCtx.lines[idx];
          let matchInfo = null;
          if (typeof rule.matchLine === 'function') {
            matchInfo = rule.matchLine(lineText, fileCtx);
          } else if (rule.pattern) {
            const m = rule.pattern.exec(lineText);
            if (m) {
              matchInfo = { index: m.index, matchText: m[0].slice(0, 60) };
            }
          }
          if (matchInfo) {
            findings.push({
              ruleId: rule.id,
              title: rule.title,
              category: rule.category,
              severity: rule.severity,
              tier: rule.tier,
              cwe: rule.cwe || null,
              file: fileCtx.relPath,
              line: idx + 1,
              column: (matchInfo.index || 0) + 1,
              snippet: (matchInfo.matchText || lineText.trim()).slice(0, 80),
              description: rule.description,
              remediation: rule.remediation
            });
          }
        }
      }
    }
  }

  const ordered = sortFindings(findings);
  const summary = buildScoreSummary(ordered);

  return {
    tool: 'AgentGuard',
    version: '1.0.0',
    edition,
    scannedAt: new Date().toISOString(),
    targetDir: resolvedRoot,
    stats: {
      filesScanned: files.length,
      filesSkipped: skipped.length,
      rulesEvaluated: rules.length
    },
    summary,
    findings: ordered
  };
}

export function auditSnippet({ code, filename = 'snippet.js', edition = 'pro' } = {}) {
  const text = String(code ?? '');
  const ext = path.extname(filename).toLowerCase() || '.js';
  const lines = text.split(/\r?\n/);
  const rules = getRules({ edition });
  const fileCtx = {
    relPath: filename,
    ext,
    sizeBytes: Buffer.byteLength(text, 'utf8'),
    content: text,
    lines,
    oversizedSkipped: false
  };

  const findings = [];
  for (const rule of rules) {
    if (rule.kind === 'file') {
      const hits = rule.checkFile(fileCtx);
      if (Array.isArray(hits)) {
        for (const h of hits) {
          findings.push({
            ruleId: rule.id,
            title: rule.title,
            category: rule.category,
            severity: rule.severity,
            file: filename,
            line: h.line || 1,
            column: h.column || 1,
            snippet: h.snippet || '',
            description: rule.description,
            remediation: rule.remediation
          });
        }
      }
    } else if (rule.kind === 'line') {
      if (rule.extensions && !rule.extensions.has(ext)) continue;
      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i];
        let matchInfo = null;
        if (typeof rule.matchLine === 'function') {
          matchInfo = rule.matchLine(lineText, fileCtx);
        } else if (rule.pattern) {
          const m = rule.pattern.exec(lineText);
          if (m) matchInfo = { index: m.index, matchText: m[0].slice(0, 60) };
        }
        if (matchInfo) {
          findings.push({
            ruleId: rule.id,
            title: rule.title,
            category: rule.category,
            severity: rule.severity,
            file: filename,
            line: i + 1,
            column: (matchInfo.index || 0) + 1,
            snippet: (matchInfo.matchText || lineText.trim()).slice(0, 80),
            description: rule.description,
            remediation: rule.remediation
          });
        }
      }
    }
  }

  const ordered = sortFindings(findings);
  return {
    filename,
    edition,
    summary: buildScoreSummary(ordered),
    findings: ordered
  };
}
