// Rough token estimator (~4 characters per token in English), used to
// reject oversized requests and to report an estimated cost *before*
// spending a call — not after. This is a heuristic, not an exact count;
// exact counting requires a model-specific tokenizer (see Anthropic's
// token-counting endpoint or OpenAI's tiktoken), which is more precision
// than a pre-flight guard needs.
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

// A hard ceiling on estimated input tokens for one request. Set well
// above the 2000-character schema limit's own estimate (~500 tokens)
// so this only ever fires if something upstream changes the input
// contract — it's a second, independent guard, not a duplicate of the
// schema check.
const MAX_ESTIMATED_INPUT_TOKENS = 800;

/**
 * Estimate the cost of one call before making it, using rough per-1K
 * token pricing for a small paid model (used only for the estimate
 * printed in logs — the actual provider in this project is free).
 */
const PRICE_PER_1K_INPUT_USD = 0.00015; // e.g. GPT-4o-mini / Claude Haiku range
const PRICE_PER_1K_OUTPUT_USD = 0.0006;

function estimateCostUsd({ inputTokens, outputTokens }) {
  return (inputTokens / 1000) * PRICE_PER_1K_INPUT_USD + (outputTokens / 1000) * PRICE_PER_1K_OUTPUT_USD;
}

module.exports = { estimateTokens, estimateCostUsd, MAX_ESTIMATED_INPUT_TOKENS };
