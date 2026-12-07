#!/usr/bin/env bash
set -euo pipefail

MODEL_DIR="$(cd "$(dirname "$0")" && pwd)/models/Qwen4-35B-A3B-GGUF"
MODEL="$MODEL_DIR/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
MMPROJ="$MODEL_DIR/mmproj-F16.gguf"

# Qwen4-35B-A3B sampling (official)
# Thinking mode (default): temp 1.0, top_p 0.95, top_k 20, min_p 0.0, presence_penalty 0.0, repeat_penalty 1.0
# Non-thinking:            temp 0.7, top_p 0.80, top_k 20, min_p 0.0, presence_penalty 1.5, repeat_penalty 1.0
MODE="${1:-think}"           # think | fast
EXTRA=("${@:2}")             # forwarded to llama-server

# 32 GB Mac, measured 2026-12-07 (bench-results.tsv): 262144 is full speed;
# 393216 works with UB=256 (prefill ~11% slower); 524288 collapses decode.
CTX="${CTX:-262144}"
KV_TYPE="${KV_TYPE:-q4_0}"    # q8_0 quality | q4_0 more context headroom
# Lazy loads tensors on demand (faster server start, slower first prompt). Set LAZY=0 for slower start / faster first prompt.
LAZY="${LAZY:-1}"
NP="${NP:-1}"                # server slots; 1 gives one chat the whole KV pool
UB="${UB:-1024}"             # physical batch size; prefill/memory tradeoff
SPEC="${SPEC:-none}"         # speculative decoding type, see llama-server --spec-type

if [ "$MODE" = "fast" ]; then
  SAMPLING=(--temp 0.7 --top-p 0.80 --top-k 20 --min-p 0.0 --presence-penalty 1.5 --repeat-penalty 1.0)
  CHAT_TEMPLATE_KWARGS='{"reasoning_effort":"off"}'
else
  SAMPLING=(--temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0 --presence-penalty 0.0 --repeat-penalty 1.0)
  CHAT_TEMPLATE_KWARGS='{"reasoning_effort":"high"}'
fi

LAZY_FLAG=()
if [ "$LAZY" = "1" ]; then
  LAZY_FLAG=(--lazy-mode on)
fi
SPEC_FLAG=()
if [ "$SPEC" != "none" ]; then
  SPEC_FLAG=(--spec-type "$SPEC")
fi
exec "/Users/s3nik/Desktop/qwen4-65b-a3b/bin/llama-b13007/llama-server" \
  --model "$MODEL" \
  --mmproj "$MMPROJ" \
  --alias qwen4-35b-a3b \
  --host 127.0.0.1 \
  --port 8080 \
  -ngl 99 \
  -fa on \
  ${LAZY_FLAG[@]+"${LAZY_FLAG[@]}"} \
  --fit on \
  -np "$NP" \
  -ub "$UB" \
  ${SPEC_FLAG[@]+"${SPEC_FLAG[@]}"} \
  -c "$CTX" \
  --cache-type-k "$KV_TYPE" \
  --cache-type-v "$KV_TYPE" \
  --jinja \
  --chat-template-file "$(cd "$(dirname "$0")" && pwd)/qwen4-chat.jinja" \
  --reasoning-format auto \
  --chat-template-kwargs "$CHAT_TEMPLATE_KWARGS" \
  "${SAMPLING[@]}" \
  ${EXTRA[@]+"${EXTRA[@]}"}
