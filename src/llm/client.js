const OpenAI = require('openai');

// One module, one function: complete(). This is the "provider behind an
// interface" pattern — the route and the repair loop never see an SDK
// object, a base URL, or a model string. Swapping OpenRouter for Ollama
// (or any other OpenAI-compatible provider) is three env vars, zero
// code changes anywhere else in the app.
const client = new OpenAI({
  baseURL: process.env.LLM_BASE_URL,
  apiKey: process.env.LLM_API_KEY,
  timeout: 30000, // 30s hard timeout. The SDK default is 10 minutes, which
  // is not a real timeout for an HTTP endpoint — a slow model call would
  // otherwise hold the connection open long enough to look like a dead server.
  maxRetries: 0, // The SDK retries twice on its own by default. We turn
  // that off and implement our own policy below, because the SDK's
  // default retries on *every* retryable status with no jitter, and
  // silently doubles or triples your daily quota on a metered free tier.
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Only retry the errors that might succeed on a second try: timeouts,
// 429 (rate limited), and 5xx (provider having a bad time). A 400, 401
// or 403 will be exactly as wrong on the next attempt, and retrying one
// just burns quota for nothing.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

/**
 * Send one chat completion request with our own timeout + retry policy.
 * Returns { text, usage, durationMs }.
 * Throws a TimeoutError-shaped error (mapped to HTTP 504 by the caller)
 * or the original SDK error for anything non-retryable.
 */
async function complete({ system, user, model }) {
  const maxAttempts = 3;
  let attempt = 0;
  let lastErr;

  while (attempt < maxAttempts) {
    attempt += 1;
    const start = Date.now();
    try {
      const res = await client.chat.completions.create({
        model: model || process.env.LLM_MODEL,
        temperature: 0.2, // low — we want the same answer for the same
        // input, not creative variation, since this is classification.
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }, // untrusted task text lives
          // here, never concatenated into the system prompt above.
        ],
      });
      const durationMs = Date.now() - start;
      const usage = res.usage || {};
      return {
        text: res.choices?.[0]?.message?.content ?? '',
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
        durationMs,
      };
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      const isTimeout = err?.name === 'APIConnectionTimeoutError' || err?.code === 'ETIMEDOUT';
      const retryable = isTimeout || (status !== undefined && RETRYABLE_STATUS.has(status));

      if (!retryable || attempt >= maxAttempts) {
        if (isTimeout) {
          const timeoutErr = new Error('LLM request timed out');
          timeoutErr.isTimeout = true;
          throw timeoutErr;
        }
        throw err;
      }

      // Exponential backoff with jitter: 1s, 2s, 4s (+ a little randomness
      // so concurrent retries don't all land on the server at once).
      // If the provider told us exactly how long to wait, obey that instead.
      const retryAfterHeader = err?.headers?.['retry-after'];
      const backoffMs = 2 ** (attempt - 1) * 1000 + Math.random() * 250;
      const waitMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : backoffMs;
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

module.exports = { complete };
