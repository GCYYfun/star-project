"""Workspace ownership, declared dependencies and actual imports must agree."""

import ast
import json
import re
import tomllib
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODEL = "star-model"
SWP = "star-world-protocol"
HARBOR = {"star-agent", "star-gateway", "star-link", MODEL}
PROJECTS = {
    MODEL: ("packages/star-model", set()),
    SWP: ("packages/star-world-protocol", set()),
    "star-world": ("packages/star-world", set()),
    "star-agent": ("packages/star-agent", {MODEL, SWP}),
    "star-gateway": ("apps/star-gateway", {MODEL, SWP}),
    "star-game": ("apps/star-game", {SWP}),
    "star-link": ("apps/star-link", {SWP}),
    "star-launcher": ("devtools/launcher", set()),
    "star-observability": ("devtools/observability", set()),
    "star-verification": ("devtools/verification", set()),
    "star-benchmarks": ("benchmarks", {"star-agent", "star-game", "star-gateway", MODEL, SWP}),
}
FRONTENDS = {
    "@star/swp": ("packages/star-world-protocol/typescript", set()),
    "@star/contacts": ("apps/star-link/typescript", {"@star/swp"}),
    "@star/link": ("apps/star-link/web", {"@star/swp", "@star/contacts"}),
    "@star/game": ("apps/star-game/web", {"@star/swp", "@star/contacts"}),
}


def config(folder):
    return tomllib.loads((ROOT / folder / "pyproject.toml").read_text())


def internal(requirements):
    return {
        match[0]
        for requirement in requirements
        if (match := re.match(r"star-[a-z-]+", requirement))
    }


def imports(path):
    for stmt in ast.walk(ast.parse(path.read_text())):
        if isinstance(stmt, ast.Import):
            yield from (alias.name for alias in stmt.names)
        elif isinstance(stmt, ast.ImportFrom) and stmt.level == 0:
            yield stmt.module


def check_source(folder, owner, allowed, *, exclude=None):
    sources = [p for p in folder.rglob("*.py") if exclude not in p.parents]
    assert sources, folder
    for path in sources:
        for module in imports(path):
            top = module.split(".")[0].replace("_", "-")
            assert top not in {
                "examples",
                "main",
                "runtime",
                "tests",
                "devtools",
                "apps",
                "packages",
                "benchmarks",
            }, (path, module)
            if not top.startswith("star-") or top == owner:
                continue
            assert top in allowed, (path, module)
            if "." in module:
                assert module in {"star_gateway.directory", "star_harbor.policy"}, (path, module)


def test_workspace_membership():
    uv = config(".")["tool"]["uv"]
    assert set(uv["workspace"]["members"]) == {folder for folder, _ in PROJECTS.values()}
    assert uv["sources"] == {name: {"workspace": True} for name in PROJECTS}


@pytest.mark.parametrize("name", PROJECTS)
def test_project_boundaries(name):
    folder, allowed = PROJECTS[name]
    project = config(folder)["project"]
    assert project["name"] == name
    assert internal(project["dependencies"]) == allowed
    if name == "star-benchmarks":
        assert any(req.startswith("star-game[harbor]") for req in project["dependencies"])
        allowed = allowed | {"star-harbor"}
    source = ROOT / folder / "src"
    if name == "star-game":
        node = source / "star_game/node"
        assert internal(project["optional-dependencies"]["node"]) == {"star-gateway"}
        check_source(node, name, allowed | {"star-gateway"})
        check_source(source, name, allowed, exclude=node)
    else:
        check_source(source, name, allowed)


def test_harbor_is_an_optional_game_deployment():
    folder, base = PROJECTS["star-game"]
    extras = config(folder)["project"]["optional-dependencies"]
    assert internal(extras["harbor"]) == HARBOR
    check_source(
        ROOT / folder / "worlds/harbor/star_harbor", "star-harbor", base | HARBOR | {"star-game"}
    )


@pytest.mark.parametrize("name", FRONTENDS)
def test_browser_dependency_boundaries(name):
    folder, allowed = FRONTENDS[name]
    manifest = json.loads((ROOT / folder / "package.json").read_text())
    assert manifest["name"] == name
    deps = {k: v for k, v in manifest["dependencies"].items() if k.startswith("@star/")}
    assert deps == dict.fromkeys(allowed, "workspace:*")


def repository_documents():
    yield ROOT / "README.md"
    yield ROOT / "AGENTS.md"
    for section in (
        "packages",
        "apps",
        "aui",
        "devtools",
        "benchmarks",
        "docs",
        "examples",
        "specs",
    ):
        for folder, dirs, files in (ROOT / section).walk():
            dirs[:] = [
                d
                for d in dirs
                if d not in {"node_modules", "dist", "build"} and not d.startswith(".")
            ]
            for file in files:
                # examples/sdk.md is resolved inside the ZIP, which has its own layout.
                if file.endswith(".md") and folder / file != ROOT / "examples/sdk.md":
                    yield folder / file


def markdown_anchors(text: str) -> set[str]:
    # The workspace uses hash headings. Ignore sample headings inside code blocks.
    plain = re.sub(r"^```.*?^```[ \t]*$", "", text, flags=re.M | re.S)
    anchors = set(re.findall(r'<(?:a|h[1-6])\s+(?:name|id)="([^"]+)"', plain))
    for title in re.findall(r"^#{1,6}[ \t]+(.+)$", plain, re.M):
        title = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", title)
        base = re.sub(r"[^\w -]", "", title.strip().lower()).replace(" ", "-")
        anchor = base
        suffix = 0
        while anchor in anchors:
            suffix += 1
            anchor = f"{base}-{suffix}"
        anchors.add(anchor)
    return anchors


def test_repository_document_links():
    for document in repository_documents():
        for link in re.findall(r"\]\(([^)]+)\)", document.read_text()):
            path, _, fragment = link.partition("#")
            if "://" in path or path.startswith("mailto:"):
                continue
            target = (document.parent / unquote(path)).resolve() if path else document
            assert target.is_relative_to(ROOT) and target.exists(), (document, link)
            if fragment and target.suffix == ".md":
                assert unquote(fragment) in markdown_anchors(target.read_text()), (document, link)
            elif match := re.fullmatch(r"L(\d+)(?:-L(\d+))?", fragment):
                first, last = int(match[1]), int(match[2] or match[1])
                assert 1 <= first <= last <= len(target.read_text().splitlines()), (document, link)


def test_specification_traceability():
    """Validate the same specification graph used by local and CI acceptance runs."""
    from star_verification.catalog import load

    catalog = load(ROOT)
    assert catalog.scenarios

    # A shared test must point back to every scenario that depends on it.
    # Check the published selectors against the actual project, including
    # cases that predate numbered proposals.
    expected = defaultdict(list)
    for case in catalog.scenarios.values():
        keys = [case.id, case.design, "TD-" + case.design[3:], *case.requirements, *case.tests]
        keys.extend(f"{case.design}/{clause}" for clause in case.clauses)
        for key in keys:
            expected[key].append(case.id)
    for key, ids in expected.items():
        assert sorted(case.id for case in catalog.select(key)) == sorted(ids), key
