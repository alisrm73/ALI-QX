import tempfile
import unittest
from pathlib import Path

from verify_gradle_verification_metadata import verify


class GradleVerificationMetadataTests(unittest.TestCase):
    def test_accepts_valid_sha256_metadata(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "verification-metadata.xml"
            path.write_text(
                """<?xml version="1.0" encoding="UTF-8"?>
<verification-metadata xmlns="https://schema.gradle.org/dependency-verification">
  <configuration><verify-metadata>true</verify-metadata><verify-signatures>false</verify-signatures></configuration>
  <components><component group="org.example" name="sample" version="1.0">
    <artifact name="sample-1.0.jar"><sha256 value="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"/></artifact>
  </component></components>
</verification-metadata>
""",
                encoding="utf-8",
            )
            self.assertEqual(verify(path), 1)

    def test_rejects_missing_checksums(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "verification-metadata.xml"
            path.write_text(
                '<verification-metadata xmlns="https://schema.gradle.org/dependency-verification"><components/></verification-metadata>',
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "no SHA-256 checksums"):
                verify(path)

    def test_rejects_invalid_checksum(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "verification-metadata.xml"
            path.write_text(
                '<verification-metadata xmlns="https://schema.gradle.org/dependency-verification"><components><sha256 value="bad"/></components></verification-metadata>',
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "invalid SHA-256"):
                verify(path)


if __name__ == "__main__":
    unittest.main()
