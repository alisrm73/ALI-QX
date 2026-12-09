from __future__ import annotations

import os
import shutil
import stat
import tempfile
import unittest
from pathlib import Path

from ensure_personal_release_signing import (
    ALIAS,
    KEYSTORE_NAME,
    PASSWORD_NAME,
    ensure_signing_material,
)


class PersonalReleaseSigningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.signing_dir = self.root / "private" / "release-signing"

    def tearDown(self):
        self.temp.cleanup()

    def test_generates_local_key_and_private_password_file(self):
        if not shutil.which("keytool"):
            self.skipTest("Java keytool is not installed")
        material = ensure_signing_material(self.signing_dir)
        self.assertEqual(material.alias, ALIAS)
        self.assertTrue(material.keystore.is_file())
        self.assertTrue(material.password_file.is_file())
        password = material.password_file.read_text(encoding="ascii").strip()
        self.assertRegex(password, r"^[0-9a-f]{64}$")
        self.assertEqual(stat.S_IMODE(material.directory.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(material.keystore.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(material.password_file.stat().st_mode), 0o600)

    def test_reuses_existing_key_without_rotating_identity(self):
        if not shutil.which("keytool"):
            self.skipTest("Java keytool is not installed")
        first = ensure_signing_material(self.signing_dir)
        key_before = first.keystore.read_bytes()
        password_before = first.password_file.read_bytes()
        second = ensure_signing_material(self.signing_dir)
        self.assertEqual(second.keystore.read_bytes(), key_before)
        self.assertEqual(second.password_file.read_bytes(), password_before)

    def test_incomplete_key_and_password_pair_fails_closed(self):
        self.signing_dir.mkdir(parents=True)
        (self.signing_dir / PASSWORD_NAME).write_text("a" * 64, encoding="ascii")
        with self.assertRaisesRegex(ValueError, "must exist together"):
            ensure_signing_material(self.signing_dir)

    def test_symlink_keystore_is_rejected(self):
        self.signing_dir.mkdir(parents=True)
        target = self.root / "outside.p12"
        target.write_bytes(b"not-a-keystore")
        (self.signing_dir / KEYSTORE_NAME).symlink_to(target)
        (self.signing_dir / PASSWORD_NAME).write_text("a" * 64, encoding="ascii")
        with self.assertRaisesRegex(ValueError, "symbolic links"):
            ensure_signing_material(self.signing_dir)

    def test_invalid_password_file_fails_without_rotating_key(self):
        self.signing_dir.mkdir(parents=True)
        (self.signing_dir / KEYSTORE_NAME).write_bytes(b"placeholder")
        (self.signing_dir / PASSWORD_NAME).write_text("not-a-valid-password", encoding="ascii")
        with self.assertRaisesRegex(ValueError, "password file is invalid"):
            ensure_signing_material(self.signing_dir)

    def test_keytool_failure_removes_partial_material(self):
        fake_keytool = self.root / "fake-keytool"
        fake_keytool.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
        fake_keytool.chmod(0o700)
        with self.assertRaisesRegex(ValueError, "failed to create"):
            ensure_signing_material(self.signing_dir, keytool=str(fake_keytool))
        self.assertFalse((self.signing_dir / KEYSTORE_NAME).exists())
        self.assertFalse((self.signing_dir / PASSWORD_NAME).exists())

    def test_missing_keytool_fails_without_leaving_password_file(self):
        with self.assertRaisesRegex(ValueError, "Could not start Java keytool"):
            ensure_signing_material(self.signing_dir, keytool=str(self.root / "missing-keytool"))
        self.assertFalse((self.signing_dir / KEYSTORE_NAME).exists())
        self.assertFalse((self.signing_dir / PASSWORD_NAME).exists())


if __name__ == "__main__":
    unittest.main()
