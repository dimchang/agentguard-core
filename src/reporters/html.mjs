function makeProError() {
  const err = new Error('AgentGuard Open-Core: Interactive HTML dashboard (--format html) is a Pro feature. Upgrade to AgentGuard Pro for interactive HTML dashboards, SARIF 2.1.0, 29 rules, and 4-stack dynamic guardrail generation.');
  err.code = 'PRO_FEATURE_REQUIRED';
  return err;
}

export function formatHtmlReport() { throw makeProError(); }
formatHtmlReport.isProStub = true;
