# فهرس وثائق ALI-QX

هذا هو مدخل الوثائق الرسمي. استخدمه للوصول إلى المرجع الصحيح بدلاً من فتح الملفات عشوائياً.

## ابدأ من هنا

1. [الحالة الرسمية ونقطة التوقف](PROJECT-STATUS.md) — الحالة الحالية على main، أدلة CI، ما بقي، وأين نبدأ ونتوقف.
2. [خريطة بنية المستودع](REPOSITORY-MAP.md) — وظيفة المجلدات وأوامر الاختبار وحدود المشاريع.
3. [الخطة المعمارية التكاملية الرئيسية](../QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md) — مرجع خطة المنتج والبنود والقرارات.
4. [الدستور الهندسي للغة QX](<../الدستور الهندسي للغة QX — QX Geometric Language Specification.md>) — المرجع التصميمي للرموز الـ72.

## المراجع الحاكمة

| الموضوع | المرجع الأساسي | ملاحظة |
|---|---|---|
| حالة المشروع الحالية | [PROJECT-STATUS](PROJECT-STATUS.md) | أحدث لوحة تشغيلية؛ حدّثها عند تغير main |
| خطة المنتج والقرارات | [الخطة الرئيسية](../QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md) | لا تنشئ خطة موازية |
| هوية الرموز | [الدستور الهندسي](<../الدستور الهندسي للغة QX — QX Geometric Language Specification.md>) | اعتماد تصميمي لا يثبت التنفيذ |
| عقود الرموز | [سجل العقود JSON](../QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json) | الحالة العليا DRAFT؛ افحص كل رمز على حدة |
| توافق اللغة والمحرك | [مصفوفة التوافق](../QX/spec/GEOMETRIC-LANGUAGE-ENGINE-COMPATIBILITY.md) | تحدد حدود الطبقات |
| قواعد العمل | [التعليمات الهندسية](governance/PROJECT-ENGINEERING-RULES.md) | حدود الصلاحيات وحماية الإنجازات |
| إغلاق المراحل والدمج | [قاعدة الإكمال 100%](governance/PROJECT-ENGINEERING-RULES.md#24-قاعدة-الإكمال-الإلزامي-بنسبة-100-والدمج-والتثبيت) | لا انتقال قبل الإصلاح والاختبار والتوثيق والدمج والتحقق بعده |
| بيئة Android/Termux | [قفل بيئة Android وAPK](guides/ANDROID-TERMUX-ENVIRONMENT-LOCK.md) | سجل تاريخي خاص ببيئة المالك |

## وثائق التدقيق والحالة

- [إغلاق مرحلة Build 2026-12-13](PHASE-BUILD-CLOSEOUT-2026-12-13.md) — معايير القبول والأدلة وقرار الإغلاق والانتقال إلى Run.
- [إغلاق مرحلة Run 2026-12-13](PHASE-RUN-CLOSEOUT-2026-12-13.md) — تنفيذ QIR في VM، تكامل المضيف، اختبارات النجاح والفشل، وحدود المرحلة.
- [إغلاق مرحلة Package 2026-12-13](PHASE-PACKAGE-CLOSEOUT-2026-12-13.md) — بناء Debug APK حقيقي على main، تحقق إلزامي من التوقيع والمحاذاة، SHA-256 وروابط Artifacts.\n- [إغلاق مرحلة Version 2026-12-13](PHASE-VERSION-CLOSEOUT-2026-12-13.md) — معيار Version manifest وربطه بحزمة Android المثبتة؛ الإغلاق النهائي مشروط بنتائج CI والدمج.

- [تحقق Web Backend وChromium 2026-12-14](WEB-BACKEND-CHROMIUM-E2E-VERIFICATION-2026-12-14.md) — نتائج QX Core وChromium E2E ورفض المصدر غير الصالح، مع حدود الإثبات وما بقي مفتوحاً.

- [تدقيق الفروع وتنظيفها 2026-12-12](BRANCH-CLEANUP-AUDIT-2026-12-12.md) — مقارنة جميع الفروع، قائمة الفروع العشرة المرشحة للحذف، والفروع التي يجب الاحتفاظ بها.

| الوثيقة | دورها |
|---|---|
| [جرد المشروع والتكامل](ALI-QX-FULL-PROJECT-INVENTORY-AND-INTEGRATION-AUDIT-2026-12-11.md) | جرد شامل بتاريخ 11 ديسمبر؛ baseline تاريخي |
| [إضافة حالة المستودع](ALI-QX-REPOSITORY-STATUS-ADDENDUM-2026-12-11.md) | تصحيح لحالة MCP وPRs #185–#188 على baseline أقدم؛ لا تستخدمه وحده لحالة 12 ديسمبر |
| [مصفوفة التوافق والتكامل](ALI-QX-INTEGRATION-COMPATIBILITY-MATRIX-2026-12-11.md) | أدلة وتوافق تاريخية يجب ربطها بـSHA الخاص بها |
| [سجل اختبارات المستودع](REPOSITORY-TEST-INVENTORY-AND-VERIFICATION.md) | جرد الاختبارات ونقاط تشغيلها |
| [سجل أدلة الاختبارات](../QX/spec/TEST-EVIDENCE-LEDGER-2026-12-11.md) | نتائج تاريخية لكل commit/بيئة كما سجلت |
| [تدقيق أساس MCP](PHASE-8-MCP-BASELINE-AUDIT.md) | أساس MCP وحدوده |
| [إغلاق Web وAndroid](PHASE-5-WEB-ANDROID-VERIFICATION-CLOSEOUT.md) | إغلاق ضمن النطاق المسجل |
| [تدقيق التصدير والتسليم](PHASE-6-DELIVERY-EXPORT-ENTRY-AUDIT.md) | حدود التصدير وأدلة التسليم |
| [هندسة الإصدار](PHASE-9-W6-RELEASE-ENGINEERING.md) | تصميم بوابة الإصدار؛ لا يعني نشر إصدار |

## مراجع المجالات

- [QX Core](../engine/qx-core/README.md)
- [مرجعية ALI-QX Web](ALI-QX-WEB-ENGINEERING-BLUEPRINT.md) — التطبيق الحالي المعتمد.
- [MCP Server](../integrations/mcp-server/README.md)
- [مرجع الرياضيات المستقل](../Mathematics/README.md)
- [دليل حماية بيئة Android](guides/ANDROID-TERMUX-ENVIRONMENT-LOCK.md)

## قواعد القراءة

- main هو خط الأساس المعتمد؛ أي فرع أو PR مفتوح خارج main حتى يدمج بموافقة المالك.
- تطبيق Flutter القديم متقاعد ومحذوف؛ لا تخلط واجهة ALI-QX Web مع التطبيقات التي يولدها Android Backend.
- لا تخلط الرموز المعتمدة تصميمياً مع الرموز المنفذة تشغيلياً.
- لا تخلط اختبارات CI مع اختبار جهاز فعلي أو قبول إصدار نهائي.
- لا تحذف الوثائق القديمة لمجرد أن تاريخها أقدم؛ تحقق أولاً هل تحمل أدلة فريدة أو SHA مختلفاً.


- [سجل تقاعد تطبيق Flutter القديم](FLUTTER-QX-STUDIO-RETIREMENT-2026-12-16.md) — قرار المالك، الملفات المحذوفة، وما بقي محفوظاً.
