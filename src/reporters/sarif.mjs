function makeProError() {
  const err = new Error('AgentGuard Open-Core: SARIF 2.1.0 export (--format sarif) is a Pro feature. Upgrade to AgentGuard Pro for interactive HTML dashboards, SARIF 2.1.0, 29 rules, and 4-stack dynamic guardrail generation.');
  err.code = 'PRO_FEATURE_REQUIRED';
  return err;
}

export function formatSarifReport() { throw makeProError(); }
formatSarifReport.isProStub = true;
