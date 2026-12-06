#!/usr/bin/env bash
#
# Run the checks from .github/workflows/ci.yml on your machine.
#
# Usage:
#   ./scripts/ci-local.sh              # everything
#   ./scripts/ci-local.sh contract     # one or more: contract frontend security docs
#   ./scripts/ci-local.sh --no-install # skip npm ci, reuse existing node_modules
#   ./scripts/ci-local.sh --skip-wasm  # skip `stellar contract build`
#
# Exit code is non-zero if any selected check fails.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTRACT_DIR="$ROOT/contracts/stream_vault"
FRONTEND_DIR="$ROOT/frontend"
DOCS_DIR="$ROOT/docs-site"

INSTALL=1
SKIP_WASM=0
TARGETS=()

for arg in "$@"; do
  case "$arg" in
    contract|frontend|security|docs) TARGETS+=("$arg") ;;
    --no-install) INSTALL=0 ;;
    --skip-wasm) SKIP_WASM=1 ;;
    -h|--help)
      sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg (use --help)" >&2
      exit 2
      ;;
  esac
done

if [ "${#TARGETS[@]}" -eq 0 ]; then
  TARGETS=(contract frontend security docs)
fi

if [ -t 1 ]; then
  BOLD=$'\033[1m'; GREEN=$'\033[32m'; RED=$'\033[31m'; YELLOW=$'\033[33m'; RESET=$'\033[0m'
else
  BOLD=''; GREEN=''; RED=''; YELLOW=''; RESET=''
fi

STEP=""

step() {
  STEP="$1"
  echo
  echo "${BOLD}==> ${STEP}${RESET}"
}

fail() {
  echo "${RED}FAILED: ${STEP}: $1${RESET}" >&2
  exit 1
}

require() {
  command -v "$1" >/dev/null 2>&1 || fail "'$1' is not installed. $2"
}

run() {
  "$@" || fail "command exited with status $?"
}

has_target() {
  local t
  for t in "${TARGETS[@]}"; do [ "$t" = "$1" ] && return 0; done
  return 1
}

run_contract() {
  require cargo "Install Rust: https://rustup.rs"
  cd "$CONTRACT_DIR"

  step "contract: cargo fmt --check"
  run cargo fmt --check

  step "contract: cargo clippy --all-targets -- -D warnings"
  run cargo clippy --all-targets -- -D warnings

  step "contract: cargo build --locked"
  run cargo build --locked

  step "contract: cargo test --locked"
  run cargo test --locked

  if [ "$SKIP_WASM" -eq 1 ]; then
    echo "${YELLOW}Skipping stellar contract build (--skip-wasm)${RESET}"
    return
  fi

  if ! command -v stellar >/dev/null 2>&1; then
    fail "'stellar' is not installed. Install Stellar CLI v30.0.1+ or pass --skip-wasm."
  fi

  step "contract: stellar contract build"
  run stellar contract build
}

run_frontend() {
  require npm "Install Node.js 20+: https://nodejs.org"
  cd "$FRONTEND_DIR"

  if [ "$INSTALL" -eq 1 ]; then
    step "frontend: npm ci"
    run npm ci
  elif [ ! -d node_modules ]; then
    fail "node_modules is missing; run without --no-install."
  fi

  step "frontend: npm run lint"
  run npm run lint

  step "frontend: npx tsc --noEmit"
  run npx tsc --noEmit

  step "frontend: npm run build"
  run npm run build
}

run_security() {
  cd "$ROOT"

  if ! command -v semgrep >/dev/null 2>&1; then
    echo "${YELLOW}semgrep not found; skipping the security scan.${RESET}"
    echo "Install it to match CI: pipx install semgrep (or pip install --user semgrep)"
    return
  fi

  step "security: semgrep scan --config .semgrep.yml"
  run semgrep scan --config .semgrep.yml
}

run_docs() {
  require npm "Install Node.js 20+: https://nodejs.org"
  cd "$DOCS_DIR"

  if [ "$INSTALL" -eq 1 ]; then
    step "docs: npm ci"
    run npm ci
  elif [ ! -d node_modules ]; then
    fail "node_modules is missing; run without --no-install."
  fi

  step "docs: npm run docs:build"
  run npm run docs:build
}

echo "${BOLD}Running local CI for: ${TARGETS[*]}${RESET}"

has_target contract && run_contract
has_target frontend && run_frontend
has_target security && run_security
has_target docs && run_docs

echo
echo "${GREEN}${BOLD}All selected checks passed.${RESET}"
