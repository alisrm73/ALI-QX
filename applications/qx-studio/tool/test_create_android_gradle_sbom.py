import json
import tempfile
import unittest
from pathlib import Path

from create_android_gradle_sbom import generate
from verify_android_gradle_sbom import verify


class AndroidGradleSbomGenerationTests(unittest.TestCase):
    def test_generates_spdx_for_every_unique_locked_maven_coordinate(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            locks = android / "qx-gradle-locks" / "android" / "app"
            locks.mkdir(parents=True)
            (locks / "gradle.lockfile").write_text(
                "# generated lockfile\n"
                "com.example:sample:1.2.3=debugRuntimeClasspath,runtimeClasspath\n"
                "org.example:plugin:4.5.6=classpath\n"
                "empty=\n",
                encoding="utf-8",
            )
            output = root / "out" / "sbom.spdx.json"

            self.assertEqual(generate(android, output), 2)
            document = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(document["spdxVersion"], "SPDX-2.3")
            self.assertEqual(len(document["packages"]), 2)
            self.assertEqual(len(document["relationships"]), 2)
            self.assertEqual(verify(android, output), (2, 2))
            purls = {
                ref["referenceLocator"]
                for package in document["packages"]
                for ref in package["externalRefs"]
            }
            self.assertEqual(purls, {
                "pkg:maven/com.example/sample@1.2.3",
                "pkg:maven/org.example/plugin@4.5.6",
            })

    def test_refuses_missing_lock_mirror(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            android.mkdir()
            with self.assertRaisesRegex(ValueError, "lock mirror is missing"):
                generate(android, root / "sbom.spdx.json")


if __name__ == "__main__":
    unittest.main()
