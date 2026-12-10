#!/usr/bin/env python3
"""Inject idempotent Gradle dependency locking into generated Android root build files."""
from __future__ import annotations

import argparse
from pathlib import Path


MARKER = "// QX_ANDROID_DEPENDENCY_LOCKING_V1"
BLOCK = f"""
{MARKER}
allprojects {{
    dependencyLocking {{
        lockAllConfigurations()
        if (System.getenv("QX_GRADLE_LOCK_STRICT") == "true") {{
            lockMode = org.gradle.api.artifacts.dsl.LockMode.STRICT
        }}
    }}
    buildscript.configurations.getByName("classpath").resolutionStrategy.activateDependencyLocking()
}}
"""


def configure(path: Path) -> bool:
    if path.is_symlink():
        raise ValueError("refusing symlinked Android root Gradle file")
    if not path.is_file() or path.name not in {"build.gradle", "build.gradle.kts"}:
        raise ValueError("expected an existing Android root build.gradle or build.gradle.kts")
    content = path.read_text(encoding="utf-8")
    if MARKER in content:
        if content.count(MARKER) != 1 or "lockAllConfigurations()" not in content:
            raise ValueError("existing QX Gradle locking marker is incomplete or duplicated")
        return False
    path.write_text(content.rstrip() + "\n" + BLOCK.lstrip(), encoding="utf-8")
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("gradle_file", type=Path)
    args = parser.parse_args()
    changed = configure(args.gradle_file)
    print("Android Gradle dependency locking configured." if changed else "Android Gradle dependency locking already configured.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
