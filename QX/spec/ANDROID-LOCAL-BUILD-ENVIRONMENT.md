> **متقاعد بقرار المالك بتاريخ 2026-12-16 — مرجع تاريخي فقط.** أُزيل تطبيق QX Studio Flutter الذي كانت هذه الوثيقة تصفه، وأُزيلت سير عمله ومدخل Runtime المحمول. لا تنفّذ أوامر Flutter أو خطوات البناء الواردة أدناه، ولا تعتبر هذا المستند مواصفة نشطة. حُفظ النص لأغراض تتبع القرارات والأدلة التاريخية. المرجع الحالي للواجهة هو `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`؛ محرك QX وAndroid Backend وMCP مستقلة ومحفوظة.

---

# بيئة بناء QX Studio المحلية على Android عبر Termux

**الحالة:** موثّقة من تشغيل فعلي لبناء نسخة Debug محلية؛ ليست بعدُ بيئة CI عامة أو وصفة تثبيت آلية لكل جهاز.  
**المستودع:** `alisrm73/ALI-QX`  
**الهدف:** `applications/qx-studio`  
**المنصة التي جرى التحقق عليها:** Android 13، جهاز ARM64، ABI الناتج `arm64-v8a`.  
**نوع الحزمة:** Debug APK موقّع بمفتاح Debug، وليس إصدار Release.

## 1. القرار المعماري

- تُستخدم أدوات Termux الموجودة على جهاز التطوير لبناء QX Studio محلياً.
- يُستخدم GitHub لحفظ المصدر والتوثيق ومراجعة التغييرات؛ لا تُرفع SDKs أو ملفات تثبيت الأدوات أو مفاتيح التوقيع إلى المستودع.
- تبقى بيئة البناء قابلة لإعادة التجهيز على جهاز آخر من خلال توثيق الإصدارات والمسارات، ولا يُفترض أن ملفات Termux نفسها قابلة للنقل إلى GitHub.
- نجاح بناء تطبيق QX Studio لا يثبت وحده اكتمال Android Backend الذي يولّد مشاريع المستخدمين داخل ALI-QX. يجب الحفاظ على هذا الفصل كما هو موضح في الخطة المعمارية الرئيسية.

## 2. الأدوات والإصدارات المسجلة

الإصدارات التالية هي لقطة الجرد المتاحة وقت البناء. وسم «استُخدم/ظهر في سجل البناء» يعني أن الأداة أو مكوّنها شارك في مسار البناء أو ظهر في سجله؛ ولا يعني أن كل أداة في القائمة خضعت لاختبار مستقل.

| الأداة أو المكوّن | الإصدار / المسار | الدور والحالة |
|---|---|---|
| Termux | بيئة Android المحلية | بيئة التنفيذ التي أُطلقت منها أوامر البناء. |
| Flutter | 3.50.2، ضمن `$PREFIX/opt/flutter` | أُطلق به `flutter build apk --debug --no-pub`. |
| Dart | 3.14.2 | مرافق Flutter للتحليل والتنسيق وتجميع Dart. |
| Java JDK | 21.0.13 | بيئة Java المستخدمة مع Gradle. |
| Gradle Wrapper | 9.5.0، من `applications/qx-studio/android/gradle/wrapper/gradle-wrapper.properties` | نسخة Gradle التي يحددها مشروع Android؛ لا تخلط بينها وبين Gradle النظام 9.9.2. |
| Android Gradle Plugin | 9.3.1 | مكوّن Gradle الخاص ببناء Android كما هو محدد في إعدادات المشروع المحلية. |
| Kotlin Gradle Plugin | 2.4.20 | دعم بناء مصادر Kotlin. |
| Android SDK | `$PREFIX/opt/android-sdk` | أدوات ومنصات Android. |
| Android Platforms | android-35 rev 2، android-36 rev 2، android-37.1 rev 1 | منصات كانت موجودة في الجرد؛ سجل البناء أظهر compile/target SDK 36 للحزمة الناتجة. |
| Android Build Tools | 36.0.0 | أدوات بناء موارد وحزم Android. |
| Android NDK | 30.0.16248370، حزمة Termux ARM64 تحت `$PREFIX/opt/android-ndk` | استُخدم لبناء المكتبات الأصلية لـ `arm64-v8a`. |
| CMake | 4.5.1 | إعداد وبناء الأجزاء الأصلية؛ ظهر في سجل تكوين CMake. |
| Ninja | 1.13.2 | أداة بناء مساعدة موجودة في البيئة؛ لا يوجد دليل منفصل هنا يثبت استدعاءها في كل مهمة. |
| Clang | 21.1.8 (وظهر Clang 21.0.0 في سجل تعريف المترجم) | مترجم C/C++ ضمن NDK/بيئة Termux. |
| Android SDK Command-line Tools | latest revision 22.0 | إدارة حزم SDK. |
| AAPT / AAPT2 | أدوات Termux | فحص/معالجة موارد Android؛ أُشير إلى AAPT2 صراحة عبر `android.aapt2FromMavenOverride`. |
| apksigner | أداة Termux | التحقق من توقيع APK. |
| zipalign | أداة Termux | التحقق من محاذاة APK؛ اجتاز التحقق. |
| keytool | أداة Java | متاحة لفحص/إدارة شهادات Java؛ لم يُسجّل استخدامها لإنشاء مفتاح Release. |
| Git | Termux | إدارة مصدر المشروع. |

المسارات المحلية المذكورة أعلاه تخص جهاز البناء ولا تُنسخ حرفياً إلى أجهزة أخرى. استخدم `$PREFIX` و`$HOME` لتحديد المسارات الفعلية في Termux.

## 3. التوافق ومعالجة عوائق البناء

### NDK

كان مشروع Android يطلب NDK 28.2.13676358 بينما مكتبات Flutter الإضافية كانت ترث القيمة الافتراضية نفسها من Flutter، في حين أن نسخة NDK SDK المتاحة ذات هذا الإصدار لم تكن مناسبة لمضيف Android ARM64. جرى اعتماد NDK Termux رقم 30.0.16248370 لهذا البناء، مع ربط مسار SDK للإصدار بمجلد NDK Termux.

لإزالة التعارض داخل إعداد Flutter المحلي، عُدّلت القيمة الافتراضية في:

`$PREFIX/opt/flutter/packages/flutter_tools/gradle/src/main/kotlin/FlutterExtension.kt`

من `28.2.13676358` إلى `30.0.16248370`. حُفظت النسخة السابقة باسم `FlutterExtension.kt.backup-ndk28` بجانب الملف. هذا تعديل محلي على Flutter SDK وليس تغييراً في مصدر ALI-QX؛ يجب إعادة تقييمه عند تحديث Flutter أو إعداد جهاز بناء جديد.

### CMake وحزمة flutter_qjs_next

كان ملف CMake في نسخة الحزمة المخزنة في Pub cache يطلب `cmake_minimum_required(VERSION 3.4.1)`، وهو إصدار سياسة قديم رفضه CMake 4.5.1. عُدّل محلياً إلى `3.5` في:

`$HOME/.pub-cache/hosted/pub.dev/flutter_qjs_next-1.5.2/android/src/main/cxx/CMakeLists.txt`

وحُفظ الأصل باسم `CMakeLists.txt.backup-cmake34`. هذا تعديل على Pub cache وليس إصلاحاً دائماً في مصدر الحزمة؛ قد يختفي عند إعادة تنزيل الحزمة أو تغيير إصدارها. يجب نقل الحل لاحقاً إلى إصلاح upstream أو آلية patch موثقة ومثبتة بالإصدار قبل إعلان إعداد البناء قابلاً لإعادة الإنتاج.

### توليد أصول QX Core للجوال

قبل بناء Flutter يجب تشغيل المولّد المعتمد:

`node engine/qx-core/scripts/prepare-mobile-runtime.mjs`

أنتج التشغيل الموثق 18 وحدة من QX Core في:

- `applications/qx-studio/assets/qx_core_mobile_modules.json`
- `applications/qx-studio/assets/qx_runtime_conformance.json`

هذه ملفات مولّدة من مصدر المحرك؛ لا تستبدلها بملفات يدوية. يجب تشغيل المولّد قبل بناء التطبيق عند غياب الأصول أو بعد تغيّر المصدر الذي يولّدها.

## 4. دليل البناء الذي تحقق فعلياً

الأمر الذي شُغّل محلياً:

```sh
cd "$HOME/ALI-QX/applications/qx-studio"
env -u LD_PRELOAD flutter build apk --debug --no-pub
```

نتيجة Gradle في السجل: `BUILD SUCCESSFUL`، مع اكتمال مهمة `assembleDebug` وبناء المكتبات الأصلية لـ `arm64-v8a`.

**تنبيه مهم حول نتيجة Flutter CLI:** بعد نجاح Gradle، أعاد أمر Flutter رسالة بأنه لم يعثر على APK في مسار الإخراج الذي توقعه. عُثر على الحزمة فعلياً تحت مجلد مخرجات Android، ولذلك لا نسجل هذه المحاولة على أنها خروج ناجح من أمر Flutter بالكامل. مسار الإخراج الفعلي الذي جرى فحصه:

`applications/qx-studio/android/app/build/outputs/flutter-apk/app-debug.apk`

ووجدت نسخة أخرى في:

`applications/qx-studio/android/app/build/outputs/apk/debug/app-debug.apk`

وكانت بصمة SHA-256 للنسختين متطابقة:

`fba95a7c441fe280a26fbf4158a480af5d08931b62ce529d095a8f0e745df7c0`

### فحوص الحزمة

| الفحص | النتيجة المسجلة |
|---|---|
| Gradle `assembleDebug` | BUILD SUCCESSFUL |
| `apksigner verify --verbose --print-certs` | التوقيع صالح؛ signer واحد، شهادة Android Debug، وتوقيع v2 موجود. |
| `zipalign -c -v 4` | Verification successful |
| `unzip -t` | لا أخطاء في بيانات ZIP المضغوطة. |
| `aapt dump badging` | الحزمة `com.qxstudio.qx_studio`، الإصدار `0.1.0`، versionCode 1، min SDK 24، target SDK 36. |
| تضمين أصول QX Core | تأكد وجود ملفي JSON المولّدين داخل `assets/flutter_assets/assets/`. |
| المكتبات الأصلية | تأكد وجود مكتبات ARM64، ومنها `libflutter.so` و`libflutter_qjs_next.so`. |

تم تثبيت هذه النسخة وتشغيلها يدوياً على الهاتف. هذا يثبت إمكانية تثبيت وتشغيل الحزمة، لكنه لا يثبت خلو التطبيق من أخطاء الواجهة أو التنقل.

## 5. القيود والأعمال المتبقية

1. إصلاح سبب اختلاف مسار إخراج Gradle عن المسار الذي يتوقعه Flutter، بحيث ينتهي أمر `flutter build apk` بنتيجة نجاح واضحة ويجد Flutter الحزمة دون تدخل يدوي.
2. تحويل تعديلي Flutter SDK وPub cache إلى حل قابل لإعادة الإنتاج ومثبت بإصدارات، أو توثيق patch آلي محدود وآمن. لا تعتبر التعديلات الحالية إصلاحات upstream.
3. إعادة تحليل واختبار تعديلات الواجهة المتجاوبة في `applications/qx-studio/lib/main.dart` قبل إنشاء APK جديد.
4. إعادة اختبار مشكلة التنقل/زر الرجوع التي ظهرت في النسخة المثبتة؛ لم يُثبت بعد أن سببها هو تجاوزات التخطيط.
5. إنشاء اختبار بناء محلي موحد يوثق الإصدارات الفعلية ومسارات الأدوات ونتيجة كل مرحلة دون تنزيل أدوات غير لازمة.
6. فصل إعداد Debug عن أي إعداد Release. لا تُحفظ مفاتيح توقيع أو أسرار في Git، ولا يُنشأ أو ينشر Release ضمن هذه الوثيقة.

## 6. قواعد الحفاظ على البيئة

- لا تُحذف أدوات SDK أو NDK أو الحزم المثبتة لمجرد وجود أكثر من إصدار؛ يجب إثبات عدم الحاجة إليها أولاً.
- لا تستخدم NDK x86_64 على مضيف Android ARM64.
- لا تُحدّث Flutter أو Gradle أو AGP أو Kotlin أو SDK عشوائياً؛ أي تحديث يتطلب فحص مصفوفة التوافق واختبار بناء.
- لا ترفع APK أو Pub cache أو Flutter SDK أو Android SDK/NDK إلى Git.
- لا تضع مفاتيح التوقيع أو كلمات المرور أو بيانات الاعتماد في المستودع.
- لا تعتمد على Termux أو Node.js في جهاز المستخدم النهائي لتشغيل APK المثبت.
- سجّل كل اختبار مع commit المصدر وإصدارات الأدوات وبصمة الناتج متى توفرت.

## 7. علاقة هذا التوثيق بخطة ALI-QX

هذه الوثيقة توثق **بيئة بناء تطبيق QX Studio المحمول داخل مستودع ALI-QX** فقط. وهي دليل عملي مساعد لمسار Android، وليست إغلاقاً لمتطلبات Android Backend ولا تصريحاً بأن ALI-QX أصبح يولّد كل تطبيقات Android المطلوبة. تبقى الخطة المعمارية التكاملية الرئيسية هي المرجع الحاكم للنطاق والترتيب وبوابات القبول.
