#!/usr/bin/env python3
"""Ensure generated Flutter Android plugin resolution includes Maven Central."""
from __future__ import annotations

import argparse
import re
from pathlib import Path


MARKER = "// QX_PLUGIN_REPOSITORIES_V1"
REPOSITORIES_PATTERN = re.compile(
    r"(pluginManagement\\s*\\{[\\s\\S]*?repositories\\s*\\{)([\\s\\S]*?)(\\n[ \\t]*\\})",
)


def configure(path: Path) -> bool:
    if path.is_symlink():
        raise ValueError("refusing symlinked generated Android settings file")
    if not path.is_file() or path.name not in ("settings.gradle.kts", "settings.gradle"):
        raise ValueError("expected an existing generated settings.gradle or settings.gradle.kts")
    content = path.read_text(encoding="utf-8")
    if MARKER in content:
        if content.count(MARKER) != 1 or "mavenCentral()" not in content:
            raise ValueError("existing repository marker is incomplete, altered, or duplicated")
        return False

    match = REPOSITORIES_PATTERN.search(content)
    if not match:
        raise ValueError("generated settings file has no recognized pluginManagement.repositories block")
    repositories = match.group(2)
    if re.search(r"(?m)^\\s*mavenCentral\\s*\\(\\s*\\)\\s*$", repositories):
        return False

    replacement = match.group(1) + repositories.rstrip() + "\\n        mavenCentral()\\n        " + MARKER + match.group(3)
    updated = content[:match.start()] + replacement + content[match.end():]
    if updated.count("pluginManagement") < 1 or updated.count(MARKER) != 1:
        raise ValueError("generated plugin repository update failed structural verification")
    path.write_text(updated, encoding="utf-8")
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("settings_file", type=Path)
    args = parser.parse_args()
    changed = configure(args.settings_file)
    print("Maven Central added to generated plugin repositories." if changed else "Generated plugin repositories already include Maven Central.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
