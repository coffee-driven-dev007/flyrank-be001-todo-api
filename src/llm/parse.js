/**
 * Models like to wrap JSON in a ```json fence, or add a sentence like
 * "Sure! Here's the JSON:" before it. Strip that, find the outermost
 * {...} object, and JSON.parse it. Returns null (never throws) if no
 * parseable object can be found — the caller treats that as a failure
 * to be repaired, not a crash.
 */
function parseModelJson(rawText) {
  if (typeof rawText !== 'string') return null;

  let text = rawText.trim();

  // Strip a ```json ... ``` or ``` ... ``` fence if present.
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }

  // Find the first { and the last } and try that slice — handles a
  // leading "Sure! Here's the JSON:" sentence before the object.
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;
  const candidate = text.slice(start, end + 1);

  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

module.exports = { parseModelJson };
