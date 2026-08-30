#!/usr/bin/env bash
# One-command runner for everything left to do after adding a real
# LLM_API_KEY to .env: installs deps if needed, proves the provider
# connection works (Stage 0), runs the real eval, and prints the exact
# line to paste into README.md's "Eval" section.
#
# Usage:
#   1. cp .env.example .env
#   2. Edit .env — add a real LLM_API_KEY (and flip OpenRouter's two
#      privacy switches if you're using OpenRouter — see .env.example)
#   3. bash scripts/finish-setup.sh

set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "No .env found. Run: cp .env.example .env — then add a real LLM_API_KEY."
  exit 1
fi

if grep -q "^LLM_API_KEY=$" .env; then
  echo "LLM_API_KEY is empty in .env. Add a real key before running this."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "==> Installing dependencies..."
  npm install
fi

echo "==> Stage 0 check: can we reach the provider at all?"
node --env-file=.env src/llm/hello.js
echo ""

echo "==> Starting the server (LLM_STUB will be forced off for this run)..."
export $(grep -v '^#' .env | grep -v '^LLM_STUB=' | xargs)
export LLM_STUB=0
node index.js > /tmp/finish-setup-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT
sleep 2

if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "Server failed to start. Log:"
  cat /tmp/finish-setup-server.log
  exit 1
fi

echo "==> Running the real eval against your provider..."
echo ""
node evals/run-eval.js

echo ""
echo "==> Paste your score into README.md's 'Eval' section, in this exact shape:"
echo ""
echo "> Eval result: \`<score printed above>\` on category match — prompt version \`enrich-task-v1\` — run on \`$(date +%Y-%m-%d)\`"
