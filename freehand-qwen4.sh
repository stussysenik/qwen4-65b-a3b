#!/usr/bin/env bash
# FreeHand against the local Qwen4 llama-server (OpenAI-compatible API).
# All flags pass through unchanged, e.g. --dangerously-skip-permissions.
set -euo pipefail
export LOCAL_API_KEY="${LOCAL_API_KEY:-local}"
exec freehand --provider openai-chat \
  --api-base http://127.0.0.1:8080/v1 \
  --api-key-env LOCAL_API_KEY \
  --model "${QWEN4_MODEL:-qwen4-35b-a3b}" "$@"
