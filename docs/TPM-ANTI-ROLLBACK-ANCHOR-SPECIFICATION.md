# ALI-QX — TPM Anti-rollback Anchor Specification

**Record date:** 2026-12-17  
**Scope:** W2 — independent anti-rollback trust anchor for durable MCP audit  
**Status:** OWNER-APPROVED DESIGN; NOT IMPLEMENTED  
**Implementation gate:** Closed until a separate explicit owner approval

## 1. Purpose and security claim

The existing local HMAC-SHA-256 audit chain and authenticated head checkpoint provide tamper evidence, but an attacker able to restore an older valid copy of the key, log, and checkpoint can roll the local history back.

This design evaluates a TPM 2.0 NV counter as an independent monotonic anchor. It is intended to detect rollback of the audit history while the same trusted TPM remains present and its security state remains trustworthy.

A TPM counter does not by itself provide a universal guarantee against TPM replacement, platform re-provisioning, firmware/platform compromise, or loss of the TPM identity trust relationship. The implementation must not claim protection beyond the verified hardware and platform threat model.

## 2. Scope and constraints

- First implementation target, if separately approved: Linux with a verified physical TPM 2.0.
- Android and Termux are out of scope until a compatible, supported TPM access path is demonstrated on actual target hardware.
- Windows and macOS are out of scope for this provider.
- No hosted service, remote witness, account, paid component, or new dependency is authorized by this specification.
- No automatic provisioning, TPM clearing, NV-index deletion, key rotation, or silent fallback is allowed.
- If the required TPM, index, permissions, identity, or operations are unavailable or uncertain, required-audit operations fail closed.
- Existing local HMAC audit behavior remains distinct from TPM-backed anti-rollback protection.

## 3. TPM NV counter requirements

The provider must use a TPM 2.0 NV index defined as a counter (TPM_NT_COUNTER) with an explicitly reviewed authorization and attribute policy.

- TPMA_NV_ORDERLY must be disabled so a successful increment is synchronously committed according to the TPM specification, rather than relying on orderly shutdown persistence.
- Provisioning is a separate, owner-controlled administrative operation. Runtime application startup must never create or redefine the index automatically.
- The selected NV index, hierarchy authorization, attributes, access policy, and supported TPM identity method must be documented and checked before use.
- The implementation must verify the index type and attributes on every initialization/inspection; it must not assume that an index with the expected handle has the expected configuration.
- The counter must not be decremented or reset by application code.
- Behavior for undefine/redefine, TPM clear, firmware updates, TPM replacement, and platform reset must be validated against the supported TPM implementation and documented before production use.

The TPM specification describes NV counter semantics, including initialization above previously used counter values on that TPM; it does not provide a zero-based starting value. Same-TPM undefine/redefine behavior must be tested for the exact index Name and supported TPM. This must not be generalized into a claim that a different TPM or a cleared/re-provisioned platform is the same trust anchor. See the TCG TPM 2.0 Library Specification, Part 3, NV Counters: https://trustedcomputinggroup.org/wp-content/uploads/TPM-Rev-2.0-Part-3-Commands-01.38.pdf and the TCG TPM 2.0 Library specification index: https://trustedcomputinggroup.org/resources/documents/tpm-library-specification.

### 3.1 Counter baseline and trusted enrollment

A newly defined TPM NV counter must not be assumed to start at zero. TCG specifies that a new counter is initialized above the highest counter value previously used on that TPM; the first increment establishes its usable value. Therefore, direct equality between the audit sequence and the raw TPM counter is invalid.

Provisioning must establish a non-zero-capable baseline using this owner-controlled sequence:

1. Define and validate the intended NV counter under the approved authorization/attribute policy.
2. Perform exactly one explicit provisioning increment. This is an enrollment operation, not an audit event.
3. Read back the resulting counter value and record it as baseline **B** for audit sequence zero.
4. Create an enrollment manifest containing at least the TPM identity binding, NV index Name and attributes, baseline B, audit genesis sequence (zero), and manifest format/version.
5. Authenticate that manifest with an owner-controlled offline signing key (or an equivalently strong, separately reviewed trust mechanism). The runtime must possess only the verification material; it must not be able to mint or change enrollment manifests.
6. Preserve the authenticated manifest and its verification trust material so rollback of ordinary audit files cannot replace the enrolled baseline. A local HMAC or an unsigned/local-only baseline file is not sufficient.

The signed manifest establishes the fixed baseline for that enrollment. Replaying the same manifest is acceptable; changing B, the TPM identity, NV Name, or enrollment generation requires a new explicit owner-authorized enrollment and trust transition. If the manifest or its verification trust cannot be validated, fail closed. Do not infer a baseline from the current counter and local log during normal startup.

For audit sequence **S**, the only valid counter value is:

**expectedCounter = B + S**

All arithmetic must be checked as unsigned 64-bit arithmetic. Reject overflow, underflow, malformed values, or a sequence that cannot be represented. The first committed audit event therefore advances the counter from B to B+1 and is recorded with sequence 1.

The exact offline signing-key custody, verification-key pinning, manifest storage/backup, and recovery process are security design gates that must be specified before implementation. This specification does not authorize creating or storing such keys now.

## 4. Event commit protocol

All audit writers must share the existing exclusive writer lock. The TPM provider and audit store must not permit concurrent writers to interleave counter and log updates.

For a currently verified audit sequence **S**, with authenticated enrollment baseline **B**:

1. Acquire the exclusive audit writer lock.
2. Read and validate the TPM identity, NV index configuration, and counter value.
3. Verify the enrollment manifest and its signature; obtain the fixed baseline B. Reject a missing, invalid, or mismatched manifest.
4. Verify the complete local HMAC chain and authenticated checkpoint.
5. Require the last durable audit sequence to be S and the TPM counter to equal **B+S**. Any mismatch is a fail-closed integrity condition.
6. Compute **B+S+1** using checked unsigned 64-bit arithmetic. Increment the TPM NV counter exactly once and verify the returned/read-back value is exactly **B+S+1**.
7. Append the next audit event with sequence **S+1**, preserving the existing chain and metadata allowlist.
8. Flush the event and log file with fsync.
9. Update the authenticated head checkpoint for the new event and flush it with fsync.
10. Verify the resulting log/checkpoint state and confirm its sequence is S+1 and its TPM counter is B+(S+1).
11. Release the lock only after the operation has completed or entered an explicit fail-closed state.

The event is not reported as durably audited until steps 5–9 complete successfully. A tool operation requiring audit must not execute if its required start event cannot be committed.

The TPM increment occurs before the local event append. This ordering intentionally prefers a detectable gap over a log entry that can later be replayed while the independent counter remains unchanged.

## 5. Crash consistency and recovery

The following states are mandatory:

| Observed state | Required behavior |
|---|---|
| TPM counter equals B + verified log sequence, and enrollment manifest/checkpoint are valid | Normal operation may continue. |
| TPM counter is greater than B + verified log sequence | Fail closed. Treat as an interrupted increment or missing audit event. Never fabricate an event or silently advance the log. |
| Verified log sequence is greater than TPM counter minus B, or counter is below B | Fail closed. Treat as rollback, invalid baseline, or trust-state mismatch. |
| Log chain is invalid, key is missing/invalid, or checkpoint is inconsistent | Fail closed; no counter changes. |
| Log is valid and its last sequence S satisfies TPM counter = B+S, but checkpoint is missing/stale | A separately reviewed recovery routine may reconstruct the checkpoint from the fully verified log; it must not increment/decrement the TPM counter. |
| TPM is unavailable, index attributes differ, authorization fails, or identity differs | Fail closed for required-audit operations. No local-only fallback. |

If power is lost after the TPM increment but before the event is durably appended, the counter will be ahead of the log. This is an explicit unresolved audit gap, not permission to invent an event. Any recovery that records a gap/loss marker or re-enrolls a new anchor requires a separately documented policy and explicit owner authorization. No automatic gap filling is allowed.

If the event is durable and the checkpoint update is interrupted, recovery may rebuild the checkpoint only after verifying the complete chain and confirming the last event sequence equals the TPM counter.

## 6. TPM identity and lifecycle

The provider must bind the enrolled counter to a documented TPM identity verification method suitable for the supported platform. The chosen identity material must be protected and minimized; it must not be logged or exposed in ordinary audit events.

A changed, missing, or unverifiable TPM identity is a trust change and must fail closed. Replacing a TPM, clearing TPM state, changing the provisioned NV index, or moving the audit directory to another device requires an explicit owner-controlled re-enrollment procedure. Re-enrollment must preserve the prior audit history and record the trust transition in a separately protected administrative record; it must never silently accept a new TPM as the old one.

## 7. API boundary

Keep TPM operations behind a narrow provider interface, with no TPM-specific logic leaking into the audit event schema:

- initializeAnchor() — validate an already provisioned counter and authenticated enrollment manifest; do not create either one. Load the immutable baseline B only after manifest verification.
- inspectAnchor() — return validated provider state and configuration metadata.
- readCounter() — read the current NV counter.
- incrementCounter() — perform one authorized monotonic increment and verify it.
- verifyAnchor(expectedSequence) — compare the TPM counter with checked B + expectedSequence, using the authenticated enrollment baseline.
- close() — release provider resources.

Any separate provisioning utility must be explicitly designed and approved. It is not part of runtime startup.

## 8. Performance, endurance, and operational constraints

The design increments the TPM counter once per committed audit event. No universal write-endurance, latency, or throughput assumption is permitted.

Before implementation approval, measure and document on the actual supported TPM:
- NV increment latency and sustained rate;
- vendor/platform endurance or rate limitations and applicable documentation;
- behavior under concurrent requests and process termination;
- behavior under abrupt power interruption at each commit boundary;
- impact on MCP request deadlines and throughput.

If the per-event increment is not operationally safe, do not silently batch increments or weaken the protocol. Return to the owner with measured evidence and a separately reviewed alternative.

## 9. Test and acceptance requirements

Required automated and hardware-backed coverage:

- Inspection rejects absent, wrong-type, or incorrectly attributed NV indexes.
- Provisioning is never triggered by runtime startup.
- Counter read/increment/read-back behavior is verified on the supported TPM.
- Same-TPM undefine/redefine behavior is tested and documented.
- TPM clear, identity mismatch, TPM replacement, missing TPM, and authorization failure all fail closed.
- Valid restart and persistence preserve exact counter/log sequence equality.
- Rollback of log plus checkpoint is detected.
- Every crash boundary around increment, append, fsync, and checkpoint update is fault-injected.
- No automatic gap fabrication, counter decrement, local-only fallback, or silent re-enrollment occurs.
- Concurrent writers cannot double-commit or mis-sequence events.
- Real hardware latency, rate, and endurance constraints are measured and recorded.
- Existing MCP audit regression tests remain green.

Passing software mocks alone is insufficient. Hardware acceptance is required for any claim of TPM-backed anti-rollback.

## 10. Approval and implementation gate

This document records an approved design direction only. It does not authorize code changes, dependency additions, provisioning, TPM configuration changes, APK work, deployment, or merge.

Before implementation, present a separate implementation plan identifying:
- supported Linux distribution/kernel and TPM hardware;
- TPM identity and NV authorization design;
- baseline enrollment manifest format, offline signing-key custody, verification-key pinning, anti-rollback storage/backup, and owner-authorized re-enrollment;
- exact free tooling/library strategy and compatibility evidence;
- provisioning and recovery procedures;
- fault-injection and hardware test plan;
- performance/endurance results or the plan to obtain them.

Implementation may begin only after the owner explicitly approves that separate plan. Until then, W2 must continue to be described as lacking an implemented independent anti-rollback anchor.


## 11. Superseded for ALI-QX W2 — owner removed anti-rollback requirement (2026-12-17)

This TPM design is retained as historical technical reference only. The owner has explicitly removed the independent anti-rollback condition from W2 acceptance. No TPM provider, TPM provisioning, NV counter, enrollment manifest, external witness, or implementation work is required or authorized for W2 under the revised scope.

The W2 target is the existing durable, tamper-evident local audit implementation plus Android/Termux field validation. The known limitation is accepted: restoration of an older valid local key/log/checkpoint set can roll history back. Do not describe the local audit as rollback-proof or immutable. This document is not an active implementation gate.
