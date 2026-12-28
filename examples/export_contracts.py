"""Export portable public profiles directly from the installed SDK and registered providers."""

import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def bundle() -> dict[str, bytes]:
    """Materialize the public release in memory. Never archive a directory on disk."""
    from star_game.node.export import catalogs as ac_catalogs
    from star_harbor.export import catalogs
    from star_harbor.profile.export import catalogs as profile_catalogs
    from star_world_protocol import SUBPROTOCOL, catalog_schema, quic, wire_schema

    binary = quic.protobuf_contract()
    files = {
        "swp.proto": binary.source.encode(),
        "swp.pb": binary.descriptor_set,
        "check_contracts.py": Path(__file__).with_name("check_contracts.py").read_bytes(),
        "README.md": Path(__file__).with_name("contracts.md").read_bytes(),
    }
    documents = {
        "pb1.bindings": binary.bindings,
        "frames": quic.wire_examples(),
        "ws.schema": wire_schema(SUBPROTOCOL),
        "interaction.schema": wire_schema(quic.INTERACTION),
        "observation.schema": wire_schema(quic.OBSERVABILITY),
        "catalog.schema": catalog_schema(),
        **catalogs(),
        **{f"ac/1/{name}": spec for name, spec in ac_catalogs().items()},
        **{f"ac/1/{Path(path).stem}": spec for path, spec in profile_catalogs().items()},
    }
    for name, doc in documents.items():
        files[f"{name}.json"] = (json.dumps(doc, indent=2, ensure_ascii=False) + "\n").encode()
    return checksummed(files)


def checksummed(files: dict[str, bytes]) -> dict[str, bytes]:
    manifest = "".join(
        f"{hashlib.sha256(data).hexdigest()}  {name}\n" for name, data in sorted(files.items())
    ).encode()
    return {**files, "SHA256SUMS": manifest}


def write_archive(destination: Path, files: dict[str, bytes]):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w") as package:
        for name, data in sorted(files.items()):
            package.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


def export(directory: Path, *, archive: Path | None = None):
    files = bundle()
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        path = directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    if archive:
        write_archive(archive, files)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--archive", type=Path, help="Also write a reproducible ZIP file")
    args = parser.parse_args()
    export(args.directory, archive=args.archive)
