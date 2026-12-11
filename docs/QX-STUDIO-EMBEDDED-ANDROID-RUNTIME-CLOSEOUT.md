# QX Studio Embedded Android Runtime — Verification Closeout

**Status:** Merged into `main`  
**Date:** 2026-12-11  
**Pull request:** [#164](https://github.com/alisrm73/ALI-QX/pull/164)  
**Merge commit:** [`2ef906fa642e20f008c428e17972250bcc4820a7`](https://github.com/alisrm73/ALI-QX/commit/2ef906fa642e20f008c428e17972250bcc4820a7)

## Delivered

- Added lifecycle cleanup for the page-owned QX engine service in `applications/qx-studio/lib/screens/qx_core_page.dart`; externally supplied engine services remain caller-owned.
- Corrected the embedded runtime dependency documentation: `node:zlib` is used by the Node build-time table generator, while the embedded mobile host requires `node:crypto`.
- Final PR commits:
  - `03d168feb3c5ae32594dcb3511d13e2485488d63`
  - `47647dc1ac0386f47428a41d12f45912bf3d89d1`

## CI verification

All four checks completed successfully on the final PR head `47647dc1ac0386f47428a41d12f45912bf3d89d1`:

| Workflow run | Result |
| --- | --- |
| Flutter checks — `48781479837` | success |
| QX Group 6 validation — `48781484826` | success |
| QX phase 3 QIR validation — `48781484781` | success |
| QX phase 5 browser validation — `48781484897` | success |

## Merge confirmation

GitHub confirmed PR #164 was merged and closed against `main` at `2026-12-11T12:32:57Z`, with merge commit `2ef906fa642e20f008c428e17972250bcc4820a7`.

## Verification boundary

These results establish repository-level implementation and CI validation only. No APK or App Bundle was produced as part of this closeout, and installation or runtime behavior on a physical Android device was not verified here.
