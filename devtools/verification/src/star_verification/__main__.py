"""Trace and verify the Star Space specification in the current workspace."""

import argparse
from pathlib import Path

from . import reports
from .catalog import Catalog, Scenario, load, requirement_text
from .execution import execute
from .records import SpecError


def trace(catalog: Catalog, case: Scenario) -> str:
    doc = catalog.records[case.design]
    lines = [f"{case.id}　{doc.title} · {'、'.join(case.clauses)}", f"  specs/{doc.path}"]
    for req in case.requirements:
        proposal, number = req.split("/")
        origin = catalog.records[proposal]
        lines.append(f"  {req}　{requirement_text(origin)[number]}　specs/{origin.path}")
        for _, rfc, adr, ad in catalog.paths[req]:
            if ad == case.design:
                lines.append(f"  {req} → {rfc} → {adr} → {case.id}")
    if not case.requirements:
        lines.append("  迁移基线，原依据见本领域 AD")
    lines.extend(
        ["  条件　" + case.condition, "  预期　" + case.expected, "  方法　" + case.method]
    )
    if case.reference:
        lines.append("  前提　独立原版 SDK（SWP_REFERENCE_PYTHON）")
    return "\n".join([*lines, *["    " + test for test in case.tests]])


def verify(catalog: Catalog, args: argparse.Namespace, before: dict[str, str]) -> int:
    previous = None
    all_tests = not args.scope
    if args.retry:
        if args.scope or args.workspace or args.dependents:
            raise SpecError("复验沿用原报告范围，不能重新指定场景或排除项")
        previous = reports.retry(args.retry, catalog)
        # Re-run the original suite for failures outside the mapped cases.
        repeat = bool(previous["incomplete"]) or any(
            state != "passed" for state in previous["additional"].values()
        )
        all_tests = repeat and previous["all_tests"]
        cases = [
            catalog.scenarios[key]
            for key, row in previous["scenarios"].items()
            if repeat or row["status"] != "passed"
        ]
        excluded = [catalog.scenarios[key] for key in previous["excluded"]]
    else:
        cases = catalog.select(args.scope, dependents=args.dependents)
        excluded = [c for c in cases if args.workspace and c.reference]
        cases = [c for c in cases if c not in excluded]
    if not cases:
        raise SpecError("没有可执行的场景，请确认范围或原报告")
    print(f"本次验证 {len(cases)} 个场景，明确排除 {len(excluded)} 个", flush=True)
    evidence = execute(
        catalog.root, cases, all_tests=all_tests, excluded=excluded, offline=args.offline
    )
    report = reports.evaluate(
        catalog,
        cases,
        excluded,
        evidence,
        before,
        reports.snapshot(catalog.root),
        previous,
        all_tests=all_tests,
    )
    path = reports.save(catalog.root, report).relative_to(catalog.root)
    print(reports.counts(report))
    for key, row in report["scenarios"].items():
        if row["status"] != "passed":
            print(f"{key}　{reports.LABELS[row['status']]}　{row['expected']}")
        if row.get("changed"):
            print(f"{key}　复验依据有变化　{', '.join(row['changed'])}")
    if report["changed_inputs"]:
        print("运行期间输入改变，需在稳定版本复验")
    if report["incomplete"]:
        print("进程结果不完整　" + "、".join(report["incomplete"]))
    for test, state in report["additional"].items():
        if state != "passed":
            print(f"额外回归　{reports.LABELS[state]}　{test}")
    print(f"报告　{path.with_suffix('.md')}")
    if report["status"] != "passed":
        print(f"复验　uv run --frozen star-verify run --retry {path}")
    return {"passed": 0, "failed": 1, "unverified": 3}[report["status"]]


def main() -> int:
    parser = argparse.ArgumentParser(prog="star-verify", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check", help="检查索引、双向关联、条款与测试设计")
    query = commands.add_parser("trace", help="按领域、要求、条款或用例查看验收依据")
    query.add_argument("scope")
    run = commands.add_parser("run", help="执行全部或指定范围，保存独立证据")
    for command in (query, run):
        command.add_argument(
            "--dependents", action="store_true", help="包括命中领域及其所有下游领域的全部场景"
        )
    run.add_argument("scope", nargs="?", default="", help="示例　model、P-0006/R2、AD-PROTOCOL/A10")
    run.add_argument("--workspace", action="store_true", help="显式排除依赖原版 SDK 的场景")
    run.add_argument("--offline", action="store_true", help="第三方 HTTP 客户端只用本机 uv 缓存")
    run.add_argument("--retry", type=Path, help="按原报告复验未通过的场景")
    args = parser.parse_args()
    root = Path.cwd().resolve()
    try:
        before = reports.snapshot(root) if args.command == "run" else {}
        catalog = load(root)
        if args.command == "run":
            return verify(catalog, args, before)
        if args.command == "trace":
            cases = catalog.select(args.scope, dependents=args.dependents)
            print("\n\n".join(trace(catalog, c) for c in cases))
        else:
            count = sum(doc.status == "active" for doc in catalog.records.values())
            tests = {t for c in catalog.scenarios.values() for t in c.tests}
            print(
                f"规格关联有效　{count} 个领域 · {len(catalog.paths)} 项要求 · {len(catalog.scenarios)} 个场景 · {len(tests)} 个用例入口"
            )
        return 0
    except (SpecError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    raise SystemExit(main())
