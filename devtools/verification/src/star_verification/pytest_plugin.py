"""Collect each pytest instance, without parameter values, captured output or exceptions."""

import json
from pathlib import Path
from traceback import walk_tb

import pytest


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption("--star-evidence", type=Path)
    parser.addoption("--star-omit", action="append", default=[])


def pytest_configure(config: pytest.Config) -> None:
    if path := config.getoption("--star-evidence"):
        config.pluginmanager.register(Recorder(path))


class Recorder:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.phases: dict[str, dict[str, str]] = {}
        self.lines: dict[str, int] = {}
        self.deselected: dict[str, int] = {}
        self.errors: dict[tuple[str, str], tuple[int, str]] = {}

    def pytest_collection_modifyitems(
        self, config: pytest.Config, items: list[pytest.Item]
    ) -> None:
        # pytest's native --deselect uses a prefix. A similarly named local
        # regression must still run when an external reference is excluded.
        omit = set(config.getoption("--star-omit"))
        if omit:
            removed = [item for item in items if item.nodeid.partition("[")[0] in omit]
            items[:] = [item for item in items if item.nodeid.partition("[")[0] not in omit]
            config.hook.pytest_deselected(items=removed)

    def pytest_deselected(self, items: list[pytest.Item]) -> None:
        for item in items:
            self.deselected[item.nodeid] = (item.location[1] or 0) + 1

    def pytest_collection_finish(self, session: pytest.Session) -> None:
        # Record *before* execution, so a missing call cannot be treated as a pass.
        for item in session.items:
            self.phases[item.nodeid] = {}
            self.lines[item.nodeid] = (item.location[1] or 0) + 1
        # Filtering out one parameter of a collected test leaves a gap even
        # if every remaining parameter succeeds. Whole omitted tests (e.g.
        # independent reference clients) are handled by the selected TDs.
        selected = {name.partition("[")[0] for name in self.phases}
        for name, line in self.deselected.items():
            if name.partition("[")[0] in selected:
                self.phases.setdefault(name, {})
                self.lines[name] = line

    @pytest.hookimpl(tryfirst=True)
    def pytest_runtest_makereport(self, item: pytest.Item, call: pytest.CallInfo) -> None:
        # Never format the exception. Only keep the closest frame in the test file.
        if not call.excinfo:
            return
        error = call.excinfo.value
        line = self.lines.get(item.nodeid, 0)
        while True:
            for frame, number in walk_tb(error.__traceback__):
                if Path(frame.f_code.co_filename) == item.path:
                    line = number
            # TaskGroup wraps even a single failure. For multiple independent
            # errors, avoid assigning all of them to one particular assertion.
            if not isinstance(error, BaseExceptionGroup) or len(error.exceptions) != 1:
                break
            error = error.exceptions[0]
        reason = "execution"
        if isinstance(error, (AssertionError, pytest.fail.Exception)):
            reason = "assertion"
        elif isinstance(error, TimeoutError):
            reason = "timeout"
        self.errors[item.nodeid, call.when] = line, reason

    def pytest_runtest_logreport(self, report: pytest.TestReport) -> None:
        if report.nodeid not in self.phases:
            return
        state = report.outcome
        if hasattr(report, "wasxfail") or report.skipped:
            state = "unverified"
        self.phases[report.nodeid][report.when] = state

    def pytest_sessionfinish(self, session: pytest.Session) -> None:
        rows = []
        for key, states in self.phases.items():
            status, phase = "passed", "call"
            for step in ("setup", "call", "teardown"):
                value = states.get(step)
                if value == "failed":
                    status, phase = "failed", step
                    break
                if value != "passed" and status == "passed":
                    status, phase = "unverified", step
            line, reason = self.errors.get((key, phase), (self.lines[key], ""))
            if status == "unverified":
                reason = "skipped" if phase in states else "missing"
            rows.append(
                {
                    "test": key.partition("[")[0],
                    "status": status,
                    "phase": phase,
                    "line": line,
                    "reason": reason,
                }
            )
        self.path.write_text(json.dumps(rows), encoding="utf-8")
