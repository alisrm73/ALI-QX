import json
import tempfile
import unittest
from pathlib import Path

from verify_android_gradle_sbom import verify


class AndroidGradleSbomTests(unittest.TestCase):
    def test_requires_matching_locked_maven_coordinate(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            app = android / "qx-gradle-locks" / "android" / "app"
            app.mkdir(parents=True)
            (app / "gradle.lockfile").write_text(
                "com.example:sample:1.2.3=runtimeClasspath\nempty=\n",
                encoding="utf-8",
            )
            buildscript = android / "qx-gradle-locks" / "android" / "buildscript-gradle.lockfile"
            buildscript.parent.mkdir(parents=True, exist_ok=True)
            buildscript.write_text(
                "org.example:gradle-plugin:4.5.6=classpath\n",
                encoding="utf-8",
            )
            sbom = root / "sbom.spdx.json"
            sbom.write_text(
                json.dumps({
                    "packages": [{
                        "name": "com.example:sample",
                        "versionInfo": "1.2.3",
                        "externalRefs": [{
                            "referenceType": "purl",
                            "referenceLocator": "pkg:maven/com.example/sample@1.2.3",
                        }],
                    }, {
                        "name": "org.example:gradle-plugin",
                        "versionInfo": "4.5.6",
                        "externalRefs": [{
                            "referenceType": "purl",
                            "referenceLocator": "pkg:maven/org.example/gradle-plugin@4.5.6",
                        }],
                    }]
                }),
                encoding="utf-8",
            )
            self.assertEqual(verify(android, sbom), (2, 2))

    def test_fails_when_sbom_has_no_matching_gradle_package(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            android = root / "android"
            android.mkdir()
            mirror = android / "qx-gradle-locks" / "pub-cache" / "sample" / "android"
            mirror.mkdir(parents=True)
            (mirror / "gradle.lockfile").write_text(
                "com.example:sample:1.2.3=runtimeClasspath\n",
                encoding="utf-8",
            )
            sbom = root / "sbom.spdx.json"
            sbom.write_text('{"packages": []}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "missing 1 of 1 locked Maven coordinates"):
                verify(android, sbom)


if __name__ == "__main__":
    unittest.main()
