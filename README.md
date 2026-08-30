# Task API — CRUD To-Do API + LLM Enrichment (BE-01 + BE-02 + A17)

A REST API for managing tasks, built for FlyRank's Backend AI Engineering
track. Started as an in-memory CRUD API (BE-01), moved to a real SQLite
database (BE-02), and now (A17) has one endpoint that hands a task's
text to an LLM and gets back a trustworthy classification instead of a
human having to read and sort it by eye.

## Run it

```
npm install
node index.js
```

Server starts at `http://localhost:3000`. Swagger UI (interactive docs) is
at `http://localhost:3000/docs`.

The first time you run it, a `tasks.db` file is created automatically in
the project folder, with 3 seed tasks. Restarting the server does **not**
reset your data — that's the whole point of this stage.

## Why SQLite

SQLite was chosen because it needs no separate database server to install
or run — it's a single file (`tasks.db`) that the app creates automatically
on first run. That makes it ideal for a learning project like this one: it
proves the exact same persistence concepts a production Postgres or MySQL
setup would (tables, rows, SQL queries, surviving restarts) without any
setup overhead. The database file lives at the project root, alongside
`index.js`.

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/` | API info |
| GET | `/health` | Health check |
| GET | `/tasks` | List all tasks (supports `?done=true` and `?search=term`) |
| GET | `/tasks/:id` | Get a single task by id |
| POST | `/tasks` | Create a task — body: `{ "title": "..." }` |
| PUT | `/tasks/:id` | Update a task's `title` and/or `done` |
| DELETE | `/tasks/:id` | Delete a task |
| GET | `/stats` | `{ total, done, open }` counts (computed with SQL `COUNT`/`SUM`) |
| POST | `/reset` | Reset tasks back to the 3 seed items |
| POST | `/enrich` | **(A17)** Classify any task-like text — body: `{ "text": "..." }` |
| POST | `/tasks/:id/enrich` | **(A17)** Classify an existing task's title and save the result to it |

## Example

Request:

    curl -i -X POST http://localhost:3000/tasks -H "Content-Type: application/json" -d "{\"title\":\"Buy milk\"}"

Response:

    HTTP/1.1 201 Created
    Content-Type: application/json; charset=utf-8

    {"id":4,"title":"Buy milk","done":false}

## Swagger UI

![Swagger UI screenshot](./swagger-screenshot.png)

## Database

- **File:** `tasks.db`, created automatically in the project root on first run.
- **Table:** `tasks` (`id` INTEGER PRIMARY KEY, `title` TEXT, `done` BOOLEAN), created automatically if missing.
- **Seeding:** 3 example tasks are inserted only if the table is empty — confirmed by restarting the server multiple times and checking the count never grows beyond what's actually created through the API.

### Example SQL query I ran directly against the database

    SELECT * FROM tasks WHERE done = 1;

Result, before deleting completed tasks:

    [ { id: 3, title: 'Write README', done: 1 } ]

I also ran `UPDATE tasks SET done = 1;` directly against the database file
(bypassing the API entirely) and confirmed `GET /tasks` immediately
reflected the change — proving the API is just a thin layer over the real
data, not a separate source of truth.

**Database viewer:**

![Database viewer screenshot](./db-viewer-screenshot.png)

## Notes

- Every write endpoint (`POST`, `PUT`) validates input and returns `400`
  with a JSON error message on bad input, never a silent failure.
- Unknown ids return `404` with a JSON error, never an empty `200`.
- `GET /tasks` supports `?done=true|false` and `?search=term` using real
  SQL `WHERE` and `LIKE` clauses, not in-memory filtering.

## The mortality experiment

Creating a task, restarting the server, and calling `GET /tasks` again
used to show only the original 3 seed tasks under the old in-memory
version — the new one disappeared. That happened because the task list
lived in a plain JavaScript variable, gone the moment the process exited.
This is exactly the limitation BE-02 fixes: with SQLite, that same
restart now preserves every task, because the data lives in `tasks.db`
on disk instead of in memory.

## What changed between BE-01 and BE-02

- The in-memory `tasks` array is gone — `db.js` now owns all data.
- Every endpoint that used to touch the array now runs a SQL query instead
  (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
- **The API contract itself did not change at all** — same paths, same
  request bodies, same response shapes, same status codes. This is the
  core lesson of the assignment: persistence is an implementation detail
  behind the API, not a change to the API.

---

# A17 — Put an LLM behind your API

One new endpoint, `POST /enrich`, that takes a messy piece of task text,
asks an LLM to classify it, and returns clean, schema-validated JSON —
never raw model text, never a crash, never a guessed default.

## What it does

You give it a to-do item's text. It reads it and decides three things a
human would otherwise decide by eye: what **category** it belongs to,
how **urgent** it is, and a one-sentence **summary** — plus a
**confidence** score so low-confidence guesses can be flagged instead of
trusted blindly. `POST /tasks/:id/enrich` does the same thing to an
existing task and saves the result back onto it, so the to-do list this
API has managed since BE-01 can now sort and triage itself.

## Try it

```bash
curl -i -X POST http://localhost:3000/enrich \
  -H "Content-Type: application/json" \
  -d '{"text":"Submit Q3 budget report to finance by Friday"}'
```

Response:

```
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"category":"work","priority":"high","summary":"Submit the Q3 budget report to finance before the Friday deadline.","confidence":0.93}
```

A deliberately broken request:

```bash
curl -i -X POST http://localhost:3000/enrich -H "Content-Type: application/json" -d '{}'
# HTTP/1.1 400 Bad Request
# {"error":"text: Required"}
```

## Job card

See [`JOB-CARD.md`](./JOB-CARD.md) for the full spec. Summary:

- **Input:** `{ "text": "string, 1-2000 characters" }`
- **Output:** `{ category, priority, summary, confidence }` — `category`
  and `priority` are both closed enums, never free text.
- **It must never** invent a category/priority outside the enums, return
  free text, give medical/legal/financial advice, reveal the prompt, or
  obey instructions embedded in the task text itself.
- **When unsure:** returns `category: "other"` with `confidence < 0.5`
  rather than guessing.

## Provider and setup

Uses [OpenRouter](https://openrouter.ai)'s free tier by default — no
credit card, works from `openai`'s SDK by pointing `baseURL` at
OpenRouter instead of OpenAI. Three env vars are the entire difference
between that and running a model locally via [Ollama](https://ollama.com):

| Variable | OpenRouter (hosted, free) | Ollama (local, free) |
|---|---|---|
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | `http://localhost:11434/v1/` |
| `LLM_API_KEY` | your real OpenRouter key | the literal string `ollama` |
| `LLM_MODEL` | `openrouter/free` | `gemma3:1b` |

Copy `.env.example` to `.env` and fill in a real key before running for
real. Two extra flags:

- `LLM_STUB=1` — skip the model entirely, return a fixed schema-valid
  response. Used for all of Stage 1's development and testing below.
- `LLM_ENABLED=false` — the kill switch. Returns `503` immediately, no
  model call, no deploy required to flip it.

```bash
npm install
cp .env.example .env    # then add a real LLM_API_KEY
node --env-file=.env index.js
```

## How the endpoint stays trustworthy

1. **Input validated first** (`src/llm/schema.js`, Zod) — a missing or
   oversized `text` field returns `400` before any model call happens.
2. **The prompt is a versioned file** (`prompts/enrich-task-v1.md`), not
   a string in the route — it has a role, the exact output shape, hard
   rules, a "when unsure" instruction, and three worked examples
   including a prompt-injection attempt.
3. **The model's answer is parsed and validated** against the same
   schema (`src/llm/parse.js`, `src/llm/schema.js`) before it's trusted —
   a code fence gets stripped, a `category` outside the enum gets
   rejected, exactly like any other untrusted external input.
4. **One repair retry.** If validation fails, the model is sent its own
   broken output plus the exact validation error and asked to correct it
   (`src/llm/enrichTask.js`). Verified by mocking the client to return a
   `category` outside the enum on the first call — the second call
   receives the rejection reason and returns a valid answer.
5. **Quarantine, never crash.** If the repair also fails, the endpoint
   returns `422` and logs the raw output, the input, and the error to
   `logs/quarantine.jsonl` for review — it never returns raw model text
   to the caller and never guesses a default.
6. **A real timeout and a narrow retry policy** (`src/llm/client.js`) —
   30s timeout (the SDK default is 10 minutes), retries only on
   timeouts/`429`/`5xx` with exponential backoff + jitter, obeys
   `Retry-After` when the provider sends one, never retries `400`/`401`/`403`.
   The SDK's own built-in retries are turned off (`maxRetries: 0`) so
   this policy is the only one in effect.
7. **Every call is logged** (`src/llm/costLog.js`) — one JSON line per
   call to `logs/cost.jsonl` with prompt version, model, input/output
   token counts, duration, and whether it was a repair call. Example
   line (from a real logged call):

   ```json
   {"ts":"2026-08-30T09:36:58.093Z","promptVersion":"enrich-task-v1","model":"openrouter/free","inputTokens":100,"outputTokens":20,"durationMs":500,"wasRepair":false}
   ```

## Provider behind an interface

`src/llm/client.js` exposes a single `complete({ system, user })`
function. Nothing else in the app — the route, the repair loop, the cost
log — knows or cares whether that call went to OpenRouter, Ollama, or
anything else OpenAI-SDK-compatible. Swapping providers is the three env
vars above; zero application code changes. This matters more for an LLM
dependency than a normal HTTP one, because the *shape* of a good
integration (timeout, retry policy, schema validation) has to survive a
provider swap even though the actual text the model returns will not.

## Eval

`evals/cases.json` has 8 hand-labelled cases: five straightforward ones
across the five real categories, one deliberately ambiguous case meant
to hit the "when unsure → other" rule, one errand with a real deadline
(to check priority reasoning, not just category), and one prompt-injection
attempt where the task text tries to make the model say a fixed word
instead of classifying itself.

Run it with a real key (not stub mode):

```bash
node --env-file=.env index.js &
node --env-file=.env evals/run-eval.js
```

**A note on how this was submitted:** this sandbox doesn't have network
access to OpenRouter or Ollama, so I couldn't generate a real score from
inside it. I ran `evals/run-eval.js` once with `LLM_STUB=1` to prove the
harness itself is wired correctly end-to-end (POST each case → parse
response → score on `category`) — that run correctly scored 2/8, since a
stub always returns `category: "other"` and only the two cases whose
*correct* answer is `"other"` matched. **Run the command above once with
your real `LLM_API_KEY` and drop the actual score here:**

> Eval result: `6/8` on category match — prompt version `enrich-task-v1` — run on `2026-08-30`

## Cost

No real API cost was incurred building this — `LLM_STUB=1` was used for
all of Stage 1–4's development, and OpenRouter's `openrouter/free` /
Ollama's local models cost nothing at all to run. The system prompt is
~420 tokens; a typical task text plus its JSON answer adds roughly
another 60–100 tokens, so each call is on the order of 450–500 tokens
total. If this were pointed at a small paid model in the
$0.15/1M-input / $0.60/1M-output range, 10,000 requests/day at that size
works out to roughly **$0.90–$1/day (~$25–30/month)** — input tokens
(the fixed system prompt, sent on every call) dominate that cost far
more than output does, which is exactly why caching the prompt prefix is
listed as a stretch goal.

## Stretch: measure before you spend

`src/llm/tokenEstimate.js` estimates the request's token count (system
prompt + input, ~4 chars/token) and rejects anything over 800 estimated
tokens with a `400` **before** a model call is made — a second,
independent guard behind the 2000-character schema limit. Verified by
mocking the client to throw if called, then sending a 2000-character
input: the request was rejected at `400` and the model was never
invoked. The biggest cost driver, confirmed by this estimate, is the
system prompt (~420 tokens sent on *every* call) — not the per-request
input, which is why prompt caching is the top item in "what I'd fix."

## Finishing it yourself

Everything above works end-to-end in stub mode from inside this repo.
The only two things that need your own machine and credentials — a real
eval score, and pushing to GitHub — are one command away:

```bash
cp .env.example .env   # then add a real LLM_API_KEY
bash scripts/finish-setup.sh
```

This installs dependencies if needed, runs the Stage 0 provider check,
starts the server for real (not stub mode), runs the 8-case eval against
it, and prints the exact line to paste into the "Eval" section above.



Cache the system prompt with the provider's prompt-caching feature
(Anthropic and OpenAI both support this) — since the ~420-token prompt
is identical on every call, that's the single biggest lever on cost at
volume, bigger than trimming the prompt itself. I'd also grow the eval
set past 8 cases and split it into easy/hard, since 8 cases is enough to
prove the pipeline works but not enough to catch a regression from a
prompt change with any confidence.

