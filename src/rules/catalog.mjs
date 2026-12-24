import { CORE_RULES, CODE_EXTENSIONS, TEXT_CONFIG_EXTENSIONS, rx } from './core-rules.mjs';
import { PRO_RULES } from './pro-rules.mjs';

export const SEVERITY_WEIGHTS = Object.freeze({
  critical: 25,
  high: 12,
  medium: 5,
  low: 2
});

export const SEVERITY_ORDER = Object.freeze({
  critical: 4,
  high: 3,
  medium: 2,
  low: 1
});

export const CATEGORIES = Object.freeze([
  'secrets',
  'security',
  'reliability',
  'ai-readiness'
]);

const RULES = [...CORE_RULES, ...PRO_RULES];

export function getRules({ edition = 'pro', category = null } = {}) {
  return RULES.filter((rule) => {
    if (edition === 'core' && rule.tier !== 'core') return false;
    if (category && rule.category !== category) return false;
    return true;
  });
}

export function getRuleById(id) {
  return RULES.find((r) => r.id === id) || null;
}

export function listRuleSummaries({ edition = 'pro' } = {}) {
  return getRules({ edition }).map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    severity: r.severity,
    tier: r.tier,
    kind: r.kind,
    cwe: r.cwe || null,
    description: r.description,
    remediation: r.remediation
  }));
}

export { CODE_EXTENSIONS, TEXT_CONFIG_EXTENSIONS, rx };
