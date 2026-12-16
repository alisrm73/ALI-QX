from pathlib import Path
import unittest


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
MOBILE_PREPARATION = "node ../../engine/qx-core/scripts/prepare-mobile-runtime.mjs"
EXPECTED_ASSETS = (
    "test -s assets/qx_core_mobile_modules.json",
    "test -s assets/qx_runtime_conformance.json",
)


class MobileRuntimeWorkflowTests(unittest.TestCase):
    def test_android_workflows_prepare_embedded_runtime_before_flutter_checks(self):
        workflow_paths = (
            ".github/workflows/qx-studio-build-android.yml",
            ".github/workflows/qx-studio-signed-release.yml",
        )
        for relative_path in workflow_paths:
            with self.subTest(workflow=relative_path):
                workflow = (REPOSITORY_ROOT / relative_path).read_text(encoding="utf-8")
                self.assertIn(MOBILE_PREPARATION, workflow)
                preparation_index = workflow.index(MOBILE_PREPARATION)
                self.assertLess(preparation_index, workflow.index("flutter analyze"))
                self.assertLess(preparation_index, workflow.index("flutter test"))
                for asset_check in EXPECTED_ASSETS:
                    self.assertIn(asset_check, workflow)
                    self.assertGreater(workflow.index(asset_check), preparation_index)

    def test_android_apk_workflow_uses_verified_toolchain_lock_and_debug_build(self):
        workflow = (REPOSITORY_ROOT / ".github/workflows/qx-studio-build-android.yml").read_text(encoding="utf-8")
        self.assertIn("flutter-version: '3.50.2'", workflow)
        self.assertIn("flutter pub get --enforce-lockfile", workflow)
        self.assertLess(workflow.index("flutter pub get --enforce-lockfile"), workflow.index("flutter test"))
        self.assertLess(workflow.index("flutter test"), workflow.index("flutter build apk --debug"))
        self.assertNotIn("flutter build apk --release", workflow)


if __name__ == "__main__":
    unittest.main()
