#!/usr/bin/env python3
"""Autoresearch loop for the local Qwen4 llama-server.

Fixed benchmark, one config per round, every round appended to
bench-results.tsv. Keep a change only when it beats the incumbent.

Usage:
  ./bench-qwen4.py measure --name baseline   # against a running server
  ./bench-qwen4.py sweep --names b,c,d,e     # owns the server lifecycle
"""
import argparse
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
RUN = os.path.join(ROOT, "run-qwen4.sh")
RESULTS = os.path.join(ROOT, "bench-results.tsv")
BASE = "http://127.0.0.1:8080"
HEADER = ["name", "np", "ub", "spec", "ctx", "prefill_pps", "decode_pps",
          "repeat_pps", "draft_n", "draft_ok", "swap_mb", "verdict"]

CONFIGS = {
    "b": dict(np=1, ub=512, spec="none", ctx=98304),
    "c": dict(np=1, ub=512, spec="ngram-simple", ctx=98304),
    "d": dict(np=1, ub=1024, spec="ngram-simple", ctx=98304),
    "e": dict(np=1, ub=1024, spec="ngram-simple", ctx=131072),
    "f": dict(np=1, ub=1024, spec="ngram-simple", ctx=163840),
    "g": dict(np=1, ub=1024, spec="ngram-simple", ctx=196608),
    "h": dict(np=1, ub=1024, spec="ngram-simple", ctx=262144),
    "i": dict(np=1, ub=1024, spec="ngram-simple", ctx=393216),
    "j": dict(np=1, ub=1024, spec="ngram-simple", ctx=524288),
    "k": dict(np=1, ub=256, spec="ngram-simple", ctx=393216),
    "l": dict(np=1, ub=64, spec="ngram-simple", ctx=393216),
    "m": dict(np=1, ub=64, spec="ngram-simple", ctx=524288),
    "n": dict(np=1, ub=512, spec="none", ctx=98304),
    "o": dict(np=1, ub=512, spec="ngram-simple", ctx=98304),
    "p": dict(np=1, ub=512, spec="ngram-map-k", ctx=98304),
}

PREFILL = ("def project(items):\n    total = 0\n    for item in items:\n"
           "        total += item.weight\n    return total\n\n") * 160
REPEAT = ("Repeat the following notes exactly, character for character, no commentary:\n\n"
          "# KV cache notes\n"
          "- The KV cache grows with tokens x layers x kv heads x head dim x bytes.\n"
          "- Quantizing K and V to q4_0 cuts the cache to about 4.5 bits per value.\n"
          "- A unified pool lets one chat use the whole context budget.\n"
          "- Speculative decoding verifies drafts with the target model, so output is unchanged.\n"
          "- ngram lookup drafts are free: no draft model, no extra memory.\n"
          "- Prefill cost is linear in prompt tokens; decode cost is linear in generated tokens.\n"
          "- Measure before keeping a flag: one config, one benchmark, one row in the log.\n")


def nonce(tag):
    return f"[bench {tag} {time.time_ns()}] "


def gen(prompt, n):
    body = json.dumps({"prompt": prompt, "n_predict": n, "temperature": 0,
                      "top_k": 1, "seed": 42, "cache_prompt": False}).encode()
    req = urllib.request.Request(BASE + "/completion", body,
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as resp:
        out = json.load(resp)
    if "error" in out:
        raise RuntimeError(out["error"])
    return out["timings"]


def measure():
    gen("Say hello.", 8)
    gen(nonce("warm") + PREFILL, 8)          # first touch loads lazy tensors
    p = gen(nonce("pp") + PREFILL, 8)
    d = gen("Explain in one paragraph why the KV cache dominates memory at long context.", 96)
    r = gen(REPEAT, 128)
    return dict(prefill_pps=p["prompt_per_second"], prompt_n=p["prompt_n"],
                decode_pps=d["predicted_per_second"],
                repeat_pps=r["predicted_per_second"],
                draft_n=r.get("draft_n", 0),
                draft_ok=r.get("draft_n_accepted", 0))


def parallel(n_req, n_tokens=128):
    import concurrent.futures as cf
    gen("Say hello.", 8)
    prompt = "Write a short numbered list of reasons to keep a KV cache small."
    t0 = time.time()
    with cf.ThreadPoolExecutor(n_req) as ex:
        futs = [ex.submit(gen, prompt, n_tokens) for _ in range(n_req)]
        ts = [f.result() for f in futs]
    wall = time.time() - t0
    return dict(wall_s=round(wall, 1),
                agg_pps=round(sum(t["predicted_n"] for t in ts) / wall, 1),
                per_pps=[round(t["predicted_per_second"], 1) for t in ts])


def swap_mb():
    out = subprocess.run(["sysctl", "-n", "vm.swapusage"],
                         capture_output=True, text=True).stdout
    m = re.search(r"used = ([\d.]+)M", out)
    return float(m.group(1)) if m else -1


def healthy(timeout=600):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(BASE + "/health", timeout=3) as r:
                if json.load(r).get("status") == "ok":
                    return
        except (urllib.error.URLError, ConnectionError, TimeoutError, json.JSONDecodeError):
            pass
        time.sleep(2)
    raise TimeoutError("server did not become healthy")


def start(cfg):
    env = dict(os.environ, CTX=str(cfg["ctx"]), NP=str(cfg["np"]),
               UB=str(cfg["ub"]), SPEC=cfg["spec"])
    log = open(os.path.join(ROOT, "logs", "bench-server.log"), "ab")
    proc = subprocess.Popen([RUN], env=env, stdout=log, stderr=log,
                            start_new_session=True)
    try:
        healthy()
    except TimeoutError:
        stop(proc)
        raise
    return proc


def stop(proc):
    if proc.poll() is not None:
        return
    os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    try:
        proc.wait(60)
    except subprocess.TimeoutExpired:
        os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        proc.wait()


def record(name, cfg, m, verdict):
    new = not os.path.exists(RESULTS)
    row = [name, cfg["np"], cfg["ub"], cfg["spec"], cfg["ctx"],
           round(m["prefill_pps"], 1), round(m["decode_pps"], 1),
           round(m["repeat_pps"], 1), m["draft_n"], m["draft_ok"],
           round(swap_mb(), 1), verdict]
    with open(RESULTS, "a") as f:
        if new:
            f.write("\t".join(HEADER) + "\n")
        f.write("\t".join(map(str, row)) + "\n")


def show(m):
    print(json.dumps({k: (round(v, 1) if isinstance(v, float) else v)
                      for k, v in m.items()}), flush=True)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("measure")
    m.add_argument("--name", required=True)
    s = sub.add_parser("sweep")
    s.add_argument("--names", required=True)
    par = sub.add_parser("parallel")
    par.add_argument("--np", type=int, default=4)
    par.add_argument("--ctx", type=int, default=262144)
    par.add_argument("--n", type=int, default=4)
    a = ap.parse_args()

    if a.cmd == "parallel":
        proc = start(dict(np=a.np, ub=1024, spec="none", ctx=a.ctx))
        try:
            out = parallel(a.n)
        finally:
            stop(proc)
        print(json.dumps(out), flush=True)
        return

    if a.cmd == "measure":
        out = measure()
        show(out)
        record(a.name, dict(np=4, ub=512, spec="none", ctx=98304), out, "baseline")
        return

    for name in a.names.split(","):
        cfg = CONFIGS[name]
        print(f"== {name} {cfg}", flush=True)
        try:
            proc = start(cfg)
            try:
                out = measure()
            finally:
                stop(proc)
        except Exception as exc:
            print(f"FAIL {name}: {exc}", flush=True)
            continue
        show(out)
        record(name, cfg, out, "-")


if __name__ == "__main__":
    sys.exit(main())
