import { verifyDurableAuditLog } from "../src/audit-store.js";

try {
  const result = await verifyDurableAuditLog();
  process.stdout.write(JSON.stringify({
    valid: result.valid,
    empty: result.empty,
    sequence: result.sequence,
    bytes: result.bytes
  }) + "\n");
  process.exitCode = result.valid ? 0 : 1;
} catch (error) {
  process.stderr.write("Audit verification failed: " +
    String(error?.code ?? "QX_AUDIT_VERIFY_FAILED") + "\n");
  process.exitCode = 1;
}
