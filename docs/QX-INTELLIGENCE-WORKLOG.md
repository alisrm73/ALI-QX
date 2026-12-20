# QX Intelligence Work Log

## Phase 1 — local assistant coordinator foundation

- Date: 2026-12-21.
- Repository: \`alisrm73/ALI-QX\`, branch \`main\`.
- Starting main commit inspected: \`15c0e3995327185d9f94bca2c9e034bbf3266613\`.
- Scope approved by owner: implement the first hybrid-QX intelligence phase; preserve existing files and work; no paid services, installations, or configuration changes without explicit approval.
- Implementation: provider-neutral assistant coordinator; explicit injected provider only; bounded JSON text protocol; read-only MCP allowlist; QX Core idea-analysis delegation; offline mock-provider tests.
- Security boundary: no default model/provider/endpoint/credentials; no direct network/filesystem/shell access; no project approval, repair execution, write, smart test, build start, artifact transfer, or connector tool callable by model output.
- Files: \`integrations/mcp-server/src/ai-assistant-runtime.js\`, \`integrations/mcp-server/test/ai-assistant-runtime.test.js\`, \`integrations/mcp-server/AI-ASSISTANT-RUNTIME.md\`, \`integrations/mcp-server/package.json\`, and this work log.
- Initial local validation: Node.js 22.16.0 isolated scratch harness; syntax checks passed and 12/12 mock-focused runtime tests passed. A thirteenth integration test was subsequently added for the real QX Core default dynamic import and passed in the Termux repository worktree (13/13 total).
- At initial commit time, the complete MCP suite and live services had not been run. Later owner-run verification is recorded in the verification update below. No live provider, live Mwmbl request, Android build, APK signing, installation, device UI test, or GitHub Actions was run.
- Cost/environment: no dependency installation, package upgrade, service activation, network request, CI workflow, or paid quota used.
- APK/build/install status: not part of Phase 1; no APK build or installation.
- Decision: retain the coordinator as an isolated Termux-side foundation. Next verification should run the focused test in the actual repository and separately exercise the default QX Core import before connecting Android UI.

- Follow-up coverage added: a direct test now exercises the default dynamic import of the real QX Core analyzeProjectIdea() and asserts the resulting model is only ready_for_review, with no approval and no persistence. This additional test is committed but awaits execution in the actual repository checkout.


## Verification update — Phase 1 and MCP baseline

- Date: 2026-12-21.
- Owner-run focused QX Assistant Runtime tests: 13/13 passed, including the default dynamic import of the real QX Core idea analyzer.
- Owner-run full MCP suite before web-search integration: 186/186 passed, 0 failed, 0 skipped. The isolated test worktree initially could not resolve the existing `jose@6.3.1` dependency; tests passed after linking its `node_modules` to the already-existing local dependency directory. No package installation or dependency change occurred.

## Phase 2 — trusted Mwmbl web-search tool

- Owner approval: 2026-12-21. Approved sending only explicit search-query text to the free anonymous Mwmbl HTTPS API.
- Implementation scope: expose `qx_web_search` only when a trusted search host is injected; instantiate the fixed Mwmbl client only in mobile AI-assistant mode; permit this exact tool through the QX Assistant Runtime allowlist.
- Security limits: fixed HTTPS endpoint; query length at most 500 characters; Mwmbl client limits result count, response bytes, timeout, and request rate; only HTTPS result links survive normalization; result payload is bounded to 64 KiB before returning to MCP; no arbitrary URL fetch or page scraping; upstream error details are not exposed; tool results remain untrusted data.
- Network behavior: constructing the Mwmbl client and listing tools makes no request. A network request occurs only when `qx_web_search` is explicitly called. No Android INTERNET permission or WebView CSP change is part of this phase.
- Files changed: `integrations/mcp-server/src/ai-web-search.js`, `integrations/mcp-server/src/ai-assistant-mcp.js`, `integrations/mcp-server/src/mobile-stdio.js`, `integrations/mcp-server/src/ai-assistant-runtime.js`, `integrations/mcp-server/test/ai-assistant-mcp.test.js`, `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js`, `integrations/mcp-server/test/ai-assistant-runtime.test.js`, and this documentation.
- Tests added: trusted-host injection/advertisement, bounded query validation, signal forwarding, safe error envelopes, mobile tools/list exposure, runtime dispatch, and untrusted-result framing.
- Verification completed in the isolated Termux worktree at commit `47202ce391ad7275ba764ffdf6d31879bba7c46d` (short: `47202ce3`): focused Mwmbl/runtime/mobile coverage passed 33/33; the complete MCP suite passed 191/191 with 0 failures and 0 skips.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no permission/CSP/configuration changes, no dependency installation, no paid service or quota.
- Live read-only verification (2026-12-21): a direct Mwmbl client call returned 8 normalized results; the real `mobile-stdio.js` process then handled an MCP `tools/call` for `qx_web_search` and returned `isError: false`, `resultCount: 8`, provider `mwmbl`, and `resultType: complete`. This confirms the Termux mobile-STDIO/MCP host path, not the installed Android app UI.
- Test-worktree state after verification: detached HEAD at `47202ce3`; no tracked file modifications; the only untracked item is the existing `integrations/mcp-server/node_modules` dependency symlink used to avoid installing packages. The original `~/ALI-QX` worktree was not modified by these tests.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no Android INTERNET permission or WebView CSP/configuration changes, no dependency installation, no paid service or quota.
- Decision: the bounded Mwmbl MCP tool and Termux mobile-STDIO path are verified. Keep conversational model activation and Android UI integration separate and pending explicit design review/approval.
