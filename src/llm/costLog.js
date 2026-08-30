const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', '..', 'logs');
const COST_LOG_PATH = path.join(LOG_DIR, 'cost.jsonl');

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

/**
 * One structured line per model call: prompt version, model, token
 * counts, duration, and whether this call was a repair retry.
 * Written to stdout (so it's visible immediately and can be piped
 * anywhere) and appended to logs/cost.jsonl for later inspection.
 */
function logCost({ promptVersion, model, inputTokens, outputTokens, durationMs, wasRepair }) {
  const line = {
    ts: new Date().toISOString(),
    promptVersion,
    model,
    inputTokens: inputTokens ?? null,
    outputTokens: outputTokens ?? null,
    durationMs,
    wasRepair: Boolean(wasRepair),
  };
  const json = JSON.stringify(line);
  console.log(`[cost] ${json}`);
  fs.appendFileSync(COST_LOG_PATH, json + '\n');
}

/**
 * Bad model output that failed validation even after one repair retry.
 * Logged separately from cost so a human can review exactly what went
 * wrong, without crashing the request.
 */
function logQuarantine({ input, promptVersion, rawOutput, error }) {
  const line = {
    ts: new Date().toISOString(),
    promptVersion,
    input,
    rawOutput,
    error,
  };
  fs.appendFileSync(path.join(LOG_DIR, 'quarantine.jsonl'), JSON.stringify(line) + '\n');
}

module.exports = { logCost, logQuarantine };
