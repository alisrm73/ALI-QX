# Phase 2 — Groups 1–10 audit baseline

**Status:** IN PROGRESS — documentation reconciliation prepared; pending PR and post-merge verification. No source-code changes.
**Repository:** `alisrm73/ALI-QX`
**Baseline branch:** `main`
**Baseline commit:** `7f4d4163a2a810a0c65bdce2097d0ced7407aa51`
**Working branch:** `audit/phase-2-groups-1-10`
**Controlling plan:** `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`, Phase 2 (Groups 1–10).

## Scope and guardrails

Follow the master plan's order: Group 2 evidence attribution; Group 4 TRANSFORM evidence; then reconcile Groups 1, 3, 7, 8, 9, and 10 with the implementation already present. Preserve the approved closure and constraints of Groups 5 and 6. Do not rewrite implementation, change glyphs/Unicode/Grammar/QIR schemas, introduce runtime behavior, or rerun successful historical tests without a source or environment reason. Never attribute a result to a different commit than the evidence supports.

## Initial audit findings

| Area | Verified state | Disposition |
|---|---|---|
| Group 1 — Creation & Definition | All six symbols have Semantic implementation and deterministic QIR metadata only; VM/Web runtime is intentionally not designed. Focused 8/8 and QIR metadata 5/5 were recorded on `5d773ebe768803ebf7dc0e3cdb1a975c70f6dd9f` (PR #86). Historical full qx-core 633/633 is separately recorded on source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`. The focused-test commit diverges from current main; the full-suite source commit is an ancestor of main. | Preserve both evidence scopes separately. Do not imply the focused run occurred on current main. |
| Group 2 — Data & Storage | DATA/STORE/COLLECTION 17/17 Semantic and 60/60 QIR/VM/Web; VALUE 71/71; RECORD 75/75, 44/44, and 58/58 across three focused runs. Their exact tested HEAD/Node details were not captured in the supplied records. FETCH unresolved-parameter regression 1/1 is recorded on `d0421d67ea804f98f20d31563866300792b24e03`, Node v24.22.3; historical full qx-core 633/633 on `8e6fb159541b5bdc94f5eb14ec2c86b4f2899f90`, before that regression test was added (PR #85). | Add recovered full SHA values for the FETCH records. Keep missing SHAs for the other focused runs explicitly unknown; do not infer them. |
| Group 3 — Interface & Design | All six symbols and UI Registry lock regression are covered by full qx-core 628/628 on source commit `a97caee44d3cb7bf8e7a1178ce51dad6a72277b3`; the dedicated evidence file is present. | No implementation change. Preserve the distinction between historical full-suite evidence and a new run on current main. |
| Group 4 — Execution & Processing | EXECUTE 206/206; PROCESS 214/214; COMPUTE 187/187; TRANSFORM earlier 190/191 followed by targeted Browser Runtime regression 1/1 on `88951687436208ebb37f859535e0a5698a490fa7`; ACTION 221/221; FINISH 224/224. | Keep the TRANSFORM limitation explicit: the focused group was not rerun as 191/191. Record its exact targeted-regression SHA in the master plan. |
| Groups 5–6 | Approved V1 closures and limitations remain recorded; Group 5 LIST equality remains unsupported. Group 6 test records retain their missing tested SHA and staged-fixture limitation. | Protected; do not reopen or broaden scope. |
| Group 7 — Linking & Communication | Metadata-only declaration and QIR 2.2 scope. Focused 15/15 and 11/11; historical full qx-core 569/569. The full-suite SHA and Node version were not captured. PR #99 reconciled the documentation. | Existing docs/source agree on the metadata-only boundary. Preserve missing evidence metadata. |
| Group 8 — Security & Permissions | Metadata-only declaration and QIR 2.2 scope; no authentication, authorization enforcement, encryption, or runtime validation. Focused 8/8 and AST adapter 18/18; historical full qx-core 569/569 without tested SHA/Node version. PR #100 reconciled the documentation. | Existing docs/source agree on the boundary. Preserve missing evidence metadata. |
| Group 9 — Input & Output | QIR 2.3 I/O instructions, VM `ioHost` sync/async boundary, Web run-scoped memory behavior, and static-build RECEIVE rejection without a trusted host. Historical full qx-core 568/568; tested SHA/Node version were not captured. PR #101 reconciled the contracts. | Existing docs/source agree on the host boundary. Preserve missing evidence metadata. |
| Group 10 — Calls & Components | CALL/FUNCTION typed execution; MODULE/COMPONENT declaration metadata only; EVENT metadata; TRIGGER explicit trusted-host dispatch. Full qx-core 633/633 on `73e3fee7b21d7727385f83b3fc34e23326e3da30`, Termux Node v24.22.3. The detailed contract body explicitly says APPROVED V1 despite its historical DRAFT filename suffix. | Preserve per-symbol boundaries and historical filename; do not rename or claim autonomous events/cross-module loading. |

## Confirmed cross-document discrepancy

The master-plan audit row AUD-09 still says the contract JSON has an old constitution source hash and requires regeneration. Direct blob verification at this baseline shows:

- Constitution file blob SHA: `430816e0efffdac383d4436eaf7e2853d972b1a4`.
- Runtime symbol registry blob SHA: `52ab0f9341e5cb2105c528c157b4b7faa5c32e86`.
- `GEOMETRIC-SYMBOL-CONTRACTS-V1.json.generatedFrom` contains those exact two values.

Therefore AUD-09 is stale in the master plan; the JSON source fingerprints themselves match the current source files. The historical `generatedFrom.branch` value is provenance and is not changed merely because this audit uses a new branch.

## Reconciliation performed

- Corrected master-plan AUD-09: the current contract JSON fingerprints match the current constitution and runtime registry blobs; no JSON regeneration was needed.
- Replaced the abbreviated Group 2 FETCH evidence SHAs with their full values in the master plan, contract JSON, and coverage matrix. The two test records remain separate: the 1/1 targeted regression on `d0421d67ea804f98f20d31563866300792b24e03` and the earlier 633/633 full suite on `8e6fb159541b5bdc94f5eb14ec2c86b4f2899f90`.
- Added the exact TRANSFORM targeted-regression SHA `88951687436208ebb37f859535e0a5698a490fa7` to the master plan and coverage matrix. The prior 190/191 result remains visible; 191/191 is not claimed.
- Reconciled the current Group 1, 3, 7, 8, 9, and 10 contract/evidence boundaries against their implementation/evidence records. No runtime or contract redesign was indicated. Groups 5 and 6 remain protected and unchanged.

## Static validation of the reconciled branch

- Recursive repository tree: complete (`truncated=false`).
- Contract JSON: parses successfully; 72 symbols total; 12 groups with six symbols each; zero duplicate symbol IDs and zero duplicate glyphs.
- All JSON `referenceDocuments` paths resolve in the branch tree.
- `generatedFrom.constitutionBlobSha` matches the current constitution blob SHA `430816e0efffdac383d4436eaf7e2853d972b1a4`.
- `generatedFrom.registryBlobSha` matches the current registry blob SHA `52ab0f9341e5cb2105c528c157b4b7faa5c32e86`.
- No tests were rerun: this reconciliation changes documentation/evidence attribution only.

## Planned closure work

1. Correct AUD-09 in the master plan to record the verified hash match and close that audit item.
2. Expand the two abbreviated FETCH evidence SHAs in the Group 2 JSON and master-plan summaries, preserving the historical distinction between the targeted regression and the earlier full-suite run.
3. Add the exact TRANSFORM targeted-regression SHA to the relevant Group 4 summaries without changing the 190/191 historical result or claiming 191/191.
4. Perform a final cross-check of the master plan, symbol-contract JSON, coverage matrix, and implementation/evidence documents for Groups 1–10.
5. Validate JSON, inspect the complete diff, and use a PR for the documentation-only reconciliation. Close Phase 2 only after the exit gate in the master plan is satisfied.

## Explicit non-claims

- No new tests have been run as part of this audit baseline.
- Historical test results are not represented as CI results or as runs on current main.
- No Android APK build, install, or field test is claimed.
- Missing historical tested SHAs, Node versions, or command output remain unknown unless an authoritative repository record supplies them.
