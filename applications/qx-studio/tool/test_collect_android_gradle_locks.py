import tempfile
import unittest
from pathlib import Path

from collect_android_gradle_locks import collect


class CollectAndroidGradleLocksTests(unittest.TestCase):
    def test_mirrors_android_and_pub_cache_lockfiles(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            app = android / "app"
            app.mkdir(parents=True)
            app_lock = app / "gradle.lockfile"
            app_lock.write_text("com.android:sample:1.0=runtimeClasspath\n", encoding="utf-8")
            buildscript_lock = app / "buildscript-gradle.lockfile"
            buildscript_lock.write_text("com.android.tools:gradle:8.11.1=classpath\n", encoding="utf-8")

            pub_cache = root / "pub-cache"
            plugin = pub_cache / "hosted" / "pub.dev" / "plugin-1.0" / "android"
            plugin.mkdir(parents=True)
            plugin_lock = plugin / "gradle.lockfile"
            plugin_lock.write_text("org.example:plugin-native:2.0=runtimeClasspath\n", encoding="utf-8")

            copied = collect(android, pub_cache)
            self.assertEqual(len(copied), 3)
            mirror = android / "qx-gradle-locks"
            self.assertEqual(
                (mirror / "android" / "app" / "gradle.lockfile").read_text(encoding="utf-8"),
                app_lock.read_text(encoding="utf-8"),
            )
            self.assertEqual(
                (mirror / "android" / "app" / "buildscript-gradle.lockfile").read_text(encoding="utf-8"),
                buildscript_lock.read_text(encoding="utf-8"),
            )
            self.assertEqual(
                (mirror / "pub-cache" / "hosted" / "pub.dev" / "plugin-1.0" / "android" / "gradle.lockfile").read_text(encoding="utf-8"),
                plugin_lock.read_text(encoding="utf-8"),
            )

    def test_fails_when_no_lockfiles_were_generated(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            pub_cache = root / "pub-cache"
            android.mkdir()
            pub_cache.mkdir()
            with self.assertRaisesRegex(ValueError, "did not generate"):
                collect(android, pub_cache)


if __name__ == "__main__":
    unittest.main()
