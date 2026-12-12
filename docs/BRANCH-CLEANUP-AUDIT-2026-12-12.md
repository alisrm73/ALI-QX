# تدقيق الفروع — 2026-12-12

المستودع: alisrm73/ALI-QX
الفرع المرجعي: main
رأس main وقت المقارنة: 78c0809578df7233b393e7facf9e587c69d58a0e
عدد الفروع: 74، منها main
نطاق الفحص: مقارنة كل فرع من الفروع الـ73 الأخرى مع main باستخدام GitHub compare.

## النتيجة التنفيذية

| التصنيف | العدد | القرار |
|---|---:|---|
| main | 1 | يبقى خط الأساس |
| فروع بلا commits متقدمة عن main (fully merged) | 10 | مرشحة للحذف؛ لا تحمل عملاً فريداً غير مدمج |
| فروع فيها commits متقدمة عن main | 63 | تُحفظ؛ لا تُحذف قبل مراجعة العمل الفريد |
| طلبات دمج مفتوحة ضمن الفروع المتقدمة | 8 | تبقى مفتوحة وخارج main حتى مراجعة مستقلة |

حالة ahead=0 تعني أن commits الفرع موجودة ضمن main. أما الفروع ذات ahead>0 فقد تحمل تغييرات أو أدلة غير موجودة على main، لذلك لا تُحذف في هذا التدقيق.

## فروع مرشحة للحذف

هذه الفروع العشرة كلها أعادت ahead=0 وfiles=[] في المقارنة مع main:

1. docs/termux-android-build-host-verification — behind 42
2. docs/termux-qx-studio-build-environment — behind 37
3. feat/android-termux-toolchain-probe — behind 14
4. feat/qx-android-ed25519-approval-host — behind 132
5. feat/qx-core-language-execution — behind 207
6. feat/qx-standalone-android-runtime — behind 91
7. feat/qx-studio-workspace-mcp-tools — behind 193
8. feat/qx-v2-policy-evaluator — behind 81
9. fix/termux-aapt2-gradle-runtime — behind 44
10. test/phase-8-independent-mcp-stdio-client — behind 114

## فروع يجب الاحتفاظ بها

كل الفروع التالية أظهرت commit واحداً أو أكثر متقدماً على main. لم تُحذف:

### تدقيق ووثائق
- audit/full-project-inventory-2026-12-11
- audit/phase-2-groups-1-10
- audit/phase-3-group-11-verification
- audit/phase-4-group-12-verification
- audit/phase-5-web-android-closeout
- audit/phase-6-export-readiness
- docs/android-build-host-verification
- docs/geometric-groups-current-ci-evidence
- docs/integration-compatibility-matrix-2026-12-11
- docs/phase-1-final-link-audit
- docs/phase-1-governance-repair
- docs/phase-2-audit-closeout
- docs/phase-6-gap-01-closeout
- docs/phase-6-gap-01-closeout-correction
- docs/phase-6-real-web-export-verification
- docs/phase-7-closeout-phase-8-mcp-baseline
- docs/phase-7-external-integrations-v1-decision
- docs/phase-8-mcp-v1-acceptance-closeout
- docs/qx-studio-repo-boundary
- docs/repository-status-addendum-2026-12-11
- docs/test-evidence-ledger-2026-12-11

### AI Assistant وRuntime
- feat/ai-assistant-free-web-search
- feat/ai-assistant-mcp-tool-routing
- feat/ai-assistant-readonly-mcp
- feat/ai-assistant-safe-foundation
- feat/geometric-groups-runtime-v2-contracts
- feat/geometric-runtime-v2-scope-main
- feat/mcp-integration-broker-bridge
- feat/mcp-trusted-integration-runtime
- feat/mcp-trusted-server-composition
- feat/phase-8-mcp-runtime-guards
- feat/phase-8-official-mcp-sdk-client
- feat/phase-8-provider-neutral-ai-gateway
- feat/phase-9-durable-mcp-audit
- feat/phase-9-mcp-deadlines-cancellation
- feat/phase-9-mcp-oidc-identity-policy
- feat/qx-agent-engine-foundation
- feat/qx-studio-ai-readonly-host
- feat/qx-studio-light-theme
- feat/qx-studio-professional-ui
- feat/qx-studio-termux-project-tools
- feat/qx-v2-integration-broker

### أدوات وميزات واختبارات
- feat/shared-runtime-conformance-fixtures
- feat/termux-android-debug-build-jobs
- fix/android-apk-install-mcp-dependencies
- fix/android-build-install-mcp-deps
- fix/phase-6-artifact-identity
- fix/qx-assistant-android-build-dispatch
- fix/qx-studio-android-mobile-runtime-preparation
- fix/qx-studio-ci-install-mcp-deps
- fix/qx-studio-mcp-tools-display
- fix/qx-studio-termux-result-receiver-hardening
- test/advanced-module-integration-conformance
- test/android-backend-compile-gate
- test/expanded-runtime-conformance
- test/flutter-embedded-runtime-conformance
- test/mcp-audit-log-capacity
- test/mcp-authz-end-to-end-denial
- test/private-mcp-loopback-integration-contract
- test/qx-studio-android-native-compile
- test/runtime-shared-conformance-fixtures
- test/trusted-mcp-http-lifecycle

## طلبات الدمج المفتوحة

هذه الفروع لا تُحذف ولا تُغلق تلقائياً؛ كل طلب يحتاج قراراً مستقلاً بعد قراءة diff:

- PR #156 — docs/phase-8-mcp-v1-acceptance-closeout
- PR #157 — plan/phase-9-private-mcp-tunnel-and-release
- PR #158 — feat/phase-9-durable-mcp-audit
- PR #159 — feat/phase-9-mcp-oidc-identity-policy
- PR #162 — feat/phase-8-official-mcp-sdk-client
- PR #167 — feat/geometric-runtime-v2-scope-main
- PR #196 — fix/android-build-install-mcp-deps
- PR #199 — fix/qx-studio-ci-install-mcp-deps

## نتيجة التنفيذ والحذف

- أُجريت المقارنات للقراءة فقط.
- لم يُحذف أي فرع في هذه العملية.
- أداة GitHub المتصلة في هذه الجلسة لا توفر عملية حذف branch/ref؛ المتاح فيها قراءة الفروع ومقارنتها وإنشاء/تحديث refs، وليس حذفها.
- لذلك لا أدّعي أن الفروع العشرة حُذفت. إنها قائمة حذف آمنة من ناحية محتوى commits، لكن يلزم تنفيذ حذف refs عبر واجهة GitHub أو اتصال يملك صلاحية حذف الفروع.
- لا توجد تغييرات على ملفات المصدر أو الاختبارات أو إعدادات الحماية.

## نقطة الاستمرار

1. احذف الفروع العشرة المدرجة أعلاه فقط بعد التأكد أن رأس main لم يتغير عن SHA المذكور.
2. أبقِ الفروع الـ63 الأخرى حتى مراجعة التغييرات الفريدة.
3. راجع PRs الثمانية واحداً واحداً، ولا تدمج أو تغلق أيّاً منها تلقائياً.
4. بعد التنظيف، أعد جرد الفروع وحدّث هذه الوثيقة مع التاريخ وSHA الجديد.
