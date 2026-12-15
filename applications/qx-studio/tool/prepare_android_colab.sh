#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f pubspec.yaml ]]; then
  echo "ERROR: pubspec.yaml was not found at the project root." >&2
  exit 1
fi

if [[ -e android ]]; then
  echo "ERROR: android/ already exists. Refusing to overwrite existing Android files." >&2
  exit 1
fi

if ! command -v flutter >/dev/null 2>&1; then
  echo "ERROR: Flutter is not installed or is not available in PATH." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/qx-android-platform.XXXXXX")"
ANDROID_CREATED=0
cleanup() {
  status=$?
  if [[ $status -ne 0 && "$ANDROID_CREATED" -eq 1 ]]; then
    rm -rf "$ROOT_DIR/android"
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Generating Android platform files with Flutter..."
flutter create \
  --platforms=android \
  --org com.qxstudio \
  --project-name qx_studio \
  "$TMP_DIR/android_shell"

cp -R "$TMP_DIR/android_shell/android" "$ROOT_DIR/android"
ANDROID_CREATED=1

SETTINGS_FILE="$ROOT_DIR/android/settings.gradle.kts"
if [[ ! -f "$SETTINGS_FILE" ]]; then
  SETTINGS_FILE="$ROOT_DIR/android/settings.gradle"
fi
if [[ ! -f "$SETTINGS_FILE" ]]; then
  echo "ERROR: Generated Android settings.gradle file was not found." >&2
  exit 1
fi
python3 "$ROOT_DIR/tool/configure_android_plugin_repositories.py" "$SETTINGS_FILE"

KOTLIN_DIR="$ROOT_DIR/android/app/src/main/kotlin/com/qxstudio/qx_studio"
mkdir -p "$KOTLIN_DIR"
if [[ ! -f "$ROOT_DIR/tool/android/MainActivity.kt" ]]; then
  echo "ERROR: Termux bridge MainActivity source is missing." >&2
  exit 1
fi
cp "$ROOT_DIR/tool/android/MainActivity.kt" "$KOTLIN_DIR/MainActivity.kt"

echo "Applying Android secure-storage, package visibility, and backup configuration..."
python3 <<'PY'
from pathlib import Path
import re
import xml.etree.ElementTree as ET

android_dir = Path("android")
manifest_path = android_dir / "app/src/main/AndroidManifest.xml"
if not manifest_path.is_file():
    raise SystemExit(f"ERROR: Generated manifest not found: {manifest_path}")

android_ns = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", android_ns)

tree = ET.parse(manifest_path)
manifest = tree.getroot()
permission_name = "com.termux.permission.RUN_COMMAND"
permission_tag = "uses-permission"
required_permissions = (
    permission_name,
    "android.permission.INTERNET",
)
for required_permission in required_permissions:
    if not any(
        element.tag == permission_tag
        and element.get(f"{{{android_ns}}}name") == required_permission
        for element in manifest
    ):
        permission = ET.Element(permission_tag)
        permission.set(f"{{{android_ns}}}name", required_permission)
        application_index = next(
            (index for index, element in enumerate(manifest) if element.tag == "application"),
            len(manifest),
        )
        manifest.insert(application_index, permission)

# Android 11+ package visibility is required to detect the Termux app.
queries = manifest.find("queries")
if queries is None:
    queries = ET.Element("queries")
    application_index = next(
        (index for index, element in enumerate(manifest) if element.tag == "application"),
        len(manifest),
    )
    manifest.insert(application_index, queries)
if not any(
    element.tag == "package"
    and element.get(f"{{{android_ns}}}name") == "com.termux"
    for element in queries
):
    termux_package = ET.SubElement(queries, "package")
    termux_package.set(f"{{{android_ns}}}name", "com.termux")

application = manifest.find("application")
if application is None:
    raise SystemExit("ERROR: AndroidManifest.xml has no application element.")

application.set(f"{{{android_ns}}}allowBackup", "false")
application.set(f"{{{android_ns}}}fullBackupContent", "@xml/backup_rules")
application.set(f"{{{android_ns}}}dataExtractionRules", "@xml/data_extraction_rules")
if application.get(f"{{{android_ns}}}name") == "io.flutter.app.FlutterApplication":
    application.attrib.pop(f"{{{android_ns}}}name", None)
for child in list(application):
    if (
        child.tag == "meta-data"
        and child.get(f"{{{android_ns}}}name")
        == "io.flutter.app.android.SplashScreenUntilFirstFrame"
    ):
        application.remove(child)
embedding = next(
    (
        child
        for child in application
        if child.tag == "meta-data"
        and child.get(f"{{{android_ns}}}name") == "flutterEmbedding"
    ),
    None,
)
if embedding is None:
    embedding = ET.SubElement(application, "meta-data")
embedding.set(f"{{{android_ns}}}name", "flutterEmbedding")
embedding.set(f"{{{android_ns}}}value", "2")
tree.write(manifest_path, encoding="utf-8", xml_declaration=True)

gradle_candidates = [
    android_dir / "app/build.gradle.kts",
    android_dir / "app/build.gradle",
]
gradle_path = next((path for path in gradle_candidates if path.is_file()), None)
if gradle_path is None:
    raise SystemExit("ERROR: Generated app Gradle file was not found.")

gradle_text = gradle_path.read_text(encoding="utf-8")
min_sdk_pattern = re.compile(
    r"^([ \t]*minSdk(?:Version)?[ \t]*(?:=[ \t]*)?)(?:flutter\.minSdkVersion|\d+)([ \t]*(?://.*)?)$",
    re.MULTILINE,
)
gradle_text, replacements = min_sdk_pattern.subn(r"\g<1>24\g<2>", gradle_text)
if replacements != 1:
    raise SystemExit(
        "ERROR: Expected exactly one generated minSdk setting; "
        f"found {replacements}. No safe automatic change was made."
    )
gradle_path.write_text(gradle_text, encoding="utf-8")

xml_dir = android_dir / "app/src/main/res/xml"
xml_dir.mkdir(parents=True, exist_ok=True)

backup_rules = xml_dir / "backup_rules.xml"
if backup_rules.exists():
    raise SystemExit(f"ERROR: Refusing to overwrite existing file: {backup_rules}")
backup_rules.write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <exclude domain="sharedpref" path="FlutterSecureStorage" />
</full-backup-content>
""",
    encoding="utf-8",
)

data_extraction_rules = xml_dir / "data_extraction_rules.xml"
if data_extraction_rules.exists():
    raise SystemExit(
        f"ERROR: Refusing to overwrite existing file: {data_extraction_rules}"
    )
data_extraction_rules.write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <exclude domain="sharedpref" path="FlutterSecureStorage" />
    </cloud-backup>
    <device-transfer>
        <exclude domain="sharedpref" path="FlutterSecureStorage" />
    </device-transfer>
</data-extraction-rules>
""",
    encoding="utf-8",
)

# Parse every generated XML file touched by this script before reporting success.
ET.parse(manifest_path)
ET.parse(backup_rules)
ET.parse(data_extraction_rules)

if not any(
    element.tag == permission_tag
    and element.get(f"{{{android_ns}}}name") == permission_name
    for element in ET.parse(manifest_path).getroot()
):
    raise SystemExit("ERROR: Termux RUN_COMMAND permission verification failed.")
if not any(
    element.tag == permission_tag
    and element.get(f"{{{android_ns}}}name") == "android.permission.INTERNET"
    for element in ET.parse(manifest_path).getroot()
):
    raise SystemExit("ERROR: Android INTERNET permission verification failed.")
if not any(
    element.tag == "package"
    and element.get(f"{{{android_ns}}}name") == "com.termux"
    for element in ET.parse(manifest_path).getroot().find("queries") or []
):
    raise SystemExit("ERROR: Termux package visibility query verification failed.")
if not (android_dir / "app/src/main/kotlin/com/qxstudio/qx_studio/MainActivity.kt").is_file():
    raise SystemExit("ERROR: Native Termux bridge MainActivity was not installed.")
if application.get(f"{{{android_ns}}}allowBackup") != "false":
    raise SystemExit("ERROR: Android backup setting verification failed.")
if not any(
    element.tag == "meta-data"
    and element.get(f"{{{android_ns}}}name") == "flutterEmbedding"
    and element.get(f"{{{android_ns}}}value") == "2"
    for element in application
):
    raise SystemExit("ERROR: Flutter Android V2 embedding metadata is missing.")
if "@xml/backup_rules" not in application.attrib.values():
    raise SystemExit("ERROR: Legacy backup rules were not linked in the manifest.")
if "@xml/data_extraction_rules" not in application.attrib.values():
    raise SystemExit("ERROR: Android 12+ backup rules were not linked in the manifest.")
if not re.search(r"^[ \t]*minSdk(?:Version)?[ \t]*(?:=[ \t]*)?24\b", gradle_text, re.MULTILINE):
    raise SystemExit("ERROR: Android minSdk verification failed.")

print("Android platform generated; Termux RUN_COMMAND and INTERNET permissions verified; automatic Android backup disabled.")
print(f"  Manifest: {manifest_path}")
print(f"  Gradle:   {gradle_path} (minSdk 24)")
print(f"  Rules:    {backup_rules}")
print(f"            {data_extraction_rules}")
PY

ROOT_GRADLE_FILE=""
if [[ -f "$ROOT_DIR/android/build.gradle.kts" ]]; then
  ROOT_GRADLE_FILE="$ROOT_DIR/android/build.gradle.kts"
elif [[ -f "$ROOT_DIR/android/build.gradle" ]]; then
  ROOT_GRADLE_FILE="$ROOT_DIR/android/build.gradle"
else
  echo "ERROR: Generated Android root Gradle file was not found." >&2
  exit 1
fi
python3 "$ROOT_DIR/tool/configure_android_dependency_locking.py" "$ROOT_GRADLE_FILE"

echo "Preparation complete. No APK was built by this script."
