# توثيق ربط Termux وMCP مع تطبيق QX Studio

## 1. الغرض والنطاق
توثيق ما أُنجز فعلياً لربط تطبيق QX Studio على Android بخادم ALI-QX MCP المحلي عبر Termux، وحفظ نتائج الاختبارات وحدود التنفيذ والأعمال غير المكتملة. هذا التوثيق خاص بـ ALI-QX وQX Studio وTermux؛ ولا يعني بناء موقع فيديو أو نشر خدمة عامة.

## 2. بيئة التشغيل
- الجهاز: Samsung SM-G988B، بمعمارية ARM64.
- النظام: Android 13.
- Termux: إصدار F-Droid 0.118.3.
- Node.js وnpm مثبتان داخل Termux؛ رقم إصدار Node.js على الهاتف غير مثبت في سجل التحقق المتاح.
- تم تفعيل **allow-external-apps=true** في **~/.termux/termux.properties** للسماح لتطبيق QX Studio باستدعاء خدمة Termux.
- المسارات التي أدخلها المستخدم في إعدادات QX Studio:
  - ملف التشغيل: **/storage/emulated/0/Download/ALI-QX/integrations/mcp-server/src/mobile-stdio.js**
  - مجلد العمل: **/storage/emulated/0/Download/ALI-QX/integrations/mcp-server**

## 3. مكونات الربط في المستودع

### خادم MCP — integrations/mcp-server/
- **src/index.js**: خادم MCP وأدوات QX التي تستدعي واجهات QX Core الموجودة.
- **src/stdio-transport.js** و**src/stdio.js**: نقل STDIO وتشغيل الخادم.
- **src/termux-provider.js**: موفّر Termux الاختياري وسجل المشاريع المعتمدة.
- **src/mobile-stdio.js**: نقطة تشغيل مخصصة لاستدعاء الخادم من مضيف Android.
- **package.json**: تشغيل الخادم عبر npm start والاختبارات عبر npm test.
- لا يعتمد خادم MCP على حزم npm خارجية في تنفيذه الحالي.

### جسر Android داخل QX Studio
- **applications/qx-studio/lib/services/termux_mcp_bridge.dart**: عميل Flutter الذي ينشئ طلبات JSON-RPC ويتعامل مع نتائج STDIO.
- **applications/qx-studio/tool/android/MainActivity.kt**: تنفيذ Android الأصلي لقناة MethodChannel واستدعاء Termux.
- **applications/qx-studio/lib/screens/settings_page.dart**: واجهة إعداد مسار الخادم ومجلد العمل، وفحص Termux والصلاحية، والاتصال بخادم MCP وعرض الأدوات.
- **applications/qx-studio/lib/services/termux_mcp_settings_store.dart**: حفظ مسار ملف تشغيل MCP ومجلد العمل داخل التخزين الخاص بالتطبيق.
- **applications/qx-studio/lib/services/qx_project_manifest_store.dart**: حفظ ملف المشروع في مساحة QX Studio، مع استدعاء أدوات دورة حياة المشروع في QX Core عبر MCP بدلاً من حساب البصمة أو تنفيذ الاعتماد محلياً في Dart.
- **applications/qx-studio/lib/services/workspace_bridge_server.dart**: وسيط Workspace اختياري يفتح HTTP loopback على `127.0.0.1` بمنفذ عشوائي ورمز Bearer مؤقت، ويتيح القراءة فقط من `ProjectStore` و`WorkspaceStore`.
- **applications/qx-studio/lib/services/termux_mcp_bridge.dart** و**src/mobile-stdio.js**: تمرير إعداد الوسيط الاختياري ضمن غلاف STDIN وفصل الغلاف قبل معالجة JSON-RPC.
- **applications/qx-studio/lib/services/qx_network_client.dart**: طبقة نقل HTTPS مشتركة لطلبات GET وPOST JSON؛ أضيفت كقاعدة اتصال عامة ولم تُربط بعد بمحرك البحث أو مزود بحث خارجي.
- **.github/workflows/qx-studio-build-android.yml**: سير عمل بناء APK وفحص MCP وFlutter على فرع الجسر.

## 4. مسار الاتصال
1. يطلب تطبيق QX Studio فحص حالة Termux وصلاحية com.termux.permission.RUN_COMMAND.
2. يرسل Flutter طلب MCP بصيغة JSON-RPC عبر MethodChannel المسماة com.qxstudio/termux_mcp.
3. يتحقق Android من مسار mobile-stdio.js ومن مجلد العمل، ثم يستدعي com.termux.app.RunCommandService باستخدام الإجراء com.termux.RUN_COMMAND.
4. يشغّل Termux ملف Node المحدد باستخدام $PREFIX/bin/node، ويمرر طلب JSON-RPC عبر STDIN.
5. يعيد Termux النتيجة إلى Android من خلال PendingIntent، ثم تعود stdout وstderr ورمز الخروج ومعلومات الخطأ إلى Flutter.
6. يرسل التطبيق طلبات MCP ويعرض النتائج في شاشة الإعدادات.

### وسيط Workspace الاختياري
- يبدأه المستخدم من إعدادات QX Studio؛ ليس شرطاً لتشغيل Termux MCP.
- يستمع على `127.0.0.1` فقط بمنفذ محلي عشوائي ورمز Bearer جديد لكل جلسة.
- يقبل GET فقط مع الرمز الصحيح، ولا توجد مسارات كتابة أو تعديل.
- يتيح الأدوات `qx_workspace_project_list` و`qx_workspace_entries` و`qx_workspace_read` و`qx_workspace_analyze`.
- يقرأ ملفات المشاريع من مساحة التطبيق الخاصة عبر `WorkspaceStore`، ولا ينقلها إلى Termux.
- عند تعطيله تُزال أدوات Workspace ويستمر Termux MCP الأساسي مستقلاً.

### حدود النقل في Android
- لا يسمح الجسر بتشغيل shell عام؛ يستدعي ملف خادم MCP المحدد فقط.
- يجب أن يكون مسار الملف مطلقاً وينتهي بـ /integrations/mcp-server/src/mobile-stdio.js.
- يجب أن يكون مجلد العمل مطلقاً ولا يحتوي على مقطع ..
- الحد الأقصى لحجم طلب MCP هو 128 KiB.
- مهلة انتظار الاستجابة 120 ثانية.
- يسمح بطلب واحد قيد التنفيذ في الوقت نفسه.
- يعيد الجسر الخطأ عند غياب Termux أو الصلاحية أو عند فشل تشغيل الخدمة أو انتهاء المهلة.

## 5. سجل Termux المحلي
نقطة التشغيل mobile-stdio.js تنشئ سجل المشاريع داخل مساحة Termux الخاصة:
**$HOME/.local/share/ali-qx/approved-projects**

وتضبط صلاحيات المجلد إلى 0700، وترفض أن يكون مسار السجل رابطاً رمزياً أو ملفاً غير مجلد.

سجل Termux يحتفظ ببيانات وصفية محدودة لمشروع QX معتمد وبصمته؛ لا ينسخ ملفات المشروع نفسها. من ضوابطه الحالية:
- حد أقصى 200 مشروع.
- رفض استبدال سجل مشروع موجود.
- التحقق من اعتماد المشروع وبصمته.
- رفض الروابط الرمزية والملفات غير المتوقعة.
- صلاحيات ملفات السجل 0600.
- قفل تسجيل حصري لمنع تجاوز حد 200 مشروع عند التسجيل المتزامن.
- لا يحذف قفل تسجيل متروك تلقائياً؛ يجب فحصه قبل إزالته يدوياً.

موفّر Termux الحالي يعلن قدرتي project.list وproject.open فقط. لا يمنح صلاحية كتابة أو تشغيل اختبارات أو إصلاح.

## 6. بروتوكول MCP والأدوات
التنفيذ الحالي يستخدم MCP stateless بالإصدار 2026-07-28، ويعتمد على server/discover وtools/list وtools/call وبيانات _meta المطلوبة في كل طلب.

الأدوات الموجودة في الخادم:
1. qx_project_draft_create — إنشاء مسودة أو تعديل نسخة عبر QX Core.
2. qx_project_review_submit — مراجعة المسودة عبر QX Core.
3. qx_project_approve — اعتماد البصمة الدقيقة بعد تأكيد المستخدم داخل QX Studio.
4. qx_project_manifest_validate — التحقق من ملف المشروع عبر QX Core.
5. qx_environment_list
6. qx_project_list
7. qx_project_select
8. qx_project_diagnose
9. qx_repair_propose
10. qx_repair_preview
11. qx_repair_execute
12. qx_smart_test

تُنفّذ أدوات دورة حياة المشروع عبر جسر Termux الموجود. تحفظ Flutter نتيجة QX Core في ملف `.qx-project.json` داخل مساحة التطبيق الخاصة. إعدادات مسار الجسر تُحفظ محلياً في ملف `qx_termux_mcp_settings.json` داخل مجلد بيانات التطبيق. هذا لا ينقل مساحة العمل إلى Termux ولا يتيح لموفّر Termux قراءة ملفاتها؛ موفّر Workspace الفعلي ما زال غير منفذ.

وجود الأداة في قائمة الخادم لا يعني أن موفّر Termux يملك كل قدراتها. الأدوات التي تتطلب مشروعاً تحتاج تحديد providerId وprojectId صراحةً في الاستدعاء؛ لا يوجد اختيار مشروع محفوظ بين الطلبات.

## 7. ما اختُبر ونجح

### اختبارات MCP وFlutter والبناء
- شغّل المالك اختبارات MCP محلياً في Termux على commit 2be5f45bc8d6cd45a3f6144babd8d3d0a72f6a2a بعد إضافة حماية التسجيل المتزامن: **20/20 ناجحة**.
- GitHub Actions run رقم **15**، المعرّف **46780309484**، على commit **73531fa26ddf16b731e73d3ab0f5544d1f1172e6**: **نجاح**.
- شمل التشغيل الناجح: اختبارات MCP ‏20/20، اختبارات Flutter ‏59/59، Flutter analyze، بناء APK، ورفع artifact.
- اسم artifact: **QX-Studio-Android-APK**؛ معرّفه **15554902679**؛ حجمه **24,554,793 بايت**.
- SHA-256 المسجل للـ APK: **1b702b9353f5b92dbdca31a29fcdb74b83de5d451f88646b668ab744f8439c97**.
- أكد المالك تثبيت التطبيق وتشغيله بنجاح أكثر من عشر مرات؛ لا يلزم طلب إثبات تثبيت جديد ما لم يظهر خلل فعلي.

### تحقق وسيط Workspace الاختياري
- GitHub Actions run **46873631103** على commit **2082721fcd77feb2087ded27ec953bf682ed659e**: نجاح اختبارات MCP وFlutter Analyze وFlutter Test بعد دمج الوسيط الاختياري مع Termux MCP.
- GitHub Actions run **46873767006** على commit **32b077721fab66d772f6382e3dff4364a89ba99c**: نجاح اختبارات MCP وFlutter Analyze وFlutter Test بعد إصلاح فاصل غلاف STDIN.
- شملت اختبارات `workspace-tools.test.js` حالات التعطيل، وطلبات GET المصادق عليها، ورفض العناوين غير المطابقة. هذه اختبارات آلية وليست اختبار تشغيل على هاتف فعلي.

### تجربة الاتصال من التطبيق
- نجح الاتصال من QX Studio إلى Termux MCP وعرض tools/list.
- نجح qx_environment_list وأظهر الموفّر termux-local بقدرتي project.list وproject.open.
- استدعاء qx_project_list نجح، لكنه أعاد قائمة فارغة [] لعدم وجود مشروع مسجل في سجل Termux وقت الاختبار.

## 8. أخطاء ظهرت ولم يثبت حلها
ظهرت رسائل JSON-RPC parse error بالرمز -32700 قبل وصول استجابات صحيحة لاحقاً في التجربة نفسها. نجاح الاستجابات اللاحقة لا يثبت أن سبب رسائل التحليل قد عولج نهائياً. يجب إعادة فحص هذه الحالة وعدم تسجيلها كخلل محلول قبل وجود اختبار يثبت ذلك.

## 9. ما لم يكتمل
- لا يوجد مشروع QX معتمد ومسجل حالياً في سجل Termux؛ نتيجة قائمة المشاريع كانت فارغة.
- مشروع الفيديو Ali أصبح منفصلاً في مستودع **ALI-VIDEO**؛ لا توجد مواصفات مشروع الفيديو ضمن ALI-QX، ولم يتم تسجيله في سجل Termux.
- وسيط Workspace الاختياري وأدوات القراءة الأربع منفذة في فرع العمل، واجتازت اختبارات MCP وFlutter الآلية في التشغيلين **46873631103** و**46873767006**. لم يثبت بعد اختبار تشغيل الوسيط نفسه على جهاز Android فعلي؛ لذلك لا نسجل بدء الوسيط أو قراءته من الهاتف كنجاح ميداني حتى إجراء الاختبار.
- أضيفت صلاحية Android `INTERNET` إلى Manifest الذي يولده `prepare_android_colab.sh` للسماح باتصالات الشبكة المحلية/HTTPS؛ لم يُتحقق بعد على الهاتف من أن هذا يحل رسالة تعذر تشغيل وسيط Workspace.
- طبقة `QxNetworkClient` المشتركة موجودة في فرع العمل واجتازت اختبارات CI، لكنها ليست محرك بحث ولم تُربط بعد بـMwmbl أو بأي مزود بحث.
- لم يكتمل مضيف الموافقة الموثوق الذي يعرض تفاصيل الإصلاح ويوقع تحدي Ed25519؛ لذلك لا يجوز اعتبار إصلاح الملفات من التطبيق متاحاً.
- لا يوجد اتصال فعلي مثبت بين ChatGPT وخادم MCP المحلي.
- لم يُعتمد نفق مدفوع أو endpoint عام؛ هذا يتوافق مع شرط المالك أن يكون الحل مجانياً ومفتوح المصدر قدر الإمكان.
- رقم إصدار Node.js المثبت على الهاتف يحتاج قراءة مباشرة إذا أصبح مهماً للتحقق من توافق بيئة التشغيل.

## 10. حالة Git والدمج
- تطبيق QX Studio الأساسي موجود في `main` بعد دمج PR #121.
- جسر Termux ↔ MCP مدمج في `main` عبر PR #122.
- Commit الدمج: `2795063530ff4b80b32bb6ebc08e09c01ba65e2d`.
- شمل PR #122 عشرين commit وتسعة ملفات، تضمنت جسر Flutter، ومكوّن Android الأصلي، وتحديث شاشة الإعدادات، ونقطة تشغيل Termux، وتحديث workflow، وهذه الوثيقة.
- فرع العمل الحالي `feat/qx-workspace-provider` يحتوي على تغييرات إضافية غير مدمجة في `main`، منها دورة مشروع QX Core، وسيط Workspace الاختياري، أدوات Workspace الأربع، فصل سير اختبارات Flutter عن بناء APK اليدوي، وصلاحية الإنترنت وطبقة النقل HTTPS.
- عند بدء هذه المراجعة كان الفرق `main...feat/qx-workspace-provider` هو **38 التزاماً للأمام و5 للخلف**، ولا يوجد طلب دمج مفتوح. التزامات `main` الخمسة تتعلق بحذف مقترحات تاريخية مكررة وتحديث سطر واحد في README؛ يجب تسويتها مع الحفاظ على تغييرات الفرع قبل اعتماد الدمج.
- أُنشئ طلب الدمج **PR #123** بعد تحديث التوثيق وتصحيح تشغيل اختبارات Flutter على `main`، واجتازت جميع فحوصات PR المطلوبة. اكتمل الدمج بتاريخ **2026-12-02** في commit **243f8797d94cb20c08094e75bbdbf5b77cbf974a** باستخدام merge commit للحفاظ على تاريخ commits كاملاً. تحققنا بعد الدمج من وجود ملفات وسيط Workspace وأدواته وطبقة HTTPS والتوثيق في `main`، وأصبح الفرع `feat/qx-workspace-provider` بلا commits فريدة متبقية؛ بقي محفوظاً ولم يُحذف.
- لا يُعد وجود التنفيذ في فرع العمل دليلاً على دمجه في `main` أو اختباره على الجهاز.
- بقي مستودع QX-Project الأصلي مستقلاً دون حذف أو تعديل ضمن عملية الدمج.

## 11. قواعد المتابعة
- اكتمل دمج `feat/qx-workspace-provider` في `main` عبر PR #123؛ بقي الفرع محفوظاً ولم يُحذف. لا تحذف الفرع أو تغيّر تاريخه دون طلب صريح.
- عدم حذف ملف أو استبداله قبل تحديد السبب ومراجعة أثره.
- عدم توسيع صلاحيات Termux إلى shell عام أو فتح منفذ عام.
- عدم اعتبار مشروع Ali معتمداً أو تسجيله قبل إنشاء مشروع QX فعلي واجتياز مسار الاعتماد.
- إبقاء ربط ChatGPT مؤجلاً ما دام يتطلب خدمة مدفوعة أو مغلقة أو نفقاً عاماً.
- عند استكمال العمل، تُعالج أخطاء JSON-RPC المرصودة باختبار واضح قبل إعلان حلها.
