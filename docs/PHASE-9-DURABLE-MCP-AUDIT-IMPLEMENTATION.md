# ALI-QX — Durable MCP Audit Design and Implementation Record

**Date:** 2026-12-10  
**Scope:** W2 — durable, tamper-evident MCP audit  
**Status:** IMPLEMENTED IN BRANCH — CI VALIDATION PENDING; SECURITY BOUNDARIES EXPLICIT

## 1. Implemented behavior

- `integrations/mcp-server/src/audit-store.js` stores versioned JSONL metadata events under:
  `$HOME/.local/share/ali-qx/audit/`
- The directory is mode `0700`; key and log files are mode `0600`.
- A random 256-bit HMAC-SHA-256 key is created once. If history exists and the key is missing or malformed, startup fails closed; the key is never silently rotated.
- Each event is chained to the previous MAC and has a monotonically increasing sequence.
- A separately written authenticated head checkpoint detects a shorter/truncated log.
- Append operations are serialized with an exclusive lock file; writes are flushed with `fsync` before the checkpoint is updated.
- Events use a strict metadata allowlist. Raw tool arguments, content, credentials, tokens, and arbitrary extra fields are not persisted.
- The verifier checks JSON structure, sequence, previous-MAC linkage, event MACs, and checkpoint integrity.
- Log size is bounded at 64 MiB. No automatic deletion or truncation occurs; when full, audit append fails and required-audit MCP calls are rejected.

## 2. Transport integration and fail-closed behavior

- `stdio-transport.js` now supports asynchronous audit sinks and an explicit `requireAudit` mode.
- In required mode, a durable `phase=start` record must be persisted before the tool executes. If it cannot be persisted, the tool is not invoked.
- After execution, a `phase=finish` record must be persisted before a successful result is returned.
- If finalization fails after the tool ran, the caller receives `QX_MCP_AUDIT_UNAVAILABLE` with `operationMayHaveCompleted=true`; the caller must not blindly retry a potentially non-idempotent operation.
- Rate-limit and concurrency rejections are also finalized in the audit stream.
- Standard `stdio.js` and Android `mobile-stdio.js` now initialize the durable sink and set `requireAudit=true`.
- Direct users of `createQXStdioTransport` retain the prior best-effort behavior unless they explicitly set `requireAudit=true`.

## 3. Integrity model and limitations

This is **tamper-evident local audit**, not an immutable or independently witnessed ledger.

It detects:
- Changes to existing records without the HMAC key.
- Reordering, insertion, and removal from the middle of the chain.
- Tail truncation when the authenticated head checkpoint remains intact.
- Missing/invalid keys, malformed checkpoints, unsafe symlink paths, and invalid chain structure.

It does not prove:
- Protection against an attacker with sufficient privilege to read/replace the local key and rewrite the audit directory.
- Protection against rollback if an attacker can restore an older valid copy of both the log and checkpoint.
- Independent time attestation or remote retention.
- Human identity. Every record currently marks `identityStatus=unverified`; the transport actor label remains `stdio-client`.

A stronger anti-rollback guarantee requires an independent trust anchor, such as Android Keystore-backed checkpoint signing or a remote append-only/WORM audit service. That is a follow-up hardening gate, not silently claimed here.

## 4. Operational recovery and retention

- Do not delete the key to reset the log.
- Do not truncate or edit the JSONL file.
- Before archiving, run the verifier and retain the key/checkpoint relationship with the archived log under the owner's protected backup policy.
- At the 64 MiB limit, required-audit calls fail closed. Rotation/export tooling and a retention schedule remain to be implemented and approved.
- A stale lock that cannot be safely attributed to a dead process causes append to fail closed after the bounded wait. Manual recovery must first verify the log and confirm no writer is active.

## 5. Tests added

- Restart durability and HMAC-chain verification.
- Metadata-only field allowlist and exclusion of raw arguments/secrets.
- Detection of record tampering.
- Detection of tail truncation through the checkpoint.
- Fail-closed behavior when the audit key is missing.
- Symlink path rejection.
- Concurrent writers and serialized chain integrity.
- File permission checks.
- Transport-level audit-before-execution, successful start/finish, and finalization-failure behavior.

## 6. Status boundaries

This record describes code added in the W2 branch. It does not claim that CI passed until a workflow run for the exact source SHA completes. It does not close W3 identity, W4 general cancellation, W5 device field validation, W1 live tunnel operation, or W6 release engineering.


## 7. CI evidence update — source head `abd0b0a8e15a482129c2b57c27dd6de0e36ce42f`

- MCP package workflow run `48417797387`: **46/46 PASS**, zero failures, zero skipped.
- Independent custom STDIO client smoke: PASS — `server/discover`, 13-tool listing, and `qx_environment_list`.
- The new CI verification step ran `npm run audit:verify` after the independent client session and returned:
  `{"valid":true,"empty":false,"sequence":2,"bytes":891}`.
  The two records correspond to the required start and finish audit events for the smoke tool call.
- QX phase 3 QIR and phase 4 VM workflows: success on this source head.
- Browser and Flutter workflows: success; Flutter reports 97 tests passed.

The subsequent lock-race fix is included in source head `abd0b0a8...`; this run is the validation for that fix. The branch has not been merged.


**Complete cross-workflow result for source head `abd0b0a8...`:** all five workflows completed successfully (MCP package, QIR, VM, browser, Flutter). The exact run IDs are `48417797387`, `48417797417`, `48417797345`, `48417797191`, and `48417797371`, respectively. No source changes were made after this tested source head; the later PR head adds documentation only.
