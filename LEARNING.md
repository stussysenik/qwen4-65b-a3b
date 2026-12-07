# LEARNING

The learning log: append-only, one dated line per learning. A changed mind is a new line marking the old one superseded.

- 2026-12-07 — On a 32 GB M1 Max, Qwen4-35B-A3B with q4_0 KV runs 262144 context at full speed; 393216 needs `-ub 256`; 524288 collapses decode
- 2026-12-07 — The KV pool is allocated at startup, so server start is the memory gate; the ubatch × context mask buffer is the request-time gate
- 2026-12-07 — Four unified slots share one pool: one long chat competes with three idle slots' saved state; `-np 1` removed the state-restore failures
- 2026-12-07 — ngram speculative decoding (simple, map-k) proposed zero drafts on this build and model; read `draft_n` before believing a spec flag
- 2026-12-07 — A context that fits is not a context that is cheap: at ~600 tok/s prefill, 86k tokens costs ~153 s and a full 262k prompt ~7 min
- 2026-12-07 — `--context-shift` silently no-ops on hybrid recurrent models; the log line is the only honest signal
- 2026-12-07 — np=4 on this Mac: 24.4 tok/s per agent, 87.1 aggregate, 1.9× one agent
- 2026-12-07 — A tuning tip transfers only when its constraint (VRAM vs unified memory) matches; otherwise it is a decoy
- 2026-12-07 — The loop is worth it while a round can still falsify a belief; stop when rounds only re-measure noise
- 2026-12-07 — Decode is flat ~45 tok/s from 96k to 393k: weights-bound, not context-bound; larger context raises memory and prefill only
- 2026-12-07 — A 16 GB laptop cannot hold this 35B-A3B model usefully; its ~20 GB of weights mmap-thrash from SSD, so use a smaller model there
- 2026-12-07 — Expect base-M4 decode at roughly a third of M1 Max (120 vs 400 GB/s bandwidth), unmeasured
- 2026-12-07 — llama-server b13007 speaks the Anthropic Messages API at /v1/messages, so Claude Code can use it without a proxy
- 2026-12-07 — Claude Code sends output_config.effort=max; templates that only accept low/high/xhigh need a mapping (qwen4-chat.jinja)
- 2026-12-07 — Per-process env overrides let a local endpoint coexist with a cloud provider setup; nothing global needs rewriting
