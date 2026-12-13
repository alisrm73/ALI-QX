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

- PR: يُضاف الرابط ورقم التشغيل ونتيجة CI وMerge SHA بعد تحققها.
- لا تُعلن Version CLOSED قبل نجاح كل الفحوص المطلوبة ودمج التوثيق على main وفحوص ما بعد الدمج.
