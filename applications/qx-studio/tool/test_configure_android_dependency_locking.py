import tempfile
import unittest
from pathlib import Path

from configure_android_dependency_locking import BLOCKS, MARKER, configure


class AndroidDependencyLockingTests(unittest.TestCase):
    def test_injects_locking_and_excludes_android_and_unit_test_variants(self):
        for filename in ("build.gradle", "build.gradle.kts"):
            with self.subTest(filename=filename), tempfile.TemporaryDirectory() as temp:
                path = Path(temp) / filename
                path.write_text("allprojects { repositories {} }\n", encoding="utf-8")
                self.assertTrue(configure(path))
                updated = path.read_text(encoding="utf-8")
                self.assertIn(MARKER, updated)
                self.assertIn("lockAllConfigurations()", updated)
                self.assertIn('tasks.register("qxVerifyAllLocks")', updated)
                self.assertIn('System.getenv("QX_GRADLE_LOCK_STRICT")', updated)
                self.assertIn("androidtest", updated.lower())
                self.assertIn("unittest", updated.lower())
                self.assertIn("lockedProject.configurations", updated)
                self.assertIn("resolutionResult.allComponents", updated)
                self.assertNotIn("it.resolve()", updated)
                self.assertFalse(configure(path))
                self.assertEqual(updated, path.read_text(encoding="utf-8"))

    def test_rejects_incomplete_or_duplicate_marker(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "build.gradle"
            path.write_text(MARKER + "\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "incomplete, altered, or duplicated"):
                configure(path)

    def test_rejects_symlinked_gradle_file(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            target = root / "real.gradle"
            target.write_text(BLOCKS["build.gradle"], encoding="utf-8")
            link = root / "build.gradle"
            link.symlink_to(target)
            with self.assertRaisesRegex(ValueError, "symlinked"):
                configure(link)


if __name__ == "__main__":
    unittest.main()
