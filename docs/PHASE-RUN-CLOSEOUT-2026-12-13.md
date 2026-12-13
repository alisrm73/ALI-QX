# إغلاق مرحلة Run — 2026-12-13

**الحالة: مكتملة 100% ضمن معايير قبول Run المحددة أدناه.**

- المستودع: `alisrm73/ALI-QX`
- خط الأساس التنفيذي المثبت: `52da9f22b68f89f35ecbecac4ab615b252156e32`
- main الحالي عند إعداد السجل: `05ecb9ed42b0d9a862b5bcfb4269342574a603a3`
- نطاق Run: تنفيذ QIR الناتج من Build داخل QX VM، وربطه بمضيف دورة حياة موثوق مربوط بمشروع معتمد وخطة بناء ثابتة، والتحقق من نجاح/فشل التنفيذ قبل السماح بالانتقال إلى Package.
- لا تشمل Run إنتاج APK أو توقيعه أو تثبيته أو نشره؛ هذه أعمال Package وDeploy أو تحقق جهاز منفصل.

## 1. معايير القبول ونتيجتها

| المعيار | دليل التحقق | الحالة |
|---|---|---|
| Run يستهلك مخرجات Build السابقة ولا يقبل مرجعاً مفقوداً | `android-build-adapter.js` يسترجع artifactRef من Build ثم ينفذ QIR المرفق به | PASS |
| تنفيذ QIR فعلياً داخل QX VM مع قفل UI الخاص بالمشروع | Android adapter يستدعي `runQIR` مع `skipProjectLifecycle: true` و`uiLock`، ويحفظ runtimeResult ويعيد runtimeCompleted/outputCount | PASS |
| ربط التشغيل بالمشروع وخطة البناء المعتمدين | `project-lifecycle-host.js` يثبت project/buildPlan، ويتحقق من طلب المراحل ومواقع المصدر، ولا يقبل بدائل من QIR | PASS |
| تمرير طلب دورة الحياة من VM إلى المضيف وانتظار النتيجة | `GROUP-12-VM-LIFECYCLE-EXECUTION.md` يوثق `runQIRAsync` و`projectLifecycleHost.execute` وربط المضيف بالمنسق | PASS |
| نجاح Android lifecycle عبر المراحل الخمس | `android-build-adapter.integration.test.js` — اختبار دورة compile/build/run/package/version، مع تحقق runtimeCompleted وبصمة APK والحزمة والإصدار | PASS |
| فشل Run يمنع Package وVersion | اختبار Android RUN failure يثبت توقف المنسق بعد الفشل وعدم استدعاء buildApk | PASS |
| مرور VM عبر المضيف المعتمد ورفض Deploy غير المصرح به | اختبارات Android VM lifecycle تتحقق من المراحل الخمس، وهوية المشروع والخطة ومواقع المصدر، ورفض DEPLOY قبل أي آثار جانبية | PASS |
| تكامل Web lifecycle وفشل Run | `build-orchestrator.integration.test.js` — 3 اختبارات؛ نجاح Web lifecycle عبر QIR/VM الحقيقيين، وفشل Run يمنع Package ولا يكتب ملفات التسليم | PASS |
| مجموعة اختبارات Core على خط الأساس التنفيذي | [Core Validation run 49097011083](https://github.com/alisrm73/ALI-QX/actions/runs/49097011083) — 732 passed، 0 failed، 0 skipped | PASS |
| إثبات smoke فعلي لمسار Android الكامل | `ANDROID-BUILD-HOST.md` يسجل تشغيل smoke محلي على Termux أكمل compile/build/run/package/version باستخدام Java 21 وGradle 9.9.2 وأنتج Debug APK بحجم 1,371,364 bytes وبصمة SHA-256: `d3d11e873069a312c9b20d5e4d6b7dd4866995f2272302b9300158aff1cf3f3d` | PASS — سجل تشغيل محلي |
| ثبات كود Run والاختبارات على main الحالي | مقارنة blob SHAs بين خط الأساس `52da9f22...` وmain الحالي أثبتت تطابق Android adapter/runtime/host، orchestrator، project lifecycle host، VM tests، Android/Web lifecycle integration tests، وsmoke script | PASS |

## 2. أدلة التنفيذ الحالية

- `engine/qx-core/src/android-build-adapter.js`: دالة `run` تنفذ QIR فعلياً في QX VM، وتحتفظ بنتيجة التشغيل كمرجع داخلي للمرحلة التالية.
- `engine/qx-core/src/android-build-runtime.js`: يربط Android Build Host وAndroid adapter وBuild Orchestrator ومضيف دورة حياة المشروع.
- `engine/qx-core/src/project-lifecycle-host.js`: يحصر قدرة VM ضمن مشروع وخطة بناء موثوقين.
- `engine/qx-core/src/build-orchestrator.js`: يفرض الترتيب والاعتماديات ويوقف المراحل اللاحقة عند فشل Run.
- `engine/qx-core/test/android-build-adapter.integration.test.js`: 5 اختبارات تكامل Android.
- `engine/qx-core/test/build-orchestrator.integration.test.js`: 3 اختبارات تكامل Web/VM.
- `QX/spec/GROUP-12-VM-LIFECYCLE-EXECUTION.md` و`QX/spec/GROUP-12-ANDROID-LIFECYCLE-EVIDENCE.md`: مواصفات التنفيذ وحدود الأدلة.

## 3. الترتيب المعتمد وحدود Run

الترتيب البرمجي canonical في `build-orchestrator.js` هو:

`COMPILE → BUILD → RUN → PACKAGE → VERSION → DEPLOY`

واعتماديات المراحل:
- BUILD يتطلب COMPILE.
- RUN يتطلب BUILD.
- PACKAGE يتطلب BUILD وRUN.
- VERSION يتطلب PACKAGE.
- DEPLOY يتطلب PACKAGE وVERSION وتفويضاً منفصلاً من المضيف.

**تعريف Run في التنفيذ الحالي:** تشغيل QIR داخل محرك QX VM على مضيف دورة الحياة. لا يعني أن Gradle يعمل في Run، ولا أن APK يُنتج في Run، ولا أن QIR VM مضمّن داخل تطبيق Android النهائي. تطبيق Android المولّد يعرض أصول Web المحلية عبر WebView ويستخدم جسراً Native محدوداً.

يوجد أيضاً سجل smoke منفصل لتثبيت وتشغيل Debug APK تجريبي على جهاز Android وفق إفادة المالك؛ وهو دليل إضافي محدود بذلك المشروع التجريبي، وليس إثباتاً لتشغيل كل تطبيق يولده ALI-QX.

## 4. حدود القبول

- Run: CLOSED — 100% ضمن تعريفه ومعايير قبوله أعلاه.
- لا يتضمن هذا الإغلاق Package أو Version أو Deploy.
- لا يثبت هذا الإغلاق توقيع Release أو AAB أو النشر الخارجي.
- لا تُعاد اختبارات ناجحة دون تغيير في المصدر أو سبب محدد.
- المرحلة التالية حسب الترتيب هي Package؛ ولا يبدأ تنفيذها إلا بعد تثبيت إغلاق Run على main.
