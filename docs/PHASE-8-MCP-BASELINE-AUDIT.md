# ALI-QX — تدقيق خط أساس المرحلة الثامنة: MCP

**التاريخ:** 2026-12-10  
**المستودع:** alisrm73/ALI-QX  
**مرجع البدء:** main عند 418865bc7e07d5c79a13694a2aa316e3b6fa32e7  
**النوع:** تدقيق توثيقي للمصدر والمراجع والأدلة الموجودة؛ لا يغيّر الشيفرة ولا يشغّل اختبارات جديدة.

## 1. القرار والنطاق

المرحلة الثامنة في QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md هي استكمال Product Item 15 — MCP. الهدف ليس إنشاء MCP من الصفر؛ توجد نواة محلية مدمجة بالفعل. المطلوب هو استكمال حدود التشغيل والأمان والتحقق من العميل الفعلي، مع احترام قرار المالك بالمجانية فقط وعدم فتح endpoint عام أو استخدام Secure MCP Tunnel المدفوع.

يبقى Product Item 7 مستثنى من V1 بقرار مستقل. ولا تنتقل صلاحيات Product Item 14 (التسليم/التصدير) إلى MCP تلقائياً.

## 2. جرد المكونات الموجودة

| المسار | الدور المثبت في المصدر |
|---|---|
| integrations/mcp-server/src/index.js | أدوات QX Core: تنفيذ لغة محدود، إنشاء/مراجعة/اعتماد مشروع، التحقق من Manifest، إدارة الموفّرات والمشاريع، التشخيص، اقتراح/معاينة/تنفيذ إصلاح، وتشغيل Smart Tests. |
| integrations/mcp-server/src/stdio-transport.js | JSON-RPC عبر STDIO؛ MCP protocol 2026-07-28؛ اكتشاف وقائمة أدوات عديمة الحالة. |
| integrations/mcp-server/src/termux-provider.js | سجل محلي اختياري للمشاريع المعتمدة، بقدرتي project.list وproject.open؛ حد 200 مشروع وقفل تسجيل حصري ورفض الاستبدال. |
| integrations/mcp-server/src/workspace-tools.js | عميل loopback موثّق بـBearer token؛ أدوات Workspace اختيارية للقراءة والتحليل، مع مهلات للطلبات. |
| applications/qx-studio/ | Workspace bridge في QX Studio؛ loopback محلي، رمز جلسة، وموافقة Android أصلية وتوقيع Ed25519 لمسار الإصلاح المحدد. |
| integrations/mcp-server/test/ | اختبارات الخادم، STDIO، Termux، وWorkspace. |

### الأدوات

خادم QX يعلن 13 أداة:
qx_language_execute, qx_project_draft_create, qx_project_review_submit, qx_project_approve, qx_project_manifest_validate, qx_environment_list, qx_project_list, qx_project_select, qx_project_diagnose, qx_repair_propose, qx_repair_preview, qx_smart_test, qx_repair_execute.

عند تفعيل Workspace bridge تضاف أربع أدوات:
qx_workspace_project_list, qx_workspace_entries, qx_workspace_read, qx_workspace_analyze.

## 3. سجل الدمج

- PR #118: خادم MCP المحلي الأولي وموفّر Termux الأساسي؛ يسجل القسم 18 من الخطة تاريخ الدمج.
- PR #123، commit 243f8797d94cb20c08094e75bbdbf5b77cbf974a: أدوات Workspace للقراءة والتحليل.
- PR #139، merge commit 743c35fa37ccb097fdded2ea35823c2b32257663: وسيط موافقة Android وجسر إصلاح Workspace المحمي، وتكامل MCP/QX Core واختباراته.
- PR #152، merge commit 418865bc7e07d5c79a13694a2aa316e3b6fa32e7: قرار استثناء Product Item 7 من V1؛ لا يغيّر MCP runtime.

## 4. أدلة CI المتاحة

الأدلة التالية مرتبطة تحديداً بـCommit 743c35fa37ccb097fdded2ea35823c2b32257663:

| التشغيل | النتيجة | النطاق |
|---|---|---|
| 47655091221 | **687/687 PASS** | QX Core tests |
| 47655091264 | **31/31 PASS** | MCP package tests |
| 47655091264 | **97/97 PASS** | Flutter tests |
| 47655091264 | **PASS** | Flutter Analyze |

0 failures، 0 cancelled، 0 skipped في تشغيل MCP. هذه نتائج CI على SHA المحدد، وليست إعادة اختبار على HEAD الحالي 418865bc7e07d5c79a13694a2aa316e3b6fa32e7، ولا تثبت تجربة فعلية على هاتف Android أو اتصال ChatGPT.

## 5. ضوابط موجودة في المصدر

- STDIO محلي؛ لا يفتح منفذاً عاماً.
- MCP stateless؛ كل عملية مشروع تحدد الموفّر والمشروع.
- مدخلات الأدوات ومخططاتها محددة، مع حد إدخال عام 2 MiB.
- حد الموفّرات 32، حد المشاريع 200، حد التغييرات 20، وحد حجم تغيير مفرد 10 MiB.
- سجل Termux يفرض حد 200 مشروع بقفل تسجيل حصري، ويمنع استبدال السجل الموجود، ويرفض الروابط الرمزية والمدخلات غير المتوقعة.
- Workspace bridge يقبل IPv4 loopback فقط ويتطلب Bearer token؛ طلباته لها مهلات، ويمنع redirect.
- أدوات Workspace للقراءة فقط؛ الكتابة محصورة بمسار إصلاح محدد يتطلب موافقة Android أصلية وتوقيع Ed25519 وبصمة/تحدي مرتبطين بالتغييرات.
- لا shell عام، ولا صلاحيات عامة للملفات، ولا تصدير/نشر عبر MCP.

## 6. الفجوات التي لم تثبت بعد

1. **اتصال ChatGPT الفعلي:** غير منفذ وغير مختبر. قرار المالك يمنع Secure MCP Tunnel المدفوع وendpoint العام والخدمات المدفوعة؛ لا نغيّر هذا القرار.
2. **اختبار Android ميداني:** README يصرّح أن Workspace والقراءة والإصلاح المحمي لم تُختبر على هاتف فعلي.
3. **معدل الاستدعاء والتزامن:** لم يظهر في المصدر المفحوص منظم معدل أو حد تزامن موحد على مستوى كل أدوات MCP.
4. **المهل والإلغاء:** توجد مهلات لبعض طلبات Workspace وSmart Test، لكن لا توجد آلية إلغاء عامة في STDIO؛ النقل يتجاهل إشعارات JSON-RPC ولا يدعم إلغاء عمليات طويلة حالياً.
5. **سجل التدقيق:** توجد تقارير أخطاء ونتائج، لكن لم يثبت وجود سجل تدقيق موحد لكل استدعاء يسجل الفاعل/الأداة/المشروع/النتيجة دون محتوى حساس.
6. **موفّر ثالث:** لا يوجد دليل اختبار موفّر ثالث مستقل يثبت قابلية التبديل end-to-end.
7. **الاختبارات على HEAD الحالي:** لا توجد إعادة تشغيل بعد commit 418865bc7e07d5c79a13694a2aa316e3b6fa32e7 ضمن هذا التدقيق.

تُعامل هذه النقاط كـOPEN أو NOT VERIFIED، لا كـPASS ولا كفشل مثبت. لا تُجرى تغييرات تنفيذية قبل تثبيت عقد ومعيار قبول لكل فجوة.

## 7. ترتيب العمل المقترح داخل المرحلة الثامنة

1. تثبيت عقد موحد لمعدل الاستدعاء والتزامن والمهل والإلغاء وسجل التدقيق، مع الحفاظ على stateless MCP.
2. إضافة/استكمال الاختبارات السلبية والإيجابية للحدود، وخصوصاً الضغط والتزامن والمهل والفشل الجزئي ومنع إعادة المحاولة.
3. تدقيق مسار موافقة Android والتوقيع ورفض الموافقة وتغير البصمة وإعادة استخدام التفويض.
4. اختبار موفّر ثالث اختباري دون تغيير خادم MCP أو QX Core.
5. إجراء اختبار ميداني على Android بعد موافقة المستخدم على خطوات الاختبار؛ لا تعديل على جهاز أو حساب دون إذن.
6. إعادة تشغيل اختبارات MCP وQX Core وFlutter المتأثرة على commit محدد وحفظ النتائج.
7. بحث مسار عميل MCP مجاني ومتوافق فقط. إذا لم يوجد، يسجل اتصال ChatGPT كاستثناء/قيد مفتوح ولا تُفتح خدمة مدفوعة.

## 8. بوابة الخروج

لا تُغلق المرحلة الثامنة حتى تتوفر:
- اختبارات أمنية وقراءة/كتابة مقيدة ناجحة.
- إثبات الموافقة البشرية والتوقيع والتفويض أحادي الاستخدام.
- إثبات حدود الحجم والمهلة والتزامن ومعدل الاستدعاء وسجل التدقيق.
- اختبار Workspace فعلي على Android.
- اتصال حقيقي بعميل MCP متوافق، أو قرار مالك صريح بتأجيل هذا الجزء مع إبقائه مفتوحاً وعدم الادعاء بالاتصال.

**الحالة الحالية:** MCP المحلي مدمج ومختبر CI على SHA محدد، لكن المرحلة الثامنة **IN PROGRESS — NOT CLOSED**.


## 9. متابعة التنفيذ — ضوابط النقل المحلية

**فرع العمل:** feat/phase-8-mcp-runtime-guards  
**المرجع الأساسي:** main عند 4ef11f6d96d0b412382b7b01d4886995cd50788d  
**النطاق:** طبقة STDIO فقط؛ لا تغيير في صلاحيات QX أو موفّرات البيئة أو مسار الإصلاح.

أضيفت إلى integrations/mcp-server/src/stdio-transport.js ضوابط تشغيلية:

| الضابط | القيمة الافتراضية | سلوك الرفض |
|---|---:|---|
| الطلبات المتزامنة | 8 | JSON-RPC -32028 |
| معدل استدعاء الأدوات | 60 لكل 60 ثانية لكل عملية | JSON-RPC -32029 |
| حجم رسالة STDIO | 2 MiB (قائم سابقاً) | Parse error |

- لا توجد قائمة انتظار؛ الطلب الزائد يُرفض مباشرةً.
- أضيفت سجلات أحداث metadata-only لكل tools/call، افتراضياً إلى STDERR، مع واجهة onAudit لتمريرها إلى مضيف يحفظها.
- لا تُسجل arguments أو محتويات الملفات أو الأسرار. ويُعرّف actor باسم stdio-client فقط، ولا يدّعي إثبات هوية بشرية.
- أضيفت اختبارات تغطي حد التزامن، وحد المعدل، وعدم تسريب معاملات الطلب إلى سجل التدقيق.

**حالة التحقق:** أُنشئت الاختبارات على الفرع، لكن لم تُعلن PASS قبل نتائج CI الفعلية. أضيف تمرير AbortSignal إلى qx_smart_test فقط عبر إشعار notifications/cancelled؛ ويستطيع QX smart-test runner إبلاغ executor بالإلغاء تعاونياً. لا يشمل ذلك بقية الأدوات أو عمليات الموفّرات أو مضيف الموافقة، ولا يمكن إنهاء executor يتجاهل الإشارة قسرياً. كما أن سجل STDERR الافتراضي ليس مخزناً دائماً أو tamper-evident ما لم يوفّر المضيف ذلك.

### تحديث تصنيف الفجوات

| الفجوة | الحالة بعد التغيير |
|---|---|
| حد تزامن موحد على نقل STDIO | IMPLEMENTED — TEST PENDING |
| حد معدل استدعاء على نقل STDIO | IMPLEMENTED — TEST PENDING |
| أحداث تدقيق metadata-only | IMPLEMENTED — TEST PENDING؛ الحفظ الدائم مسؤولية المضيف |
| إلغاء العمليات الجارية | PARTIAL — qx_smart_test فقط؛ بقية الأدوات والموفّرات OPEN |
| مهلة شاملة لكل الموفّرات والأدوات | OPEN — NOT VERIFIED |
| هوية بشرية موثقة للفاعل | OPEN — غير متاحة من STDIO الحالي |
| Android ميداني / عميل ChatGPT / موفّر ثالث | OPEN — لم تتغير |

تبقى المرحلة الثامنة **IN PROGRESS — NOT CLOSED**. لا تُغلق أي فجوة بناءً على وجود الشيفرة وحده؛ يلزم تشغيل الاختبارات ومراجعة نتائجها.


### STDIO request identifier and limit scope

The transport rejects empty string request IDs and duplicate IDs while an earlier request with that ID is still active. Rate-limit and concurrency counters are scoped to one transport instance; the standard launcher creates one instance per process. They are not shared across multiple independently constructed transport instances.


## CI verification update — 2026-12-10

On branch head `009c11138a592a9cfdb7adbe959db2ea3cf70a68`:

- MCP package workflow run `48412020195`: **35/35 PASS**, 0 failed, 0 cancelled, 0 skipped.
- The run includes the STDIO concurrency, rate-limit, metadata-only audit, smart-test cancellation, and empty/duplicate active request-ID tests.
- The earlier run `48411904802` had 34 pass / 1 fail because the new test listener consumed the first response sharing the same JSON-RPC ID. The test harness ordering was corrected; the later run passed.
- QX Core test workflow run `48412020526`: job completed successfully.
- QIR workflow run `48412020676`: job completed successfully.
- The QX Core MCP bridge step in Flutter workflow run `48412020293` completed successfully; Flutter setup/analyze/test had not yet completed at the time of this record.
- Browser workflow run `48412020226` was still running at the time of this record.

These results verify the MCP package and the listed CI jobs on the stated SHA only. They do **not** establish Android field validation, a third independent provider, a real MCP client session, or ChatGPT connectivity. Smart-test cancellation coverage is a transport-level test and does not prove end-to-end cancellation of every executor. Phase 8 remains **IN PROGRESS — NOT CLOSED**.


### Final CI completion update

The previously running checks subsequently completed successfully on the same PR validation head:

- QX Studio / Flutter run `48412020293`: **success**; MCP bridge test, Flutter dependency resolution, Analyze, and Flutter tests all completed successfully.
- QX phase 4 VM run `48412020526`: **success**.
- QX phase 3 QIR run `48412020676`: **success**.
- QX phase 5 browser run `48412020226`: **success**.
- MCP package run `48412020195`: **35/35 PASS**.

This supersedes the earlier interim note that Flutter and browser jobs were still running. The CI evidence remains tied to commit `009c11138a592a9cfdb7adbe959db2ea3cf70a68`; documentation-only commits after that SHA do not change the tested source. Physical Android Workspace validation, a third provider, a real MCP client session, general cancellation/deadlines, and durable host-side audit storage remain OPEN.
