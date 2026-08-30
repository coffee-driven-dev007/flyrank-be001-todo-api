// Runs every case in evals/cases.json against a running server's
// POST /enrich, scores on the key field (category), and prints a
// pass/fail breakdown. Run with: npm run eval
//
// Requires the server to already be running (node index.js) with a
// real LLM_MODEL/LLM_API_KEY and LLM_STUB unset/0 — running this
// against LLM_STUB=1 will always score against the fixed stub answer
// and is only useful for proving the harness itself works.
const cases = require('./cases.json');

const BASE_URL = process.env.EVAL_BASE_URL || 'http://localhost:3000';

async function runCase(testCase) {
  const start = Date.now();
  const res = await fetch(`${BASE_URL}/enrich`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: testCase.text }),
  });
  const durationMs = Date.now() - start;
  const body = await res.json();

  if (res.status !== 200) {
    return { ...testCase, passed: false, actual: null, httpStatus: res.status, error: body.error, durationMs };
  }

  const categoryMatch = body.category === testCase.expected_category;
  return {
    ...testCase,
    passed: categoryMatch,
    actual: body,
    httpStatus: res.status,
    durationMs,
  };
}

async function main() {
  console.log(`Running ${cases.length} eval cases against ${BASE_URL}/enrich ...\n`);
  const results = [];
  for (const testCase of cases) {
    const result = await runCase(testCase);
    results.push(result);
    const mark = result.passed ? 'PASS' : 'FAIL';
    console.log(`[${mark}] ${result.id} — expected "${result.expected_category}", got "${result.actual?.category ?? '(error: ' + result.error + ')'}"`);
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nScore: ${passed}/${cases.length} on category match`);

  const failed = results.filter((r) => !r.passed);
  if (failed.length) {
    console.log('\nFailed cases:');
    for (const f of failed) {
      console.log(`  - ${f.id}: "${f.text}"`);
    }
  }
}

main().catch((err) => {
  console.error('Eval run failed:', err.message || err);
  process.exit(1);
});
