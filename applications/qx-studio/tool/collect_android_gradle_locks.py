#!/usr/bin/env python3
"""Mirror generated Gradle lockfiles into the Android source tree for SBOM scanning."""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path


LOCK_NAMES = {"gradle.lockfile", "buildscript-gradle.lockfile"}


def collect(android_dir: Path, pub_cache: Path) -> list[Path]:
    android_dir = android_dir.resolve()
    pub_cache = pub_cache.resolve()
    mirror = android_dir / "qx-gradle-locks"
    if mirror.is_symlink():
        raise ValueError("refusing symlinked Android Gradle lock mirror")
    if mirror.exists():
        if not mirror.is_dir():
            raise ValueError("Android Gradle lock mirror is not a directory")
        shutil.rmtree(mirror)
    mirror.mkdir(mode=0o700)

    sources: dict[Path, Path] = {}
    for root, prefix in ((android_dir, Path("android")), (pub_cache, Path("pub-cache"))):
        if not root.is_dir():
            continue
        for source in root.rglob("*gradle.lockfile"):
            if "qx-gradle-locks" in source.parts:
                continue
            if source.name not in LOCK_NAMES:
                continue
            if source.is_symlink():
                raise ValueError(f"refusing symlinked Gradle lockfile: {source}")
            if not source.is_file():
                continue
            resolved = source.resolve()
            try:
                relative = resolved.relative_to(root)
            except ValueError as exc:
                raise ValueError(f"lockfile escaped its scan root: {source}") from exc
            sources[resolved] = prefix / relative

    copied: list[Path] = []
    for source, relative in sorted(sources.items(), key=lambda item: item[1].as_posix()):
        destination = mirror / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        copied.append(destination)
    if not copied:
        raise ValueError("Gradle did not generate any dependency lockfiles.")
    return copied


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-dir", required=True, type=Path)
    parser.add_argument("--pub-cache", required=True, type=Path)
    args = parser.parse_args()
    copied = collect(args.android_dir, args.pub_cache)
    print(f"Mirrored {len(copied)} Gradle lockfiles into {args.android_dir / 'qx-gradle-locks'}.")
    for path in copied:
        print(path.relative_to(args.android_dir.resolve()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
