#!/usr/bin/env python3
"""Validate generated Gradle dependency verification metadata and SHA-256 entries."""
from __future__ import annotations

import argparse
import re
import xml.etree.ElementTree as ET
from pathlib import Path


SHA256 = re.compile(r"^[0-9a-fA-F]{64}$")


def verify(path: Path) -> int:
    if path.is_symlink() or not path.is_file():
        raise ValueError("Gradle verification metadata is missing or symlinked")
    root = ET.parse(path).getroot()
    if root.tag.rsplit("}", 1)[-1] != "verification-metadata":
        raise ValueError("unexpected Gradle verification metadata root element")
    entries = root.findall(".//{*}sha256")
    if not entries:
        raise ValueError("Gradle verification metadata contains no SHA-256 checksums")
    for entry in entries:
        value = entry.get("value", "")
        if not SHA256.fullmatch(value):
            raise ValueError("Gradle verification metadata contains an invalid SHA-256 value")
    return len(entries)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("metadata", type=Path)
    args = parser.parse_args()
    count = verify(args.metadata)
    print(f"Gradle dependency verification metadata: {count} SHA-256 entries verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
