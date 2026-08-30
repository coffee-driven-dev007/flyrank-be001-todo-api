const fs = require('fs');
const path = require('path');
const { complete } = require('./client');
const { parseModelJson } = require('./parse');
const { EnrichOutputSchema } = require('./schema');
const { logCost, logQuarantine } = require('./costLog');
const { estimateTokens, estimateCostUsd, MAX_ESTIMATED_INPUT_TOKENS } = require('./tokenEstimate');

const PROMPT_VERSION = 'enrich-task-v1';
const PROMPT_PATH = path.join(__dirname, '..', '..', 'prompts', `${PROMPT_VERSION}.md`);
const SYSTEM_PROMPT = fs.readFileSync(PROMPT_PATH, 'utf8');

// A fixed, schema-valid answer used when LLM_STUB=1. Lets the endpoint,
// its validation, and everything downstream be built and tested without
// spending a single real model call.
const STUB_RESPONSE = {
  category: 'other',
  priority: 'low',
  summary: 'Stub response — no model was called (LLM_STUB=1).',
  confidence: 0.42,
};

/**
 * Classify one task's text. Returns a discriminated result object; it
 * never throws for an ordinary model failure — callers turn `status`
 * into the right HTTP response.
 *
 *   { ok: true, data, meta }
 *   { ok: false, status: 422, error, meta }
 *   { ok: false, status: 504, error }
 *   { ok: false, status: 503, error }   (kill switch)
 */
async function enrichTask(text) {
  // Kill switch: an env var, not a deploy. Flip this off the moment the
  // provider is down, the bill spikes, or the model starts saying
  // something embarrassing.
  if (process.env.LLM_ENABLED === 'false') {
    return { ok: false, status: 503, error: 'LLM feature is currently disabled (LLM_ENABLED=false)' };
  }

  if (process.env.LLM_STUB === '1') {
    return { ok: true, data: STUB_RESPONSE, meta: { stub: true } };
  }

  // Measure before you spend: estimate the request's token count and
  // reject it before making a call if it's unexpectedly large. The
  // 2000-char schema limit already bounds this in practice (~500
  // estimated tokens for the system prompt + input combined) — this is
  // a second, independent guard in case that contract ever changes.
  const estimatedInputTokens = estimateTokens(SYSTEM_PROMPT) + estimateTokens(text);
  if (estimatedInputTokens > MAX_ESTIMATED_INPUT_TOKENS) {
    return {
      ok: false,
      status: 400,
      error: `Estimated request size (${estimatedInputTokens} tokens) exceeds the ${MAX_ESTIMATED_INPUT_TOKENS}-token pre-flight limit. No model call was made.`,
    };
  }

  let repaired = false;
  let firstRawText;
  let firstUsage;

  try {
    const first = await complete({ system: SYSTEM_PROMPT, user: text });
    firstRawText = first.text;
    firstUsage = first;
    logCost({
      promptVersion: PROMPT_VERSION,
      model: process.env.LLM_MODEL,
      inputTokens: first.inputTokens,
      outputTokens: first.outputTokens,
      durationMs: first.durationMs,
      wasRepair: false,
    });

    const parsed = parseModelJson(first.text);
    const result = parsed ? EnrichOutputSchema.safeParse(parsed) : { success: false, error: { message: 'not valid JSON' } };

    if (result.success) {
      return { ok: true, data: result.data, meta: { repaired: false } };
    }

    // --- Repair retry: one extra call, with the broken output and the
    // exact validation error handed back to the model. ---
    repaired = true;
    const errorDetail = parsed
      ? JSON.stringify(result.error.issues ?? result.error)
      : 'Your previous reply was not valid JSON at all.';

    const repairUser = [
      text,
      '',
      '---',
      'Your previous answer was rejected for this reason:',
      errorDetail,
      '',
      `Your previous answer was: ${first.text}`,
      '',
      'Return ONLY corrected JSON matching the required schema. No explanation, no code fence.',
    ].join('\n');

    const second = await complete({ system: SYSTEM_PROMPT, user: repairUser });
    logCost({
      promptVersion: PROMPT_VERSION,
      model: process.env.LLM_MODEL,
      inputTokens: second.inputTokens,
      outputTokens: second.outputTokens,
      durationMs: second.durationMs,
      wasRepair: true,
    });

    const parsed2 = parseModelJson(second.text);
    const result2 = parsed2 ? EnrichOutputSchema.safeParse(parsed2) : { success: false, error: { message: 'not valid JSON' } };

    if (result2.success) {
      return { ok: true, data: result2.data, meta: { repaired: true } };
    }

    // Give up cleanly: quarantine, never crash, never guess.
    logQuarantine({
      input: text,
      promptVersion: PROMPT_VERSION,
      rawOutput: second.text,
      error: parsed2 ? JSON.stringify(result2.error.issues ?? result2.error) : 'not valid JSON',
    });
    return {
      ok: false,
      status: 422,
      error: 'The model could not produce a valid classification for this input after one repair attempt.',
    };
  } catch (err) {
    if (err?.isTimeout) {
      return { ok: false, status: 504, error: 'The model did not respond within the 30s timeout.' };
    }
    // Non-retryable SDK error (bad key, malformed request, etc). Quarantine
    // what we have so it's not lost, then surface a clean failure.
    logQuarantine({
      input: text,
      promptVersion: PROMPT_VERSION,
      rawOutput: firstRawText ?? null,
      error: err?.message || String(err),
    });
    return { ok: false, status: 422, error: 'The model call failed and could not be completed.' };
  }
}

module.exports = { enrichTask, PROMPT_VERSION };
