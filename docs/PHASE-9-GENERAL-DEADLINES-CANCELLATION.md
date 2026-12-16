# ALI-QX — W4 Request Deadlines and Cooperative Cancellation

Date: 2026-12-10  
Branch: feat/phase-9-mcp-deadlines-cancellation  
Parent baseline: W2 durable audit + W3 OIDC principal policy  
Status: IMPLEMENTED ON MAIN — AUTOMATED CI VALIDATED; ANDROID / TERMUX FIELD VALIDATION PENDING

## 1. Implemented behavior

- STDIO transport and the private Streamable HTTP transport create a request-scoped AbortController for every MCP tool call, not only qx_smart_test.
- The default tool execution deadline is 120,000 ms. Hosts may configure 100–300,000 ms.
- The MCP notifications/cancelled notification aborts any active tool request by its JSON-RPC request ID.
- The request signal is passed to the MCP server and propagated through both transports:
  - Termux provider list/open operations.
  - Workspace bridge list/read/entries/analyze HTTP calls.
  - Android native approval bridge request wait.
  - QX project repair execution and its per-file write path.
  - Existing Smart Test runner (which already accepts AbortSignal and has its own bounded timeout).
- Workspace HTTP calls combine the caller's AbortSignal with their own bounded request timeout.
- Durable audit distinguishes deadline_exceeded, cancelled, and completed_after_abort outcomes. A tool that completed despite an abort is not falsely recorded as cancelled.

## 2. Repair semantics

QX repair execution checks cancellation between file writes. An in-flight file write is not forcibly interrupted:
- If cancellation arrives before the next file write, the remaining paths are reported as not run/cancelled.
- If cancellation arrives during a local filesystem write, that single write is allowed to complete or fail according to the existing workspace atomicity and precondition rules; the repair runner then observes cancellation before starting the next file.
- If cancellation aborts the HTTP response for an Android Workspace write, the remote write may already have completed. The repair report marks the current file outcome as unknown and tells the operator to inspect it before retrying.
- Multi-file repair remains non-transactional. A cancellation can therefore produce a partial or uncertain result, which is returned with per-file evidence.
- The code deliberately does not race a write promise against a timeout and abandon it in the background.

## 3. Synchronous bounded operations

Some QX operations are synchronous and bounded by existing input/instruction limits (for example parsing, semantic analysis, QIR lowering, and VM execution). JavaScript cannot process a timer or cancellation notification while synchronous code is blocking the event loop. These operations are checked before dispatch and are bounded, but they are not forcibly interrupted mid-call. If the deadline expires after the synchronous operation has completed, the transport records completed_after_abort/deadline_exceeded without misrepresenting the underlying operation as rolled back.

## 4. Provider contract

Environment providers may accept an optional second options argument containing { signal }. Providers that perform asynchronous work must honor it at their I/O boundaries. A provider that ignores the signal is not forcibly killed by this layer; such providers must remain untrusted/unavailable for operations requiring a hard cancellation guarantee until separately isolated or validated.

## 5. Tests added

- Generic cancellation notification aborts a non-Smart-Test tool request.
- Request-wide deadline aborts a non-Smart-Test tool request and is reflected in the audit outcome.
- Workspace bridge propagates an external AbortSignal to an in-flight HTTP request.
- Existing Smart Test cancellation and durable audit tests remain in the suite.

## 6. Not yet proven

- The integrated MCP package suite passed on PR #243 tested source head `2a3bddbe89651410ba3378536958e30c5f1a2d8e` (workflow run `49674829101`): 129/129 passed, zero failures, zero cancelled, zero skipped. The suite includes the generic STDIO cancellation/deadline tests, Workspace signal propagation, and private HTTP cancellation/deadline coverage.
- Real Android/Termux process-level cancellation is not yet validated. This work covers MCP request cancellation and the Workspace HTTP approval/read/write path, not proof that Android can terminate every Termux process immediately.
- Synchronous bounded operations are not preemptible.
- Third-party provider cancellation behavior is not established.
- The official tunnel client's per-command response deadline must be reconciled with this local deadline in the later HTTP/tunnel interoperability gate.
- No physical device or production workspace was used.

## 7. Acceptance boundary

W4 can be marked PASS only after the new tests and all impacted CI complete on the exact branch head, and the Android/Termux field procedure proves cancellation and cleanup behavior on a supported device. The automated CI requirement is met for the integrated source tested above; the Android/Termux field requirement remains NOT RUN.


## 8. HTTP transport evidence

The private Streamable HTTP adapter uses the official MCP SDK v2 Node transport and applies the same bounded deadline/cancellation contract. At source head dafe54bfca6f601f2cba497f7353f74b9f2d05c5:
- HTTP request-wide cancellation notification test: PASS.
- HTTP request-wide deadline test: PASS.
- Interrupted remote repair response test: PASS with outcome-unknown reporting.
- MCP package: 66/66 passed, 0 failed.
- QX Core: 690/690 passed.
- Browser validation: success.
- Flutter analyze completed and 97 Flutter tests passed; two deprecation info notices were reported, not failures.

These results are automated CI evidence only. Android Termux process-level cancellation, official tunnel-client deadline interaction, and physical-device behavior remain NOT RUN.
