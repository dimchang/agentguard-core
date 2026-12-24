function makeProError() {
  const err = new Error('AgentGuard Open-Core: Stack-aware guardrail generator (init-rules) is a Pro feature. Upgrade to AgentGuard Pro for interactive HTML dashboards, SARIF 2.1.0, 29 rules, and 4-stack dynamic guardrail generation.');
  err.code = 'PRO_FEATURE_REQUIRED';
  return err;
}

export function generateGuardrails() { throw makeProError(); }
generateGuardrails.isProStub = true;
export function detectProjectProfile() { throw makeProError(); }
detectProjectProfile.isProStub = true;
