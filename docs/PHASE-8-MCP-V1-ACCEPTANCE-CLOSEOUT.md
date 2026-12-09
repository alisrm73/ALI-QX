# Phase 8 — MCP V1 Acceptance and Scope Closeout

**Record date:** 2026-12-10  
**Repository:** `alisrm73/ALI-QX`  
**Status:** V1 local MCP acceptance baseline — PASS; explicitly bounded closeout  
**Related PR:** #155 — independent MCP STDIO client acceptance smoke test  
**PR #155 merge commit:** `c35a332b431110aa9781e01537858859c03f9155`

## 1. Decision and scope

The Phase 8 V1 acceptance record covers the repository's local MCP server and its STDIO transport, including the runtime guards introduced in PR #154 and the independent-process client smoke test introduced in PR #155.

Within that defined scope, the MCP V1 acceptance baseline is **PASS** and may be treated as closed. This is not a claim that every optional adapter, deployment mode, external service connection, or production operational capability is implemented or validated.

The V1 boundary remains local and opt-in. No public network listener, general-purpose network access, new broad file-write surface, or ChatGPT connectivity is implied by this closeout.

## 2. Verified evidence

### 2.1 PR #155 head CI

The following workflow runs were checked against PR #155 head commit `78be63efb84d9d69e1b1c6f35bea6b7a1e944f70`:

| Workflow | Run ID | Result |
|---|---:|---|
| MCP package tests | 48413107275 | PASS |
| QX phase 3 QIR validation | 48413105984 | PASS |
| QX phase 4 VM validation | 48413105991 | PASS |
| QX Studio — Flutter checks | 48413105796 | PASS |
| QX phase 5 browser validation | 48413105978 | PASS |

The MCP workflow jobs specifically confirmed both the package test job and the independent MCP STDIO client smoke-test job completed successfully. The browser workflow completed Chromium installation and the real-browser smoke-test step successfully.

### 2.2 Independent STDIO client

A separate client process launched the real `src/stdio.js` server as a child process and completed this sequence:

1. `server/discover`
2. `tools/list` — discovered 13 tools
3. `tools/call` — called `qx_environment_list`

The client verified protocol/server metadata, tool availability, a non-error tool response, and the expected empty provider list under the deliberately disabled registry configuration.

The script removes `ALI_QX_MCP_REGISTRY_DIR` from the child environment. This test therefore does not inspect or enumerate the user's local project registry.

This is a custom independent-process STDIO smoke-test harness. It is **not** evidence of validation with an official third-party MCP SDK/client.

### 2.3 Local Termux execution

The user also ran the independent smoke-test script locally in Termux. The reported output confirmed PASS for server discovery, listing all 13 tools, the `qx_environment_list` call, and the complete independent child-process STDIO session.

The user separately reported a local MCP package test run with 31 tests passed and zero failures, cancellations, skips, or todos. This local 31-test result is distinct from the earlier 35/35 CI result associated with PR #154; the counts must not be conflated.

### 2.4 Merge record

PR #155 was merged successfully after all five listed workflow runs completed successfully.

- PR: https://github.com/alisrm73/ALI-QX/pull/155
- Merge commit: `c35a332b431110aa9781e01537858859c03f9155`

## 3. Existing runtime controls included in the V1 baseline

The merged MCP runtime guard work includes:

- Maximum 8 concurrent requests per STDIO transport instance.
- Fixed-window rate limit of 60 tool calls per 60 seconds per transport instance.
- Rejection of empty and duplicate active JSON-RPC request IDs.
- Metadata-only audit events sent to STDERR by default, with an `onAudit` host hook.
- Cooperative cancellation support for `qx_smart_test` only.
- Existing message-size and argument validation limits remain in force.
- No new network listener, permission grant, or general file-write surface was introduced.

These controls are bounded as implemented; they do not imply a global service-wide rate limiter, universal cancellation, durable audit storage, or human identity proof.

## 4. Explicitly deferred or unverified capabilities

The following are **not PASS** and are not represented as implemented by this closeout:

| Capability | Classification | V1 treatment |
|---|---|---|
| Android/Termux field validation of the Workspace bridge and protected repair flow on a physical device | NOT RUN / UNVERIFIED | Deferred; no field-validation claim |
| Official third-party MCP SDK/client interoperability | NOT RUN | Deferred; current evidence is the custom independent STDIO harness |
| Third-party provider/adapter integration | DEFERRED | Outside the accepted V1 local baseline |
| ChatGPT live connectivity | EXCLUDED FROM V1 | No connected ChatGPT session is claimed |
| Public MCP endpoint or tunnel | EXCLUDED FROM V1 | No public listener or endpoint is authorized by this record |
| Durable, tamper-evident audit persistence | NOT IMPLEMENTED / DEFERRED | STDERR and host hook are not durable storage |
| Human actor identity attribution in audit events | NOT PROVEN | `stdio-client` is a client label, not a verified human identity |
| General cancellation/deadline propagation for every tool and provider | PARTIAL / DEFERRED | Cooperative cancellation is limited to `qx_smart_test` |
| Workspace bridge and live Termux registry operation under field conditions | NOT RUN / UNVERIFIED | Not covered by the no-provider CI smoke test |
| Product Item 16 release gate, release signing, publishing, and deployment | NOT IN PHASE 8 | Remains for Phase 9 / its own acceptance evidence |

## 5. Acceptance interpretation

- **PASS:** the defined local MCP V1 STDIO acceptance baseline, including independent-process discovery, tool listing, and a successful tool call.
- **PASS:** the listed CI workflows on PR #155 head.
- **PASS:** the user-reported Termux run of the independent smoke-test script.
- **NOT RUN / UNVERIFIED:** all field and interoperability items explicitly listed in Section 4.
- **DEFERRED / EXCLUDED:** capabilities deliberately outside the V1 scope.

A successful CI run does not convert an unrun field test into PASS. A merged PR does not establish release readiness. No claim is made that Phase 9, Product Item 16, release signing, publishing, or deployment is complete.

## 6. Closeout statement

Phase 8 is closed **only for the bounded local MCP V1 acceptance scope described in this record**. All exclusions and deferred capabilities remain visible and must be reconsidered only through a separately authorized scope decision and their own evidence-based acceptance gates.

This record does not modify the product's release status and does not authorize public exposure, external integrations, or changes to the main branch beyond the reviewed documentation PR.
