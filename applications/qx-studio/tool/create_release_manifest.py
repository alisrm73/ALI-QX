#!/usr/bin/env python3
"""Create a deterministic release manifest for ALI-QX Android deliverables."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


def describe(path: Path, role: str, media_type: str, file_name: str | None = None) -> dict:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            size += len(chunk)
    return {
        "file": file_name or path.name,
        "role": role,
        "mediaType": media_type,
        "sizeBytes": size,
        "sha256": digest.hexdigest(),
    }


def create_manifest(args: argparse.Namespace) -> dict:
    if not args.source_commit or len(args.source_commit) not in (40, 64):
        raise ValueError("source commit must be a full 40- or 64-character Git object ID")
    if not args.version_code.isdigit() or int(args.version_code) < 1:
        raise ValueError("version code must be a positive integer")
    if not args.version_name or any(ch in args.version_name for ch in "\r\n\0"):
        raise ValueError("version name is invalid")

    artifacts = [
        describe(Path(args.apk), "android-apk", "application/vnd.android.package-archive"),
        describe(Path(args.aab), "android-app-bundle", "application/octet-stream"),
        describe(Path(args.sbom), "software-bill-of-materials", "application/spdx+json"),
        describe(Path(args.lockfile), "flutter-dependency-lock", "text/plain"),
    ]
    android_dir = Path(args.android_dir).resolve()
    gradle_locks = list(getattr(args, "gradle_lock", []))
    if not gradle_locks:
        raise ValueError("at least one Android Gradle dependency lockfile is required")
    for lock_path in sorted(gradle_locks):
        candidate = Path(lock_path)
        if candidate.is_symlink():
            raise ValueError(f"refusing symlinked Gradle lockfile: {candidate}")
        resolved = candidate.resolve()
        try:
            relative = resolved.relative_to(android_dir)
        except ValueError as exc:
            raise ValueError("Gradle lockfiles must be inside the generated Android directory") from exc
        if resolved.name not in {"gradle.lockfile", "buildscript-gradle.lockfile"} or not resolved.is_file():
            raise ValueError(f"invalid or missing Gradle lockfile: {resolved}")
        artifacts.append(
            describe(
                resolved,
                "android-gradle-dependency-lock",
                "text/plain",
                file_name=f"android/{relative.as_posix()}",
            )
        )
    verification_candidate = Path(args.gradle_verification_metadata)
    if verification_candidate.is_symlink():
        raise ValueError("refusing symlinked Gradle verification metadata")
    verification_path = verification_candidate.resolve()
    try:
        verification_relative = verification_path.relative_to(android_dir)
    except ValueError as exc:
        raise ValueError("Gradle verification metadata must be inside the generated Android directory") from exc
    if verification_path.name != "verification-metadata.xml" or not verification_path.is_file():
        raise ValueError(f"invalid or missing Gradle verification metadata: {verification_path}")
    artifacts.append(
        describe(
            verification_path,
            "android-gradle-dependency-verification-metadata",
            "application/xml",
            file_name=f"android/{verification_relative.as_posix()}",
        )
    )
    return {
        "schemaVersion": 1,
        "product": "ALI-QX / QX Studio",
        "sourceCommit": args.source_commit,
        "versionName": args.version_name,
        "versionCode": int(args.version_code),
        "buildToolchain": {
            "flutter": args.flutter_version,
            "java": args.java_version,
            "androidBuildTools": args.android_build_tools_version,
        },
        "artifacts": artifacts,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--aab", required=True)
    parser.add_argument("--sbom", required=True)
    parser.add_argument("--lockfile", required=True)
    parser.add_argument("--android-dir", required=True)
    parser.add_argument("--gradle-lock", action="append", required=True)
    parser.add_argument("--gradle-verification-metadata", required=True)
    parser.add_argument("--source-commit", required=True)
    parser.add_argument("--version-name", required=True)
    parser.add_argument("--version-code", required=True)
    parser.add_argument("--flutter-version", required=True)
    parser.add_argument("--java-version", required=True)
    parser.add_argument("--android-build-tools-version", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    manifest = create_manifest(args)
    Path(args.output).write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
