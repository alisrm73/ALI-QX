# إغلاق مرحلة Version — 2026-12-13

**الحالة: Version CLOSED — 100% ضمن معايير القبول المحددة، ومُدمجة على main بعد نجاح PR CI وفحوص ما بعد الدمج.**

- المستودع: `alisrm73/ALI-QX`
- خط الأساس: `d328f4960eccf8ef5d8f2607265379512bad4b59`\n- PR #219: https://github.com/alisrm73/ALI-QX/pull/219\n- PR head SHA: `47ea1e5411107b2046b070a80674202395848691`\n- Merge SHA / main: `1eb94ee53d63524c2849e7f6bd94f68679d224cc`
- المرحلة: `compile → build → run → package → version → deploy`
- Version لا تنشر ولا توزّع؛ تنتج سجل هوية/بصمة ثابتاً مربوطاً بالمشروع والحزمة.

## فجوة التنفيذ التي عولجت

قبل التعديل كان Android Version يتحقق من projectDigest ووجود APK SHA فقط، ثم يصدر versionId؛ لم يكن يتحقق بنفسه من حجم APK، ولا من flags التوقيع والمحاذاة، ولا من اتساق packageDigest مع هوية APK.

## التنفيذ الجديد

`engine/qx-core/src/android-build-adapter.js`:
- يتحقق من projectDigest المطابق.
- يطلب APK SHA-256 بصيغة 64 حرف hex وحجم موجب صحيح.
- يشترط `apkSignatureVerified === true` و`apkZipalignVerified === true`.
- يعيد حساب packageDigest من projectDigest وapkSha256 ويرفض عدم التطابق.
- يصدر `QX_ANDROID_VERSION_V1` manifest يثبت projectId/revision/digest، packageDigest، APK SHA-256/size، نتائج signature/zipalign، Java/Gradle/Gradle source/AGP metadata.
- يحسب versionDigest على JSON manifest الثابت، ويعرّف versionId بصيغة `qxv1-android-<versionDigest>`.
- يضمّن version result بيانات manifest كاملة، فلا تنفصل هوية Version عن الحزمة الموثقة.

## الاختبارات المضافة

`engine/qx-core/test/android-build-adapter.integration.test.js` يثبت:
- manifest discriminator الصحيح.
- ارتباط APK SHA والحجم بنتيجة Package.
- تسجيل إثبات التوقيع والمحاذاة.
- ارتباط packageDigest وversionDigest وversionId بالسجل.
- لا تزال اختبارات RUN failure وAPK build failure تمنع إصدار Version.

## حدود Version

- Version هنا سجل immutable-style داخل نتيجة دورة الحياة مع digest؛ ليس Registry إصدار خارجي أو قاعدة بيانات إصدارات دائمة.
- لا يثبت إعادة إنتاج APK من المصدر، ولا Release signing، ولا AAB، ولا تثبيت/تشغيل على جهاز، ولا نشر/تحديث خارجي.
- Deploy يبقى مرحلة منفصلة ويتطلب adapter وتفويض مضيف صريح.
- لا تُنشأ مفاتيح توقيع أو أسرار ولا خدمات مدفوعة.

## الأدلة

- PR #219: https://github.com/alisrm73/ALI-QX/pull/219 — التنفيذ.
- PR #220: https://github.com/alisrm73/ALI-QX/pull/220 — توثيق الإغلاق والحالة.
- Documentation merge SHA / main: `e952b3d3e22f0a233af9a5bdadb2f1e78b690a56`.
## سجل التحقق النهائي

- PR #219 checks: جميعها completed/success على head `47ea1e5411107b2046b070a80674202395848691`.
- Merge SHA / main وقت التحقق: `1eb94ee53d63524c2849e7f6bd94f68679d224cc`.
- Post-merge Core Validation `49108834328`: success.
- Post-merge Android Backend Compile `49108834298`: success.
- Post-merge Android Build Host APK `49108834276`: success.
- Post-merge Flutter checks `49108834237`: success.
- Post-merge Release Engineering `49108834290`: success؛ `release-helper-tests` و`android-gradle-lock-smoke` كلاهما success.
- توثيق الإغلاق وتحديث PROJECT-STATUS دُمجا عبر PR #220 على main عند `e952b3d3e22f0a233af9a5bdadb2f1e78b690a56`؛ فحوص ما بعد الدمج للتوثيق ناجحة: Flutter `49109862990` وRelease Engineering `49109862931`، بما فيها helper tests وGradle lock smoke.

