from pathlib import Path
import unittest


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
NATIVE_HOST = REPOSITORY_ROOT / "applications/qx-studio/tool/android/MainActivity.kt"


class AndroidNativeHostSecurityTests(unittest.TestCase):
    def test_termux_result_receiver_is_not_exported(self):
        source = NATIVE_HOST.read_text(encoding="utf-8")
        self.assertIn("ContextCompat.registerReceiver(", source)
        self.assertIn("ContextCompat.RECEIVER_NOT_EXPORTED", source)
        self.assertNotIn("Context.RECEIVER_EXPORTED", source)
        self.assertNotIn("registerReceiver(receiver, filter)", source)

    def test_termux_result_uses_an_app_scoped_mutable_one_shot_pending_intent(self):
        source = NATIVE_HOST.read_text(encoding="utf-8")
        self.assertIn("Intent(uniqueResultAction).setPackage(packageName)", source)
        self.assertIn("PendingIntent.FLAG_ONE_SHOT", source)
        self.assertIn("PendingIntent.FLAG_MUTABLE", source)


if __name__ == "__main__":
    unittest.main()
