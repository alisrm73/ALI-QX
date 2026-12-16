# سجل تقاعد تطبيق QX Studio Flutter القديم

**التاريخ:** 2026-12-16  
**المستودع:** `alisrm73/ALI-QX`  
**الفرع:** `main`  
**القرار:** تقاعد وإزالة تطبيق Flutter القديم بالكامل من مستودع ALI-QX، بناءً على توجيه المالك.

## ما أُزيل

- كامل المسار `applications/qx-studio/`: التطبيق، ملفات Dart، الأصول، pubspec والـlockfile، الاختبارات، أدوات Android/Gradle والتوقيع، وملفات التصميم المحلية.
- سير العمل المخصص للتطبيق: `qx-studio-android-compile.yml` و`qx-studio-build-android.yml` و`qx-studio-flutter-tests.yml` و`qx-studio-signed-release.yml`.
- سير عمل Release Engineering القديم الذي كان يعمل حصراً على أدوات المجلد المحذوف: `qx-release-engineering-tests.yml`.
- مدخل المحرك المحمول الخاص بالتطبيق `engine/qx-core/src/mobile-entry.js` ومولّد أصوله `engine/qx-core/scripts/prepare-mobile-runtime.mjs`.

## ما تم إصلاحه

- استُبدل قسم QX Studio القديم في الخطة الرئيسية بقرار التقاعد الصريح، وأصبح مرجع واجهة المنتج هو `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`.
- حُدّثت خريطة المستودع، وفهرس الوثائق، وREADME، والحالة الرسمية، ومرجعية الويب، وقرار استقلال المنصات.
- وُسمت مواصفات Android/Flutter القديمة وسجلات W6/Phase 8/Phase 9 ذات الصلة بأنها تاريخية/متقاعدة، كي لا تُستخدم كتعليمات تنفيذ نشطة.
- حُوّل اختبار توافق QX Core ليختبر مسار Node الأساسي مباشرةً دون الاعتماد على mobile entrypoint المحذوف.

## ما بقي محفوظاً

- `engine/qx-core/` بما فيه Lexer وParser وSemantic وQIR وVM وWeb Backend.
- Android Backend وAndroid Build Host وملفات البناء والتسليم الخاصة بمشاريع ALI-QX المولّدة.
- `integrations/mcp-server/` واختباراته وموفر Termux المستقل وعقود MCP.
- وثائق الويب الجديدة، والخطة الرئيسية، وعقود QIR واللغة، وسجلات الاختبارات ونتائج CI التاريخية.
- مستودع `alisrm73/QX-Project` لم يُعدّل، وفروع Git وتاريخ commits وArtifacts التاريخية لم تُحذف.

## التحقق وحدوده

- فُحصت شجرة Git recursive على HEAD السابق قبل التغيير، وكانت كاملة (`truncated=false`).
- جرى إعداد commit واحد على `main` يتضمن حذف المسارات المحددة وتحديث الوثائق.
- تحقق ما بعد الكتابة على `main`: HEAD بعد مواءمة الوثائق هو `72c9a857006a326ebad0f15805ab6aa0d13ab394`؛ شجرة Git كاملة (`truncated=false`)، ولا يوجد أي مسار تحت `applications/qx-studio/`، ولا سير عمل Flutter/QX Studio القديم، ولا مدخل Runtime المحمول أو مولّد أصوله. وثائق الويب والخطة الرئيسية والمحرك وMCP وAndroid Backend باقية.
- لم يُشغّل GitHub Actions ولم يُبنَ APK ولم يُوقّع أو يُثبّت أي تطبيق ولم يُجرَ اختبار ميداني ضمن هذا التغيير.
- تعديل اختبار conformance لم يُختبر بعد في هذا التغيير؛ يلزم تشغيل `npm test --prefix engine/qx-core` على SHA النهائي إذا كانت بيئة الاختبار متاحة دون تكلفة إضافية. لا تُنسب نتيجة نجاح قبل تشغيله.

## الحالة التالية

مرجع الواجهة الحالية هو وثيقة ALI-QX Web. استكمال الويب يتم وفق مراحلها ومعايير قبولها، بينما يظل Android Backend مسؤولاً عن توليد مشاريع Android. لا يوجد تطبيق Flutter بديل تم بناؤه أو ادعاء بأنه جاهز؛ أي تطبيق جديد يحتاج مواصفة وقراراً مستقلاً من المالك.