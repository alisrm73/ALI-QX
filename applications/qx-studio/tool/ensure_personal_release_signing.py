#!/usr/bin/env python3
"""Create or verify a persistent, device-local Android signing identity.

The password is generated automatically and stored in a mode-0600 file beside
the PKCS#12 keystore. It is never printed or accepted as a command-line value.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
from dataclasses import dataclass
from pathlib import Path

ALIAS = "qx-studio-personal"
KEYSTORE_NAME = "qx-studio-personal.p12"
PASSWORD_NAME = "keystore-password"


@dataclass(frozen=True)
class SigningMaterial:
    directory: Path
    keystore: Path
    password_file: Path
    alias: str


def _run_keytool(command: list[str], keytool: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [keytool, *command],
        check=False,
        capture_output=True,
        text=True,
    )


def ensure_signing_material(
    directory: str | Path,
    *,
    keytool: str | None = None,
) -> SigningMaterial:
    target = Path(directory).expanduser()
    if target.is_symlink():
        raise ValueError("Signing directory must not be a symbolic link.")
    target.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not target.is_dir():
        raise ValueError("Signing path must be a directory.")
    os.chmod(target, 0o700)

    keystore = target / KEYSTORE_NAME
    password_file = target / PASSWORD_NAME
    if keystore.is_symlink() or password_file.is_symlink():
        raise ValueError("Signing files must not be symbolic links.")

    keystore_exists = keystore.exists()
    password_exists = password_file.exists()
    if keystore_exists != password_exists:
        raise ValueError(
            "Signing key and password file must exist together; refusing to replace either."
        )

    executable = keytool or shutil.which("keytool")
    if not executable:
        raise ValueError("Java keytool is required; install a Java 21 JDK.")

    created = False
    if not keystore_exists:
        password = secrets.token_hex(32)
        fd = os.open(password_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="ascii") as stream:
                stream.write(password + "\n")
                stream.flush()
                os.fsync(stream.fileno())
        except Exception:
            password_file.unlink(missing_ok=True)
            raise

        command = [
            "-genkeypair",
            "-noprompt",
            "-alias", ALIAS,
            "-keyalg", "RSA",
            "-keysize", "3072",
            "-validity", "10000",
            "-storetype", "PKCS12",
            "-keystore", str(keystore),
            "-storepass:file", str(password_file),
            "-keypass:file", str(password_file),
            "-dname", "CN=QX Studio Personal",
        ]
        try:
            result = _run_keytool(command, executable)
        except OSError as exc:
            password_file.unlink(missing_ok=True)
            keystore.unlink(missing_ok=True)
            raise ValueError("Could not start Java keytool.") from exc
        if result.returncode != 0 or not keystore.is_file() or keystore.stat().st_size == 0:
            password_file.unlink(missing_ok=True)
            keystore.unlink(missing_ok=True)
            raise ValueError("Java keytool failed to create the personal signing key.")
        created = True
    else:
        password = password_file.read_text(encoding="ascii")
        if not re.fullmatch(r"[0-9a-f]{64}\n?", password):
            raise ValueError("The local signing password file is invalid.")
        if not keystore.is_file() or keystore.stat().st_size == 0:
            raise ValueError("The local signing keystore is invalid.")

    os.chmod(password_file, 0o600)
    os.chmod(keystore, 0o600)

    verification = _run_keytool(
        [
            "-list",
            "-alias", ALIAS,
            "-keystore", str(keystore),
            "-storetype", "PKCS12",
            "-storepass:file", str(password_file),
        ],
        executable,
    )
    if verification.returncode != 0:
        if created:
            password_file.unlink(missing_ok=True)
            keystore.unlink(missing_ok=True)
        raise ValueError("The personal signing key could not be verified; refusing to continue.")

    return SigningMaterial(
        directory=target,
        keystore=keystore,
        password_file=password_file,
        alias=ALIAS,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--directory",
        default=str(Path.home() / ".config" / "qx-studio" / "release-signing"),
    )
    args = parser.parse_args()
    try:
        material = ensure_signing_material(args.directory)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"Personal signing setup failed: {exc}\n")
    print(json.dumps({
        "keystore": str(material.keystore),
        "password_file": str(material.password_file),
        "alias": material.alias,
        "created_or_verified": True,
    }))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
