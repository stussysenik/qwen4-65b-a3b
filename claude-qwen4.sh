#!/usr/bin/env bash
# Claude Code against the local Qwen4 llama-server.
# Overrides only this process; the LongCat exports in the shell stay untouched.
# All flags pass through unchanged, e.g. --dangerously-skip-permissions.
set -euo pipefail
export ANTHROPIC_BASE_URL="http://127.0.0.1:8080"
export ANTHROPIC_AUTH_TOKEN="local"
export ANTHROPIC_API_KEY="local"
export ANTHROPIC_MODEL="${QWEN4_MODEL:-qwen4-35b-a3b}"
export ANTHROPIC_DEFAULT_HAIKU_MODEL="$ANTHROPIC_MODEL"
export ANTHROPIC_DEFAULT_SONNET_MODEL="$ANTHROPIC_MODEL"
export ANTHROPIC_DEFAULT_OPUS_MODEL="$ANTHROPIC_MODEL"
exec claude "$@"
