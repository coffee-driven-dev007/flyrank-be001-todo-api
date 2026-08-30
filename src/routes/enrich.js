const { EnrichInputSchema } = require('../llm/schema');
const { enrichTask } = require('../llm/enrichTask');

function respondFromResult(res, result) {
  if (result.ok) {
    return res.status(200).json(result.data);
  }
  return res.status(result.status).json({ error: result.error });
}

function registerEnrichRoutes(app, db) {
  // The assignment's core endpoint: one request in, one validated
  // classification out. No task lookup required — pass any text.
  app.post('/enrich', async (req, res) => {
    const parsed = EnrichInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return res.status(400).json({ error: `${issue.path.join('.') || 'text'}: ${issue.message}` });
    }

    const result = await enrichTask(parsed.data.text);
    respondFromResult(res, result);
  });

  // Convenience wrapper: chains the same logic onto the existing Task
  // API. Classifies an existing task's title and persists the result.
  app.post('/tasks/:id/enrich', async (req, res) => {
    const id = Number(req.params.id);
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!task) {
      return res.status(404).json({ error: `Task ${id} not found` });
    }

    const parsed = EnrichInputSchema.safeParse({ text: task.title });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return res.status(400).json({ error: `task title invalid for enrichment: ${issue.message}` });
    }

    const result = await enrichTask(parsed.data.text);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    db.prepare(
      'UPDATE tasks SET category = ?, priority = ?, summary = ?, confidence = ? WHERE id = ?'
    ).run(result.data.category, result.data.priority, result.data.summary, result.data.confidence, id);

    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    res.status(200).json({ ...updated, done: Boolean(updated.done) });
  });
}

module.exports = { registerEnrichRoutes };
