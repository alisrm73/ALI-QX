import argparse
import hashlib
import tempfile
import unittest
from pathlib import Path

from create_release_manifest import create_manifest


class ReleaseManifestTests(unittest.TestCase):
    def test_manifest_binds_artifact_hashes_and_source(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            files = {
                "app.apk": b"apk",
                "app.aab": b"aab",
                "sbom.spdx.json": b"sbom",
                "pubspec.lock": b"lock",
            }
            paths = {}
            for name, content in files.items():
                path = root / name
                path.write_bytes(content)
                paths[name] = str(path)
            android_dir = root / "android"
            gradle_dir = android_dir / "gradle"
            gradle_dir.mkdir(parents=True)
            gradle_lock = android_dir / "gradle.lockfile"
            gradle_lock.write_text("com.example:sample:1.2.3=runtimeClasspath\n", encoding="utf-8")
            verification_metadata = gradle_dir / "verification-metadata.xml"
            verification_metadata.write_text("<verification-metadata/>", encoding="utf-8")

            args = argparse.Namespace(
                apk=paths["app.apk"],
                aab=paths["app.aab"],
                sbom=paths["sbom.spdx.json"],
                lockfile=paths["pubspec.lock"],
                android_dir=str(android_dir),
                gradle_lock=[str(gradle_lock)],
                gradle_verification_metadata=str(verification_metadata),
                source_commit="a" * 40,
                version_name="1.2.3",
                version_code="123",
                flutter_version="3.50.2",
                java_version="21.0.x",
                android_build_tools_version="36.0.0",
            )
            result = create_manifest(args)
            self.assertEqual(result["sourceCommit"], "a" * 40)
            self.assertEqual(result["versionCode"], 123)
            self.assertEqual(result["buildToolchain"]["androidBuildTools"], "36.0.0")
            self.assertEqual(len(result["artifacts"]), 6)
            self.assertEqual(result["artifacts"][-2]["file"], "android/gradle.lockfile")
            self.assertEqual(result["artifacts"][-2]["role"], "android-gradle-dependency-lock")
            self.assertEqual(result["artifacts"][-1]["file"], "android/gradle/verification-metadata.xml")
            self.assertEqual(result["artifacts"][-1]["role"], "android-gradle-dependency-verification-metadata")
            self.assertEqual(
                result["artifacts"][0]["sha256"],
                hashlib.sha256(b"apk").hexdigest(),
            )

    def test_symlinked_gradle_lock_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            paths = {}
            for name in ("app.apk", "app.aab", "sbom.json", "pubspec.lock", "real-gradle.lockfile"):
                path = root / name
                path.write_text("x", encoding="utf-8")
                paths[name] = str(path)
            link = root / "gradle.lockfile"
            link.symlink_to(root / "real-gradle.lockfile")
            args = argparse.Namespace(
                apk=paths["app.apk"], aab=paths["app.aab"], sbom=paths["sbom.json"],
                lockfile=paths["pubspec.lock"], android_dir=str(root),
                gradle_lock=[str(link)], gradle_verification_metadata=str(root / "verification-metadata.xml"),
                source_commit="a" * 40,
                version_name="1.2.3", version_code="1", flutter_version="3.50.2",
                java_version="21.0.x", android_build_tools_version="36.0.0",
            )
            with self.assertRaisesRegex(ValueError, "symlinked Gradle lockfile"):
                create_manifest(args)

    def test_invalid_version_code_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            paths = []
            for name in ("app.apk", "app.aab", "sbom.json", "pubspec.lock"):
                path = root / name
                path.write_text("x", encoding="utf-8")
                paths.append(str(path))
            args = argparse.Namespace(
                apk=paths[0], aab=paths[1], sbom=paths[2], lockfile=paths[3],
                android_dir=str(root), gradle_lock=[str(root / "gradle.lockfile")],
                gradle_verification_metadata=str(root / "gradle" / "verification-metadata.xml"),
                source_commit="a" * 40, version_name="1.2.3", version_code="0",
                flutter_version="3.50.2", java_version="21.0.x",
                android_build_tools_version="36.0.0",
            )
            with self.assertRaisesRegex(ValueError, "positive integer"):
                create_manifest(args)


if __name__ == "__main__":
    unittest.main()
