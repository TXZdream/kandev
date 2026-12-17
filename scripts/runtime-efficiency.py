"""Compare local timing probes and reviewed source inventories independently."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import statistics
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web"
SQL = ROOT / "apps/backend/internal/office/repository/sqlite"
SIZES = (10, 1000, 10000)
RUNS = 5
SAMPLES = 200
JS = """
const {selectCommandCount,selectActiveSessionsForAgent,selectLiveSessionForTask} =
  require('./lib/state/slices/session/selectors.ts');
const results = {};
const {sizes, sampleCount} = JSON.parse(process.argv[1]);
for (const size of sizes) {
  const items = {}, messages = [];
  for (let i=0;i<size;i++) {
    items[i]={id:String(i),task_id:'t'+i,agent_profile_id:'a'+(i%10),state:'RUNNING'};
    messages.push({type:i%3?'message':'tool_call'});
  }
  const state={taskSessions:{items},messages:{bySession:{s:messages}}};
  for(const [name,fn,expected] of [
    ['commands',()=>selectCommandCount(state,'s'),Math.ceil(size/3)],
    ['sidebar',()=>selectActiveSessionsForAgent(state,'a1'),size/10],
    ['task',()=>selectLiveSessionForTask(state,'t1')?.id,'1'],
    ['new-snapshot',()=>selectLiveSessionForTask({taskSessions:{items:{...items}}},'t1')?.id,'1']
  ]) {
    const samples=[];
    for(let i=-100;i<sampleCount;i++){
      const before=process.hrtime.bigint();
      const result=fn();
      const elapsed=Number(process.hrtime.bigint()-before);
      if(result!==expected)throw Error(name);
      if(i>=0)samples.push(elapsed);
    }
    results[name+'/'+size]=samples;
  }
}
console.log(JSON.stringify(results));
"""


def sql_samples(size, skew):
    ddl = (SQL / "base.go").read_text()
    source = (SQL / "agent_chat_status.go").read_text()
    query = re.search(r"const query = `([^`]+)`", source)[1]
    db = sqlite3.connect(":memory:")
    try:
        db.execute(re.search(r"CREATE TABLE IF NOT EXISTS task_comments \([^;]+;", ddl)[0])
        for index in re.findall(r"CREATE INDEX IF NOT EXISTS \w+ ON task_comments\s*\([^;]+;", ddl):
            db.execute(index)
        db.execute("CREATE TABLE office_agent_chats(workspace_id, agent_profile_id, task_id)")
        db.execute("INSERT INTO office_agent_chats VALUES ('w','a','t')")
        rows = [(str(i), "user" if i == 0 or (not skew and i % 2 == 0) else "agent", i)
                for i in range(size)]
        db.executemany("""INSERT INTO task_comments
            (id, task_id, author_type, author_id, body, created_at)
            VALUES (?, 't', ?, 'a', '', ?)""", rows)
        expected = [("a", "0" if skew else str(size - 2), str(size - 1))]
        samples = []
        for i in range(-10, SAMPLES):
            start = time.perf_counter_ns()
            result = db.execute(query, ("w",)).fetchall()
            elapsed = time.perf_counter_ns() - start
            if result != expected:
                raise ValueError("Office result mismatch")
            if i >= 0:
                samples.append(elapsed)
        return samples
    finally:
        db.close()


def summarize(data):
    names = {f"{op}/{size}" for size in SIZES
             for op in ("commands", "sidebar", "task", "new-snapshot", "balanced", "skew")}
    if set(data) != names:
        raise ValueError("Incomplete workload")
    report = {}
    for key, runs in data.items():
        if len(runs) != RUNS:
            raise ValueError(f"Incomplete runs for {key}")
        for values in runs:
            if len(values) != SAMPLES or any(type(v) is not int or v <= 0 for v in values):
                raise ValueError(f"Invalid observations for {key}")
        report[key] = [sorted(v)[math.ceil(SAMPLES * .95) - 1] for v in runs]
    return report


def capture():
    observations = {}
    params = json.dumps(dict(sizes=SIZES, sampleCount=SAMPLES))
    for _ in range(RUNS):
        out = subprocess.check_output(["node", "--require", "tsx/cjs", "-e", JS, params], cwd=WEB)
        data = json.loads(out)
        for size in SIZES:
            for kind in ("balanced", "skew"):
                data[f"{kind}/{size}"] = sql_samples(size, kind == "skew")
        for key, values in data.items():
            observations.setdefault(key, []).append(values)
    return observations


def compare(first, second, control=False):
    if first["environment"] != second["environment"]:
        raise ValueError("Incompatible runtimes or harness")
    if control and first["hashes"] != second["hashes"]:
        raise ValueError("Control source differs")
    before, after = summarize(first["samples"]), summarize(second["samples"])
    misses = []
    for key in sorted(before):
        base = statistics.median(before[key])
        current = statistics.median(after[key])
        ratios = [x / y for x, y in zip(before[key], after[key])]
        print(key, base, current, f"{base/current:.2f}x", f"min paired {min(ratios):.2f}x")
        if min(ratios) < 100:
            misses.append(key)
    return misses


METRICS = ("dead", "duplicate", "complexity")


def debt_counts(report):
    """Union overlapping half-open token ranges and count distinct over-limit functions."""
    counts = {}
    for side in ("web", "backend"):
        inventory = report[side]
        if inventory["unresolved"] != 0 or inventory["complete"] is not True:
            raise ValueError(f"Incomplete {side} inventory")
        for metric in ("dead", "duplicate"):
            ranges = inventory[metric]
            if not isinstance(ranges, list):
                raise ValueError("Expected an array of token ranges")
            ends = {}
            total = 0
            for file, start, end in sorted(ranges):
                if (not isinstance(file, str) or not file or type(start) is not int
                        or type(end) is not int or not 0 <= start < end):
                    raise ValueError("Invalid token range")
                last = ends.get(file, 0)
                total += max(0, end - max(last, start))
                ends[file] = max(last, end)
            counts[side, metric] = total
        functions = inventory["complexity"]
        if not isinstance(functions, list) or not all(isinstance(f, str) and f for f in functions):
            raise ValueError("Expected qualified function identities")
        counts[side, "complexity"] = len(set(functions))
    return counts


def audit(base, candidate, metric):
    if not base["policy"] or base["policy"] != candidate["policy"]:
        raise ValueError("Source rules or scope changed")
    if not base["revision"] or not candidate["revision"]:
        raise ValueError("Missing source identity")
    before, after = debt_counts(base), debt_counts(candidate)
    passed = True
    for key, count in before.items():
        side, name = key
        if metric not in (name, "all"):
            continue
        limit = count // 100
        print(side, name, count, "->", after[key], "limit", limit)
        passed &= after[key] <= limit
    return passed


def self_test():
    side = dict(complete=True, unresolved=0, complexity=["a", "a", "b"],
                duplicate=[], dead=[["a", 3, 6], ["a", 0, 4], ["b", 1, 2]])
    counts = debt_counts(dict(web=side, backend=side))
    if counts["web", "dead"] != 7 or counts["backend", "complexity"] != 2:
        raise AssertionError("Source ranges or identities double-counted")

    valid = {f"{op}/{size}": [[10] * SAMPLES for _ in range(RUNS)] for size in SIZES
             for op in ("commands", "sidebar", "task", "new-snapshot", "balanced", "skew")}
    summarize(valid)
    for invalid in ({}, {**valid, "task/10": []}, {**valid, "task/10": [[0]*SAMPLES]*RUNS}):
        try:
            summarize(invalid)
        except ValueError:
            continue
        raise AssertionError("Invalid observations accepted")
    import contextlib
    import io
    report = dict(policy="test", revision="old", web=side, backend=side)
    clean = dict(complete=True, unresolved=0, complexity=[], duplicate=[], dead=[])
    fixed = dict(report, revision="new", web=clean, backend=clean)
    with contextlib.redirect_stdout(io.StringIO()):
        if not audit(report, fixed, "all"):
            raise AssertionError("Clean result rejected")
        for field, value in (("complexity", ["f"]), ("dead", [["f", 0, 1]]),
                             ("duplicate", [["f", 0, 1]])):
            for domain in ("web", "backend"):
                candidate = {**fixed, domain: {**clean, field: value}}
                if audit(report, candidate, "all"):
                    raise AssertionError(f"Missed {domain} {field} regression")
    print("Validated incomplete samples, source ranges and all six reduction gates")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["self-test", "capture", "compare", "audit"])
    parser.add_argument("labels", nargs="*")
    parser.add_argument("--label")
    parser.add_argument("--against", help="Reviewed baseline inventory JSON")
    parser.add_argument("--inventory", help="Reviewed candidate inventory JSON")
    parser.add_argument("--metric", default="all", choices=(*METRICS, "all"))
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--control", action="store_true")
    modes.add_argument("--strict", action="store_true", help="Require 100x in every probe pair")
    args = parser.parse_args()
    if args.action == "self-test":
        self_test()
        return
    if args.action == "audit":
        if not args.against or not args.inventory:
            parser.error("Both reviewed inventory files are required")
        reports = [json.loads(Path(name).read_text()) for name in (args.against, args.inventory)]
        if not audit(*reports, args.metric):
            parser.error("Source reduction targets missed")
        return
    folder = ROOT / subprocess.check_output(
        ["git", "rev-parse", "--git-path", "runtime-efficiency"], cwd=ROOT, text=True).strip()
    folder.mkdir(exist_ok=True)

    def path(label):
        if not label or not re.fullmatch("[a-zA-Z0-9_-]+", label):
            parser.error("Expected a simple run label")
        return folder / ("probe-" + label + ".json")

    if args.action == "capture":
        target = path(args.label)
        files = [WEB / "lib/state/slices/session/selectors.ts", SQL / "base.go",
                 SQL / "agent_chat_status.go"]
        hashes = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in files}
        environment = dict(sqlite=sqlite3.sqlite_version,
                           node=subprocess.check_output(["node", "-v"], text=True).strip(),
                           runner=hashlib.sha256(Path(__file__).read_bytes()).hexdigest())
        data = capture()
        print("Diagnostic P95 in ns", summarize(data))
        with target.open("x") as output:
            json.dump(dict(hashes=hashes, samples=data, environment=environment), output)
        return
    if len(args.labels) != 2:
        parser.error("Expected two runs")
    a, b = [json.loads(path(label).read_text()) for label in args.labels]
    misses = compare(a, b, args.control)
    if args.strict and misses:
        parser.error("Below target: " + ", ".join(misses))


if __name__ == "__main__":
    main()
