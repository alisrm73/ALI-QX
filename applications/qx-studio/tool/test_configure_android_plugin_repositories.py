import tempfile
import unittest
from pathlib import Path

from configure_android_plugin_repositories import MARKER, configure


class AndroidPluginRepositoryTests(unittest.TestCase):
    def test_adds_maven_central_to_generated_plugin_management(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "settings.gradle.kts"
            path.write_text(
                "pluginManagement {\n"
                "    repositories {\n"
                "        google()\n"
                "        gradlePluginPortal()\n"
                "    }\n"
                "}\n",
                encoding="utf-8",
            )
            self.assertTrue(configure(path))
            updated = path.read_text(encoding="utf-8")
            self.assertIn("pluginManagement", updated)
            self.assertIn("google()", updated)
            self.assertIn("gradlePluginPortal()", updated)
            self.assertIn("mavenCentral()", updated)
            self.assertIn(MARKER, updated)
            self.assertFalse(configure(path))
            self.assertEqual(updated, path.read_text(encoding="utf-8"))

    def test_does_not_duplicate_existing_maven_central(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "settings.gradle"
            original = (
                "pluginManagement {\n"
                "    repositories {\n"
                "        google()\n"
                "        mavenCentral()\n"
                "        gradlePluginPortal()\n"
                "    }\n"
                "}\n"
            )
            path.write_text(original, encoding="utf-8")
            self.assertFalse(configure(path))
            self.assertEqual(original, path.read_text(encoding="utf-8"))

    def test_fails_closed_when_generated_structure_is_unrecognized(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "settings.gradle.kts"
            path.write_text("dependencyResolutionManagement {}\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "no recognized"):
                configure(path)


if __name__ == "__main__":
    unittest.main()
