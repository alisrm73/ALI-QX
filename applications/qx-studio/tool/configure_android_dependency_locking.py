#!/usr/bin/env python3
"""Inject idempotent dependency locking and a non-building verifier into Android Gradle."""
from __future__ import annotations

import argparse
from pathlib import Path


MARKER = "// QX_ANDROID_DEPENDENCY_LOCKING_V1"
BLOCKS = {
    "build.gradle.kts": f"""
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

val qxRootProject = project
tasks.register("qxVerifyAllLocks") {{
    group = "verification"
    description = "Resolve locked dependency graphs without selecting Android artifact variants or building an APK."
    doLast {{
        qxRootProject.allprojects.forEach {{ lockedProject ->
            lockedProject.buildscript.configurations
                .filter {{
                    val configurationName = it.name.lowercase()
                    it.isCanBeResolved &&
                        !configurationName.contains("androidtest") &&
                        !configurationName.contains("unittest")
                }}
                .forEach {{ it.incoming.resolutionResult.allComponents }}
            lockedProject.configurations
                .filter {{
                    val configurationName = it.name.lowercase()
                    it.isCanBeResolved &&
                        !configurationName.contains("androidtest") &&
                        !configurationName.contains("unittest")
                }}
                .forEach {{ it.incoming.resolutionResult.allComponents }}
        }}
    }}
}}
""",
    "build.gradle": f"""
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

def qxRootProject = project
tasks.register("qxVerifyAllLocks") {{
    group = "verification"
    description = "Resolve locked production and non-test configurations without building or signing an APK."
    doLast {{
        qxRootProject.allprojects.each {{ lockedProject ->
            lockedProject.buildscript.configurations
                .findAll {{
                    def configurationName = it.name.toLowerCase()
                    it.canBeResolved &&
                        !configurationName.contains("androidtest") &&
                        !configurationName.contains("unittest")
                }}
                .each {{ it.incoming.resolutionResult.allComponents }}
            lockedProject.configurations
                .findAll {{
                    def configurationName = it.name.toLowerCase()
                    it.canBeResolved &&
                        !configurationName.contains("androidtest") &&
                        !configurationName.contains("unittest")
                }}
                .each {{ it.incoming.resolutionResult.allComponents }}
        }}
    }}
}}
""",
}


def configure(path: Path) -> bool:
    if path.is_symlink():
        raise ValueError("refusing symlinked Android root Gradle file")
    if not path.is_file() or path.name not in BLOCKS:
        raise ValueError("expected an existing Android root build.gradle or build.gradle.kts")
    content = path.read_text(encoding="utf-8")
    if MARKER in content:
        expected = BLOCKS[path.name].strip()
        if content.count(MARKER) != 1 or expected not in content:
            raise ValueError("existing QX Gradle locking marker is incomplete, altered, or duplicated")
        return False
    path.write_text(content.rstrip() + "\n" + BLOCKS[path.name].lstrip(), encoding="utf-8")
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
