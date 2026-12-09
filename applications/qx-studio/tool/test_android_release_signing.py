import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from configure_android_release_signing import configure_gradle


class AndroidReleaseSigningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.keystore = self.root / "release-upload.jks"
        self.keystore.write_bytes(b"synthetic-keystore-fixture")
        self.env = {
            "QX_ANDROID_KEYSTORE_PATH": str(self.keystore),
            "QX_ANDROID_KEY_ALIAS": "qx-upload",
            "QX_ANDROID_STORE_PASSWORD": "test-store-secret",
            "QX_ANDROID_KEY_PASSWORD": "test-key-secret",
        }

    def tearDown(self):
        self.temp.cleanup()

    def test_kotlin_gradle_dsl_uses_environment_secrets_only(self):
        gradle = self.root / "build.gradle.kts"
        gradle.write_text('android {\\n    buildTypes {\\n        getByName("release") {}\\n    }\\n}\\n', encoding="utf-8")
        configure_gradle(gradle, self.env)
        content = gradle.read_text(encoding="utf-8")
        self.assertIn('create("qxRelease")', content)
        self.assertIn('System.getenv("QX_ANDROID_STORE_PASSWORD")', content)
        self.assertIn('signingConfig = signingConfigs.getByName("qxRelease")', content)
        self.assertNotIn("test-store-secret", content)
        self.assertNotIn("test-key-secret", content)

    def test_groovy_gradle_dsl_uses_environment_secrets_only(self):
        gradle = self.root / "build.gradle"
        gradle.write_text("android {\\n  buildTypes {\\n    release {}\\n  }\\n}\\n", encoding="utf-8")
        configure_gradle(gradle, self.env)
        content = gradle.read_text(encoding="utf-8")
        self.assertIn("qxRelease {", content)
        self.assertIn("System.getenv('QX_ANDROID_STORE_PASSWORD')", content)
        self.assertIn("signingConfig signingConfigs.qxRelease", content)
        self.assertNotIn("test-store-secret", content)

    def test_missing_secret_fails_closed(self):
        gradle = self.root / "build.gradle.kts"
        gradle.write_text('android { buildTypes { getByName("release") {} } }', encoding="utf-8")
        incomplete = dict(self.env)
        incomplete.pop("QX_ANDROID_KEY_PASSWORD")
        with self.assertRaisesRegex(ValueError, "QX_ANDROID_KEY_PASSWORD"):
            configure_gradle(gradle, incomplete)

    def test_symlink_keystore_is_rejected(self):
        link = self.root / "linked-keystore.jks"
        link.symlink_to(self.keystore)
        env = dict(self.env)
        env["QX_ANDROID_KEYSTORE_PATH"] = str(link)
        gradle = self.root / "build.gradle.kts"
        gradle.write_text('android { buildTypes { getByName("release") {} } }', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "regular file"):
            configure_gradle(gradle, env)

    def test_duplicate_injection_is_rejected(self):
        gradle = self.root / "build.gradle.kts"
        gradle.write_text('android { buildTypes { getByName("release") {} } }', encoding="utf-8")
        configure_gradle(gradle, self.env)
        with self.assertRaisesRegex(ValueError, "already present"):
            configure_gradle(gradle, self.env)


if __name__ == "__main__":
    unittest.main()
