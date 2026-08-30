const { z } = require('zod');

// Input contract: one field, a bounded string. Rejecting bad input here
// means we never spend a model call on garbage.
const EnrichInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text must not be empty')
    .max(2000, 'text must be 2000 characters or fewer'),
});

// Output contract: the exact shape from JOB-CARD.md. Every category-like
// field is a closed enum — the model cannot invent a new value that still
// passes validation.
const EnrichOutputSchema = z.object({
  category: z.enum(['work', 'personal', 'errand', 'health', 'learning', 'other'], {
    errorMap: () => ({ message: 'category must be one of work|personal|errand|health|learning|other' }),
  }),
  priority: z.enum(['low', 'medium', 'high'], {
    errorMap: () => ({ message: 'priority must be one of low|medium|high' }),
  }),
  summary: z.string().trim().min(1).max(200),
  confidence: z.number().min(0).max(1),
});

module.exports = { EnrichInputSchema, EnrichOutputSchema };
