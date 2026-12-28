"""Compare independently sourced links and optional per-instance results. No test execution."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

STATUSES = ("passed", "failed", "unverified")


def unique_keys(pairs: list[tuple[str, object]]) -> dict:
    result = dict(pairs)
    if len(pairs) != len(result):
        raise ValueError("duplicate key")
    return result


def valid_id(value: object) -> bool:
    return isinstance(value, str) and bool(value) and value == value.strip()


def read_map(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
    if not isinstance(data, dict) or not all(valid_id(name) for name in data):
        raise ValueError("expected an object with nonempty identifiers")
    return data


def links(path: Path) -> dict[str, set[str]]:
    data = read_map(path)
    for targets in data.values():
        if not isinstance(targets, list) or not all(valid_id(item) for item in targets):
            raise ValueError("expected a list of target identifiers")
        if len(set(targets)) != len(targets):
            raise ValueError("duplicate target for one source")
    return {name: set(items) for name, items in data.items()}


def difference(left: dict, right: dict) -> dict[str, list[str]]:
    return {
        name: sorted(items - right.get(name, set()))
        for name, items in left.items()
        if name not in right or not items <= right[name]
    }


def compare(expected: dict, actual: dict, results: dict | None) -> tuple[dict, bool]:
    if not expected:
        raise ValueError("empty scope")
    report = {
        "missing": difference(expected, actual),
        "extra": difference(actual, expected),
        "empty": sorted({key for side in (expected, actual) for key in side if not side[key]}),
    }
    issue = any(report.values())
    report["evidence"] = None
    if results is not None:
        if any(status not in STATUSES for status in results.values()):
            raise ValueError("unknown evidence status")
        # Keep the independent denominator even when discovery silently dropped a target.
        required = set().union(*expected.values())
        groups = {state: [] for state in STATUSES}
        for item in sorted(required):
            groups[results.get(item, "unverified")].append(item)
        outside = {key: results[key] for key in results.keys() - required}
        report["evidence"] = {**groups, "outside": outside}
        issue |= bool(groups["unverified"]) or any(s != "passed" for s in results.values())
    return report, issue


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("expected", type=Path, help="source to required targets (JSON object)")
    parser.add_argument("actual", type=Path, help="source to observed targets (JSON object)")
    parser.add_argument("--results", type=Path, help="target to instance status in one run")
    args = parser.parse_args()
    try:
        report, issue = compare(
            links(args.expected),
            links(args.actual),
            read_map(args.results) if args.results else None,
        )
    except (OSError, ValueError) as error:
        print(f"Invalid input ({error})", file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
    return int(issue)


if __name__ == "__main__":
    sys.exit(main())
