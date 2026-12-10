#!/usr/bin/env python3
"""Verify that Syft's SPDX output includes packages from Android Gradle lockfiles."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


LOCK_ENTRY = re.compile(r"^([^#=\s:]+):([^:=\s]+):([^=\s]+)=")


def locked_coordinates(android_dir: Path) -> set[tuple[str, str, str]]:
    coordinates: set[tuple[str, str, str]] = set()
    mirror = android_dir / "qx-gradle-locks"
    for lockfile in mirror.rglob("*gradle.lockfile"):
        for line in lockfile.read_text(encoding="utf-8").splitlines():
            match = LOCK_ENTRY.match(line.strip())
            if match:
                coordinates.add(match.groups())
    return coordinates


def sbom_coordinates(sbom_path: Path) -> set[tuple[str, str, str]]:
    document = json.loads(sbom_path.read_text(encoding="utf-8"))
    found: set[tuple[str, str, str]] = set()
    for package in document.get("packages", []):
        version = package.get("versionInfo")
        for reference in package.get("externalRefs", []):
            locator = reference.get("referenceLocator", "")
            if reference.get("referenceType") != "purl" or not locator.startswith("pkg:maven/"):
                continue
            body = locator.removeprefix("pkg:maven/").split("?", 1)[0]
            coordinate, separator, version_part = body.partition("@")
            if not separator:
                continue
            group, slash, artifact = coordinate.rpartition("/")
            if slash and version_part == version:
                found.add((group, artifact, version_part))
    return found


def verify(android_dir: Path, sbom_path: Path) -> tuple[int, int]:
    locked = locked_coordinates(android_dir)
    if not locked:
        raise ValueError("No Maven coordinates were found in Android gradle.lockfile files.")
    cataloged = sbom_coordinates(sbom_path)
    matched = locked & cataloged
    missing = locked - cataloged
    if missing:
        sample = ", ".join(":".join(item) for item in sorted(missing)[:5])
        raise ValueError(
            f"SBOM is missing {len(missing)} of {len(locked)} locked Maven coordinates; "
            f"examples: {sample}"
        )
    return len(locked), len(matched)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-dir", required=True, type=Path)
    parser.add_argument("--sbom", required=True, type=Path)
    args = parser.parse_args()
    locked_count, matched_count = verify(args.android_dir, args.sbom)
    print(
        "Android Gradle SBOM coverage: "
        f"{matched_count} matched Maven coordinates across {locked_count} locked coordinates."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
