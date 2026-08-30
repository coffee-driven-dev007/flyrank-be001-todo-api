const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync('tasks.db');

// Create the table if it doesn't already exist
db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    category TEXT,
    priority TEXT,
    summary TEXT,
    confidence REAL
  )
`);

// BE-02 shipped without the enrichment columns (added in A17). Add them
// to any pre-existing tasks.db on disk so upgrading doesn't require
// deleting your data.
const existingColumns = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
for (const [name, type] of [
  ['category', 'TEXT'],
  ['priority', 'TEXT'],
  ['summary', 'TEXT'],
  ['confidence', 'REAL'],
]) {
  if (!existingColumns.includes(name)) {
    db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
  }
}

// Insert 3 example tasks only if the table is empty
const row = db.prepare('SELECT COUNT(*) AS count FROM tasks').get();
if (row.count === 0) {
  const insert = db.prepare('INSERT INTO tasks (title, done) VALUES (?, ?)');
  insert.run('Buy milk', 0);
  insert.run('Walk the dog', 0);
  insert.run('Write README', 1);
}

module.exports = db;
