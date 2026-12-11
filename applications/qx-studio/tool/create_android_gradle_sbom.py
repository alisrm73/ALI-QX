#!/usr/bin/env python3
"""Generate an SPDX 2.3 SBOM from strictly verified Android Gradle lockfiles.

The lockfiles are produced after Gradle resolves every supported configuration.
This generator deliberately records locked Maven coordinates rather than relying
on filesystem heuristics to rediscover dependencies in Gradle's artifact cache.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote


LOCK_ENTRY = re.compile(r"^([^#=\s:]+):([^:=\s]+):([^=\s]+)=")


def locked_coordinates(android_dir: Path) -> set[tuple[str, str, str]]:
    mirror = android_dir / "qx-gradle-locks"
    if mirror.is_symlink() or not mirror.is_dir():
        raise ValueError("Android Gradle lock mirror is missing or symlinked")
    coordinates: set[tuple[str, str, str]] = set()
    for lockfile in mirror.rglob("*gradle.lockfile"):
        if lockfile.is_symlink() or not lockfile.is_file():
            raise ValueError(f"refusing invalid Gradle lockfile: {lockfile}")
        for line in lockfile.read_text(encoding="utf-8").splitlines():
            match = LOCK_ENTRY.match(line.strip())
            if match:
                coordinates.add(match.groups())
    if not coordinates:
        raise ValueError("No Maven coordinates were found in Android Gradle lockfiles.")
    return coordinates


def package_entry(coordinate: tuple[str, str, str]) -> dict:
    group, artifact, version = coordinate
    purl = (
        "pkg:maven/"
        + quote(group, safe=".-_~")
        + "/"
        + quote(artifact, safe=".-_~")
        + "@"
        + quote(version, safe=".-_~")
    )
    stable_key = ":".join(coordinate).encode("utf-8")
    spdx_id = "SPDXRef-Package-" + hashlib.sha256(stable_key).hexdigest()[:20]
    return {
        "name": f"{group}:{artifact}",
        "SPDXID": spdx_id,
        "versionInfo": version,
        "downloadLocation": "NOASSERTION",
        "filesAnalyzed": False,
        "licenseConcluded": "NOASSERTION",
        "licenseDeclared": "NOASSERTION",
        "copyrightText": "NOASSERTION",
        "externalRefs": [{
            "referenceCategory": "PACKAGE-MANAGER",
            "referenceType": "purl",
            "referenceLocator": purl,
        }],
    }


def generate(android_dir: Path, output_path: Path) -> int:
    coordinates = sorted(locked_coordinates(android_dir))
    packages = [package_entry(item) for item in coordinates]
    document = {
        "spdxVersion": "SPDX-2.3",
        "dataLicense": "CC0-1.0",
        "SPDXID": "SPDXRef-DOCUMENT",
        "name": "ALI-QX Android Gradle locked dependencies",
        "documentNamespace": (
            "urn:uuid:"
            + (lambda value: f"{value[:8]}-{value[8:12]}-{value[12:16]}-{value[16:20]}-{value[20:32]}")(
                hashlib.sha256(
                    json.dumps(coordinates, separators=(",", ":")).encode("utf-8")
                ).hexdigest()[:32]
            )
        ),
        "creationInfo": {
            "creators": ["Tool: ALI-QX-Gradle-Lockfile-SBOM/1.0"],
            "created": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        },
        "packages": packages,
        "relationships": [{
            "spdxElementId": "SPDXRef-DOCUMENT",
            "relationshipType": "DESCRIBES",
            "relatedSpdxElement": package["SPDXID"],
        } for package in packages],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(document, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return len(packages)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    count = generate(args.android_dir, args.output)
    print(f"Generated SPDX 2.3 SBOM with {count} Maven packages from verified Gradle lockfiles.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
