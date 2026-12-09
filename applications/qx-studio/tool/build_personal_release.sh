#!/usr/bin/env bash
# Build and locally sign a personal-use QX Studio APK.
# The signing key and its generated password remain outside the repository.
set -euo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

for command_name in flutter java keytool python3; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "ERROR: Required tool is missing: $command_name" >&2
    exit 2
  fi
done

if [[ ! -f pubspec.lock ]]; then
  echo "ERROR: applications/qx-studio/pubspec.lock is missing." >&2
  exit 2
fi

echo "Verifying the committed Flutter dependency lock..."
flutter pub get --enforce-lockfile

if [[ ! -d android ]]; then
  echo "Preparing Android platform files..."
  bash tool/prepare_android_colab.sh
fi

GRADLE_FILE=""
for candidate in android/app/build.gradle.kts android/app/build.gradle; do
  if [[ -f "$candidate" ]]; then
    GRADLE_FILE="$candidate"
    break
  fi
done
if [[ -z "$GRADLE_FILE" ]]; then
  echo "ERROR: Generated Android app Gradle file was not found." >&2
  exit 2
fi

python3 - "$GRADLE_FILE" <<'PY'
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

gradle_path = Path(sys.argv[1])
gradle = gradle_path.read_text(encoding="utf-8")
manifest_path = Path("android/app/src/main/AndroidManifest.xml")
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
tree = ET.parse(manifest_path)
manifest = tree.getroot()
ns = "{http://schemas.android.com/apk/res/android}"
application = manifest.find("application")
if application is None:
    raise SystemExit("ERROR: Android manifest has no application element.")
application.set(ns + "allowBackup", "false")
if application.get(ns + "name") == "io.flutter.app.FlutterApplication":
    application.attrib.pop(ns + "name", None)
for child in list(application):
    if (
        child.tag == "meta-data"
        and child.get(ns + "name") == "io.flutter.app.android.SplashScreenUntilFirstFrame"
    ):
        application.remove(child)
embedding = next(
    (
        child
        for child in application
        if child.tag == "meta-data" and child.get(ns + "name") == "flutterEmbedding"
    ),
    None,
)
if embedding is None:
    embedding = ET.SubElement(application, "meta-data")
embedding.set(ns + "name", "flutterEmbedding")
embedding.set(ns + "value", "2")
tree.write(manifest_path, encoding="utf-8", xml_declaration=True)
verified_manifest = ET.parse(manifest_path).getroot()
verified_application = verified_manifest.find("application")
if verified_application is None or not any(
    child.tag == "meta-data"
    and child.get(ns + "name") == "flutterEmbedding"
    and child.get(ns + "value") == "2"
    for child in verified_application
):
    raise SystemExit("ERROR: Flutter Android V2 embedding metadata did not persist.")

min_sdk_pattern = re.compile(
    r"^([ \t]*minSdk(?:Version)?[ \t]*(?:=[ \t]*)?)(?:flutter\.minSdkVersion|\d+)([ \t]*(?://.*)?)$",
    re.MULTILINE,
)
gradle, replacements = min_sdk_pattern.subn(r"\g<1>24\g<2>", gradle)
if replacements != 1:
    raise SystemExit(
        "ERROR: Expected exactly one Android minSdk setting to normalize to 24; "
        f"found {replacements}."
    )
gradle_path.write_text(gradle, encoding="utf-8")
PY
SIGNING_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/qx-studio/release-signing"
python3 tool/ensure_personal_release_signing.py --directory "$SIGNING_DIR" >/dev/null

KEYSTORE_PATH="$SIGNING_DIR/qx-studio-personal.p12"
PASSWORD_FILE="$SIGNING_DIR/keystore-password"
SIGNING_PASSWORD="$(< "$PASSWORD_FILE")"
export QX_ANDROID_KEYSTORE_PATH="$KEYSTORE_PATH"
export QX_ANDROID_KEY_ALIAS="qx-studio-personal"
export QX_ANDROID_STORE_PASSWORD="$SIGNING_PASSWORD"
export QX_ANDROID_KEY_PASSWORD="$SIGNING_PASSWORD"
unset SIGNING_PASSWORD

if ! grep -q "QX_RELEASE_SIGNING_CONFIG_BEGIN" "$GRADLE_FILE"; then
  python3 tool/configure_android_release_signing.py "$GRADLE_FILE"
fi

APKSIGNER="$(command -v apksigner || true)"
if [[ -z "$APKSIGNER" ]]; then
  for sdk_root in "${ANDROID_SDK_ROOT:-}" "${ANDROID_HOME:-}" "$HOME/Android/Sdk" "${PREFIX:-}/share/android-sdk"; do
    [[ -n "$sdk_root" && -d "$sdk_root/build-tools" ]] || continue
    candidate="$(find "$sdk_root/build-tools" -type f -name apksigner 2>/dev/null | sort -V | tail -n 1)"
    if [[ -n "$candidate" ]]; then
      APKSIGNER="$candidate"
      break
    fi
  done
fi
if [[ -z "$APKSIGNER" ]]; then
  echo "ERROR: Android apksigner was not found in PATH or the configured Android SDK." >&2
  exit 2
fi

echo "Building the personal release APK..."
flutter build apk --release --no-pub

APK_PATH="build/app/outputs/flutter-apk/app-release.apk"
if [[ ! -s "$APK_PATH" ]]; then
  echo "ERROR: Release APK was not created." >&2
  exit 2
fi

VERSION="$(python3 - <<'PY'
import re
from pathlib import Path
text = Path("pubspec.yaml").read_text(encoding="utf-8")
match = re.search(r"^version:\\s*([^\\s]+)", text, re.MULTILINE)
if not match:
    raise SystemExit("ERROR: pubspec.yaml version is missing.")
print(match.group(1))
PY
)"

DELIVERY_DIR="${QX_PERSONAL_RELEASE_DIR:-$HOME/ALI-QX-Delivery}"
if [[ -L "$DELIVERY_DIR" ]]; then
  echo "ERROR: Personal release output directory must not be a symbolic link." >&2
  exit 2
fi
mkdir -p "$DELIVERY_DIR"
chmod 700 "$DELIVERY_DIR"
APK_NAME="QX-Studio-${VERSION}-personal.apk"
DELIVERED_APK="$DELIVERY_DIR/$APK_NAME"
cp "$APK_PATH" "$DELIVERED_APK"
chmod 600 "$DELIVERED_APK"

VERIFY_LOG="$(mktemp "${TMPDIR:-/tmp}/qx-apk-verify.XXXXXX")"
trap 'rm -f "$VERIFY_LOG"' EXIT
"$APKSIGNER" verify --verbose --print-certs "$DELIVERED_APK" >"$VERIFY_LOG" 2>&1 || {
  cat "$VERIFY_LOG" >&2
  echo "ERROR: Delivered APK signature verification failed." >&2
  exit 2
}
CERT_SHA256="$(sed -nE 's/.*certificate SHA-256 digest: *([0-9A-Fa-f: ]+).*/\1/p' "$VERIFY_LOG" | head -n 1 | tr -d ' :' | tr '[:lower:]' '[:upper:]')"
if [[ ! "$CERT_SHA256" =~ ^[0-9A-F]{64}$ ]]; then
  echo "ERROR: Could not read the delivered APK signing certificate fingerprint." >&2
  cat "$VERIFY_LOG" >&2
  exit 2
fi

(
  cd "$DELIVERY_DIR"
  sha256sum "$APK_NAME" > "$APK_NAME.sha256"
  sha256sum --check "$APK_NAME.sha256"
)
chmod 600 "$DELIVERED_APK.sha256"
APK_SHA256="$(awk '{print $1}' "$DELIVERED_APK.sha256")"

cat > "$DELIVERY_DIR/release-info.txt" <<EOF
Product: QX Studio
Release scope: personal-use APK
Version: $VERSION
APK: $APK_NAME
APK SHA-256: $APK_SHA256
Signing certificate SHA-256: $CERT_SHA256
Automatic Android backup: disabled
APK signature verification: PASSED
SHA-256 read-back verification: PASSED
EOF
chmod 600 "$DELIVERY_DIR/release-info.txt"
unset QX_ANDROID_STORE_PASSWORD QX_ANDROID_KEY_PASSWORD
echo "PERSONAL APK SIGNING AND VERIFICATION: PASSED"
echo "APK: $DELIVERY_DIR/$APK_NAME"
echo "SHA-256: $APK_SHA256"
echo "Certificate SHA-256: $CERT_SHA256"
echo "Signing key is stored locally at: $KEYSTORE_PATH"
echo "Keep the local signing directory intact to preserve future update compatibility."
