#!/usr/bin/env python3
"""Inject secret-free Gradle signing configuration into a generated Android project."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from typing import Mapping

MARKER = "// QX_RELEASE_SIGNING_CONFIG_BEGIN"


def _required(env: Mapping[str, str], name: str) -> str:
    value = env.get(name, "")
    if not value or value.strip() != value or any(ch in value for ch in "\0\r\n"):
        raise ValueError(f"{name} must be provided as a single-line environment value")
    return value


def configure_gradle(gradle_path: str | Path, env: Mapping[str, str] | None = None) -> Path:
    env = os.environ if env is None else env
    path = Path(gradle_path)
    if path.is_symlink() or not path.is_file():
        raise ValueError("Generated app Gradle file must be a regular, non-symlink file")

    keystore = Path(_required(env, "QX_ANDROID_KEYSTORE_PATH"))
    if not keystore.is_absolute() or keystore.is_symlink() or not keystore.is_file():
        raise ValueError("QX_ANDROID_KEYSTORE_PATH must reference an existing absolute regular file")
    if keystore.stat().st_size == 0:
        raise ValueError("Android release keystore is empty")

    _required(env, "QX_ANDROID_KEY_ALIAS")
    _required(env, "QX_ANDROID_STORE_PASSWORD")
    _required(env, "QX_ANDROID_KEY_PASSWORD")

    source = path.read_text(encoding="utf-8")
    if MARKER in source:
        raise ValueError("Release signing configuration is already present")
    if not re.search(r"\bandroid\s*\{", source) or not re.search(r"\bbuildTypes\s*\{", source):
        raise ValueError("Generated Gradle file does not contain the expected Android buildTypes block")

    if path.suffix == ".kts":
        block = r'''
// QX_RELEASE_SIGNING_CONFIG_BEGIN
android {
    signingConfigs {
        create("qxRelease") {
            storeFile = file(System.getenv("QX_ANDROID_KEYSTORE_PATH") ?: error("QX_ANDROID_KEYSTORE_PATH is required"))
            storePassword = System.getenv("QX_ANDROID_STORE_PASSWORD") ?: error("QX_ANDROID_STORE_PASSWORD is required")
            keyAlias = System.getenv("QX_ANDROID_KEY_ALIAS") ?: error("QX_ANDROID_KEY_ALIAS is required")
            keyPassword = System.getenv("QX_ANDROID_KEY_PASSWORD") ?: error("QX_ANDROID_KEY_PASSWORD is required")
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("qxRelease")
        }
    }
}
// QX_RELEASE_SIGNING_CONFIG_END
'''
    elif path.suffix == ".gradle":
        block = r'''
// QX_RELEASE_SIGNING_CONFIG_BEGIN
android {
    signingConfigs {
        qxRelease {
            storeFile file(System.getenv("QX_ANDROID_KEYSTORE_PATH") ?: throw new GradleException("QX_ANDROID_KEYSTORE_PATH is required"))
            storePassword System.getenv("QX_ANDROID_STORE_PASSWORD") ?: throw new GradleException("QX_ANDROID_STORE_PASSWORD is required")
            keyAlias System.getenv("QX_ANDROID_KEY_ALIAS") ?: throw new GradleException("QX_ANDROID_KEY_ALIAS is required")
            keyPassword System.getenv("QX_ANDROID_KEY_PASSWORD") ?: throw new GradleException("QX_ANDROID_KEY_PASSWORD is required")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.qxRelease
        }
    }
}
// QX_RELEASE_SIGNING_CONFIG_END
'''
    else:
        raise ValueError("Only generated build.gradle or build.gradle.kts files are supported")

    path.write_text(source.rstrip() + "\n" + block.lstrip(), encoding="utf-8")
    return path


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: configure_android_release_signing.py <generated-app-build.gradle[.kts]>", file=sys.stderr)
        return 2
    try:
        configure_gradle(sys.argv[1])
    except (OSError, ValueError) as exc:
        print(f"Release signing configuration rejected: {exc}", file=sys.stderr)
        return 2
    print("Release signing configuration installed; key material and passwords were not written to Gradle files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
