// Stage 0 smoke test. Run with: npm run hello
// Proves the three environment variables (LLM_BASE_URL, LLM_API_KEY,
// LLM_MODEL) are enough to talk to a real model — whether that model is
// running on OpenRouter's servers or on your own laptop via Ollama. This
// file is not used by the app; it's a one-time proof, kept for the record.
const OpenAI = require('openai');

const client = new OpenAI({
  baseURL: process.env.LLM_BASE_URL,
  apiKey: process.env.LLM_API_KEY,
});

async function main() {
  const res = await client.chat.completions.create({
    model: process.env.LLM_MODEL,
    messages: [{ role: 'user', content: 'Reply with exactly the word: ready' }],
  });
  console.log(res.choices[0].message.content);
}

main().catch((err) => {
  console.error('Hello check failed:', err.message || err);
  process.exit(1);
});
