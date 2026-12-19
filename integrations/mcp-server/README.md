# جسر MCP لبيئات QX الاختيارية | QX Optional-Environment MCP Bridge

## الحالة

**آخر دمج موثق:** PR #139 دُمج في `main` بتاريخ 2026-12-06 بالـCommit `743c35fa37ccb097fdded2ea35823c2b32257663`. نجح GitHub Actions run #141 على PR، وبعد الدمج نجح QX phase 6 core validation (run `47655091221`) وQX Studio Flutter checks (run `47655091264`). هذه الفحوص لا تتضمن بناء APK أو تثبيته أو اختبار Android ميدانياً. طبقة `QxNetworkClient` مستخدمة للبحث Mwmbl وقارئ الصفحات عبر HTTPS. تبقى تجربة Workspace والإصلاح المحمي على هاتف Android غير مثبتة ميدانياً.

تنفيذ خادم MCP عبر STDIO، مع إبقاء Termux موفّر التشغيل الأساسي. أضيف وسيط Workspace محلي اختياري داخل QX Studio؛ يوفر أدوات قراءة وتحليل، ومسار إصلاح محدداً ومحكوماً بعد دمج PR #139. الوسيط مستقل عن Termux ويمكن تشغيله أو إيقافه من إعدادات QX Studio؛ عند إيقافه لا تظهر أدوات Workspace ولا يتأثر موفّر Termux الأساسي. أدوات القراءة مدمجة عبر PR #123 وCommit `243f8797d94cb20c08094e75bbdbf5b77cbf974a`، ومسار الإصلاح المحمي مدمج عبر PR #139 وCommit `743c35fa37ccb097fdded2ea35823c2b32257663`. نجحت فحوص MCP وFlutter المرتبطة بالدمج في التشغيلين `46873631103` و`46873767006`، كما نجحت فحوص ما بعد PR #139 في التشغيلين `47655091221` و`47655091264`. لا يفتح هذا المسار وصولاً عاماً إلى نظام الملفات أو الصدفة.

**سجل التحقق المحدّث:**
- شغّل المالك npm test محلياً في Termux على commit 2be5f45bc8d6cd45a3f6144babd8d3d0a72f6a2a بعد إضافة حماية التسجيل المتزامن: **20/20 ناجحة و0 إخفاقات**.
- نجح GitHub Actions run #15 (ID 46780309484) على commit 73531fa26ddf16b731e73d3ab0f5544d1f1172e6: اختبارات MCP ‏20/20، واختبارات Flutter ‏59/59، وFlutter analyze، وبناء APK ورفع artifact.
- أكد المالك تثبيت APK وتشغيله بنجاح أكثر من عشر مرات، كما نجح الاتصال من QX Studio وعرض أدوات MCP.
- نجح qx_environment_list وأظهر موفّر termux-local. استدعاء qx_project_list نجح لكنه أعاد قائمة فارغة لعدم وجود مشاريع مسجلة.
- ظهرت رسائل JSON-RPC parse error بالرمز -32700 قبل استجابات صحيحة لاحقاً؛ لا يُعد سببها محلولاً حتى يثبت ذلك باختبار مستقل.
- هذه النتائج لا تثبت اتصال ChatGPT، ولا تعني وجود مشروع معتمد في سجل Termux.

## المتطلبات

- Node.js 22 أو أحدث.
- تشغيل الحزمة من مسار المستودع كما هو، حتى يتمكن الاستيراد النسبي من الوصول إلى `engine/qx-core`.

## تشغيل STDIO

```bash
cd integrations/mcp-server
npm start
```

يبدأ وضع التشغيل المستقل دون موفّرات بيئة ما لم يحدد المستخدم متغير البيئة `ALI_QX_MCP_REGISTRY_DIR` بمسار مطلق لسجل Termux المحلي. عند تحديده يسجل موفّر Termux قدرات `project.list` و`project.open` و`android.toolchain.inspect` و`android.build.debug.start` و`android.build.debug.status`؛ لا تعني إتاحة الأداة وجود مشروع معتمد أو جاهزية Toolchain، إذ تتحقق كل مهمة من ذلك قبل التنفيذ. يدعم بروتوكول MCP `2026-07-28` عبر `server/discover` وبيانات `_meta` المطلوبة لكل طلب، دون مصافحة `initialize`. لذلك يعرض أدوات MCP. من دون مسار سجل صريح لا يوجد موفّر مسجل. موفّر Termux لا يمنح صلاحية shell أو كتابة أو تشغيل اختبارات، ولا يفعّل الإصلاح؛ يظل ذلك معطلاً حتى يضيف مضيف موثوق القدرات اللازمة صراحةً.

## بناء Android Debug APK عبر Termux من QX

أُضيف مسار بناء غير متزامن إلى موفّر Termux المحلي، مع إبقاء Android Build Host الحالي هو المنفّذ الفعلي للبناء:

- `qx_android_build_debug_start`: يبدأ مهمة بناء لنسخة مشروع Android معتمدة وببصمتها الدقيقة؛ يعيد `jobId` فور تشغيل العامل الخلفي.
- `qx_android_build_debug_status`: يسترجع حالة المهمة لمشروعها فقط.
- `qx_android_build_debug_latest`: يسترجع آخر مهمة للمشروع حتى يمكن استئناف متابعة الحالة بعد إغلاق شاشة QX Studio.
- `qx_android_toolchain_probe`: يفحص البيئة قبل البناء دون تغييرها.

ينشئ الموفّر سجلات المهام في `$HOME/.local/share/ali-qx/android-build-jobs` بصلاحيات خاصة، ويشغّل `android-build-worker.js` كعملية Termux منفصلة باستخدام `spawn` و`shell: false`. لا يعتمد البناء على إبقاء طلب MCP الواحد مفتوحاً؛ يستمر العامل بعد إعادة استجابة البدء، وتستعلم QX عن الحالة في طلبات قصيرة منفصلة. يوجد حد أقصى لثلاث مهام نشطة، ولا يسمح ببدء مهمتين متزامنتين للمشروع نفسه.

يتحقق العامل من موافقة المشروع وبصمته وهدف Android، ثم يعيد فحص Toolchain، ويضبط مسارات SDK وJDK وGradle وAAPT2 وapksigner وzipalign من التقرير الفعلي، وينشئ خطة بناء Android محددة، ثم يستدعي `createAndroidBuildRuntime`. لا يقبل الموفّر أوامر Gradle حرة أو مسارات ملفات من المستخدم. لا ينفذ Release أو نشر أو تثبيت تلقائي.

لا تُعلن المهمة نجاحاً إلا بعد اكتمال مراحل QX Android Build Host، واستلام APK غير فارغ وبصمة SHA-256، والتحقق من توقيعه بواسطة `apksigner` ومحاذاته بواسطة `zipalign`. تحفظ الحزمة في مساحة البناء الخاصة بـTermux تحت `$HOME/.local/share/ali-qx/android-builds`، وتعيد QX مسارها وحجمها وبصمتها ونتيجة التحقق. **نقل ملف APK إلى مساحة QX Studio الخاصة أو مشاركته/تثبيته من داخل التطبيق ليس ضمن هذه المرحلة بعد**؛ لا تعرض الواجهة زر تثبيت أو تدّعي أن الملف نُقل إلى التطبيق.

عامل البناء الخلفي وأدوات MCP الأساسية لحالة البناء موجودة في موفّر Termux، لكن واجهة ALI-QX Android الحالية لا تعرض بدء البناء ولا تستدعي `qx_android_build_debug_start`. ملف تعريف مساعد Android يعرض فقط `qx_android_build_debug_latest` و`qx_android_build_debug_status` للقراءة، ويظهر في التطبيق إجراء قراءة آخر حالة بناء. بدء البناء غير متاح من المساعد حالياً، وبوابة APK تبقى مغلقة إلى حين اكتمال الربط وموافقة المالك. Workspace Bridge الاختياري يُستخدم لقراءة مساحة المشروع المعتمدة، ولا يعني ذلك أن بناء APK أو نقل مخرجاته إلى مساحة التطبيق متاح.

## وسيط Workspace الاختياري في QX Studio

يعمل Termux كبيئة MCP الأساسية بصورة مستقلة. ويمكن اختيارياً تشغيل `WorkspaceBridgeServer` من إعدادات QX Studio؛ عند التشغيل يفتح خادماً على `127.0.0.1` بمنفذ محلي عشوائي ورمز Bearer عشوائي جديد للجلسة. تتطلب جميع الطلبات رمز Bearer صالحاً ومن loopback. مسارات القراءة تقبل GET؛ توجد أيضاً نقطتا POST محددتان لطلب موافقة الإصلاح وتطبيق ملف إصلاح معتمد فقط. لا توجد واجهة كتابة عامة أو تنفيذ shell. عند إيقاف الوسيط أو عدم تشغيله تبقى أدوات Termux الأساسية متاحة كما هي، ولا تُعلن أدوات Workspace.

يُمرّر تطبيق QX Studio عنوان الوسيط والرمز ضمن غلاف طلب STDIN خاص بعملية MCP، وليس ضمن معاملات أمر Termux أو متغيرات البيئة أو بيانات طلب MCP. يستقبل `mobile-stdio.js` الغلاف ويفصل رسالة JSON-RPC قبل تمريرها إلى نقل STDIO. تُضاف الأدوات الأربع التالية فقط عندما يكون الوسيط مفعّلاً:

- `qx_workspace_project_list`: عرض المشاريع المحلية في QX Studio.
- `qx_workspace_entries`: عرض الملفات والمجلدات في مساحة مشروع محدد.
- `qx_workspace_read`: قراءة ملف نصي واحد ضمن حد المحرر البالغ 1 MiB.
- `qx_workspace_analyze`: إرجاع ملخص عدد الملفات والمجلدات والأحجام والامتدادات وملفات الويب الأساسية.

تبقى ملفات Workspace في مجلد التطبيق الخاص عبر `WorkspaceStore`. يستعمل الوسيط واجهات `ProjectStore` و`WorkspaceStore` القائمة، ولا ينسخ الملفات إلى Termux. أدوات القراءة لا تعدّل الملفات. مسار `qx_repair_execute` وحده يطلب موافقة Android الأصلية وتوقيع Ed25519، ثم يسمح بكتابة التغييرات المحددة التي طابقت طلب الموافقة والبصمة؛ لا يتيح كتابة عامة أو تنفيذ shell. إيقاف الوسيط يبطل الرمز ويغلق منفذ loopback.

**حالة التحقق:** اجتازت اختبارات أدوات Workspace الآلية في GitHub Actions run 46873631103 و46873767006، وتشمل وضع التعطيل، وطلبات GET المصادق عليها، ورفض العناوين غير المطابقة. كما اجتاز التشغيل 46878824561 اختبارات MCP وFlutter Analyze وFlutter Test بعد إضافة طبقة النقل HTTPS. لم يُتحقق بعد من تشغيل الوسيط وقراءة مشروع فعلي على هاتف Android؛ لذا تبقى تجربة الجهاز خطوة تحقق مفتوحة.

## تشغيل موفّر Termux المحلي

أنشئ مجلداً مخصصاً للسجل داخل مساحة Termux الخاصة، ثم شغّل الخادم مع تحديد المسار المطلق عبر `ALI_QX_MCP_REGISTRY_DIR`. لا يقرأ الموفّر مجلد Download أو المنزل تلقائياً، ولا ينقل ملفات المشاريع.

```bash
mkdir -p "$HOME/.local/share/ali-qx/approved-projects"
export ALI_QX_MCP_REGISTRY_DIR="$HOME/.local/share/ali-qx/approved-projects"
cd integrations/mcp-server
npm start
```

المسار الموصى به لربط التسجيل بدورة اعتماد QX هو `approveAndRegisterTermuxProject({ registryRoot, project, approvedDigest, approvalHost })` من `src/termux-provider.js`. يستقبل كائن المشروع بحالة `ready_for_review` وبصمته الدقيقة، ويتحقق أولاً من صلاحية انتقال QX عبر `approveProjectDraft` دون حفظ. بعد ذلك يمرر تفاصيل المشروع والبصمة إلى `approvalHost` الموثوق؛ يجب على المضيف عرض تفاصيل المشروع وانتظار موافقة بشرية صريحة، ثم إعادة `{ approved: true }` فقط عند الموافقة. عند الرفض لا يُكتب أي سجل. بعد الموافقة ينفذ المسار انتقال QX الفعلي إلى `approved` ثم يسجل النسخة المعتمدة.

```js
import { approveAndRegisterTermuxProject } from "./src/termux-provider.js";

const registration = await approveAndRegisterTermuxProject({
  registryRoot,
  project: review.project,
  approvedDigest: review.project.digest,
  approvalHost: async request => {
    // يجب أن يعرض المضيف تفاصيل request.project للمستخدم،
    // وألا يعيد approved: true إلا بعد فعل موافقة صريح.
    return await hostRequestExplicitApproval(request);
  }
});
```

`hostRequestExplicitApproval` مثال لواجهة المضيف التي يجب تنفيذها؛ ليست مضمّنة في الحزمة. تبقى `registerApprovedTermuxProject({ registryRoot, project })` دالة تسجيل منخفضة المستوى للمضيف الموثوق الذي أكمل اعتماد QX مسبقاً. تُخزن نسخة JSON محدودة من كائن QX المعتمد فقط، بملف صلاحياته `0600` وبصمة QX الأصلية. لا تُنسخ ملفات المشروع نفسها. يفرض السجل حدّ 200 مشروع عند التسجيل. لمنع تجاوز الحد عند تسجيل مشاريع بالتزامن، يستخدم التسجيل مجلداً حصرياً باسم `.registration.lock`؛ عملية واحدة فقط تفحص العدد وتكتب في كل مرة، وأي تسجيل متزامن آخر يفشل بالرمز `QX_TERMUX_REGISTRATION_BUSY` ويمكن إعادة المحاولة بعد انتهاء العملية الأولى. يتجاهل `listProjects` مجلد القفل المؤقت بعد التحقق من أنه مجلد حقيقي وليس رابطاً رمزياً. إذا توقفت العملية فجأة وبقي مجلد `.registration.lock`، يتوقف التسجيل اللاحق بأمان؛ افحص السجل وتأكد من عدم وجود عملية تسجيل نشطة قبل إزالة مجلد القفل يدوياً. لا يحذف الموفّر القفل المتروك تلقائياً حتى لا يزيل قفلاً تملكه عملية حية. داخل القفل، يرفض التسجيل استبدال سجل مشروع موجود باستخدام إنشاء حصري (`open` بوضع `wx`) بدلاً من hard links غير المتوافقة مع بعض بيئات Android/Termux. تُكتب البيانات وتُزامن قبل إغلاق الملف. إذا انقطعت العملية أثناء الكتابة فقد يبقى سجل غير مكتمل؛ يرفضه التحقق اللاحق ولا يستبدله تلقائياً، ويحتاج إلى إزالة يدوية بعد فحصه. كما تُنظّف ملفات الكتابة المؤقتة القديمة المتبقية من الإصدارات السابقة بعد مرور ساعة. إعادة التحقق تستخدم `assertProjectApproved` الموجود في QX Core. قرار الموافقة يأتي من callback المضيف الموثوق؛ هذا المسار لا يضيف توقيعاً تشفيرياً لهوية الشخص الذي وافق ولا يحتفظ بإثبات مستقل لهويته.

## دمج الجسر داخل مضيف موثوق

يستورد المضيف `createQXMCPServer` و`createQXStdioTransport` من `src/index.js`، ثم يمرر موفّرات البيئة التي أنشأها المضيف نفسه. خادم MCP يتبع إصدار 2026-07-28 عديم الحالة: لا يعتمد على اختيار مشروع سابق؛ يجب تمرير `providerId` و`projectId` في كل أداة تعمل على مشروع.

```js
import {
  createQXMCPServer,
  createQXStdioTransport
} from "./src/index.js";

const server = createQXMCPServer({
  providers: [
    {
      id: "provider-id",
      name: "Provider display name",
      capabilities: ["project.list", "project.open"],
      async listProjects() {
        return [{ projectId: "approved-project", title: "Project title" }];
      },
      async openProject(projectId) {
        // Return a QX-approved project context loaded and validated by the host.
        // Include workspace/buildPlan/testCases/testCapabilities/testExecutors
        // only when the provider can safely supply them.
        return await hostOpenApprovedProject(projectId);
      }
    }
  ],
  approvalHost: async approvalRequest => {
    // Show exact project, proposal, paths, modes, and file contents to the user.
    // Return a signature only after an explicit human approval event.
    // Keep the Ed25519 private key inside this trusted host.
    return await trustedHumanApproval(approvalRequest);
  }
});

createQXStdioTransport(server);
```

المثال يوضح عقد الدمج فقط؛ `hostOpenApprovedProject` و`trustedHumanApproval` يجب أن يوفّرهما التطبيق المضيف، وليستا جزءاً من الحزمة.

## عقد موفّر البيئة

كل موفّر يجب أن يكون كائناً عادياً يضم:

- `id`: معرّفاً فريداً يطابق `^[a-z][a-z0-9._-]{0,79}$`.
- `name`: اسماً وصفياً.
- `capabilities`: قائمة القدرات التي ينفذها فعلياً.
- `listProjects()`: يعيد بيانات وصفية محدودة للمشاريع.
- `openProject(projectId)`: يفتح المشروع المحدد صراحةً ويعيد سياقاً يتضمن مشروع QX معتمداً. موفّر Termux المحلي يعيد المشروع المعتمد من السجل فقط.

قد يحتوي سياق المشروع على:

- `project`: كائن مشروع QX معتمد، ويعاد التحقق من اعتماده وبصمته عند الاختيار.
- `workspace`: مقبض Workspace أنشأه QX Core؛ مطلوب للإصلاح المصرّح.
- `buildPlan`, `testCases`, `testCapabilities`, `testExecutors`: يوفرها مصنع سياق اختبارات موثوق عند إعلان `test.run`. موفّر Termux يبنيها من البصمة المعتمدة ويشغل اختبارات QX Core محلياً؛ لا يقرأ أو يكتب ملفات عشوائية.

لا يشترط وجود Workspace أو Termux. يستطيع المضيف تسجيل أي عدد من الموفّرات المتوافقة. لا يمنح سجل الموفّرات صلاحية shell عامة؛ أي قدرة إضافية يجب أن تكون عملية محددة يعلنها الموفّر ويطبقها المضيف.

## أدوات MCP

كل استدعاء يتعامل مع مشروع يرسل `providerId` و`projectId` صراحةً؛ `qx_project_select` لا ينشئ جلسة أو اختياراً محفوظاً.

- `qx_project_draft_create`: إنشاء مسودة QX Core أو إصدار نسخة جديدة من مشروع قائم؛ لا يكتب ملفات.
- `qx_project_review_submit`: إرسال المسودة إلى مراجعة QX Core وإرجاع التشخيصات.
- `qx_project_approve`: اعتماد البصمة الدقيقة التي أكد المستخدم موافقته عليها داخل QX Studio.
- `qx_project_manifest_validate`: التحقق من ملف المشروع وبصمته عبر قواعد QX Core.
- `qx_environment_list`: عرض الموفّرات والقدرات.
- `qx_project_list`: عرض مشاريع موفّر محدد.
- `qx_project_select`: التحقق من مشروع معتمد صراحةً؛ لا ينشئ جلسة أو اختياراً مستمراً، ويجب تمرير `providerId` و`projectId` مجدداً في كل أداة لاحقة.
- `qx_project_diagnose`: تحويل خطأ قائم إلى سجل تشخيص QX؛ لا يفحص الملفات تلقائياً.
- `qx_repair_propose`: إنشاء اقتراح إصلاح للقراءة فقط.
- `qx_repair_preview`: التحقق من مجموعة التغييرات الدقيقة وعرضها وبصمتها؛ لا يكتب ولا يطلب موافقة.
- `qx_smart_test`: تشغيل مشغّل اختبارات QX عبر سياق ومنفّذات محلية موثوقة. موفّر Termux يدعم حالياً component/contract/integration/project؛ اختبار user_flow للمتصفح أو الجهاز غير متاح ولا يُحتسب نجاحاً.
- `qx_repair_execute`: يعرض التغييرات الدقيقة على مضيف الموافقة الموثوق، ويطلب توقيع Ed25519، ثم ينفذ التفويض أحادي الاستخدام عبر QX Core.

## حالة البروتوكول

- الإصدار المدعوم: `2026-07-28` فقط.
- `server/discover` إلزامي ومدعوم.
- كل طلب يتطلب `io.modelcontextprotocol/protocolVersion` و`io.modelcontextprotocol/clientCapabilities` داخل `params._meta`.
- لا توجد جلسات MCP ولا حالة مشروع مخفية بين الطلبات.

## حدود الأمان

- لا موفّر افتراضي ولا وصول افتراضي إلى الملفات أو shell.
- لا قبول لمشروع غير معتمد أو بصمة مشروع غير مطابقة.
- لا تنفيذ للإصلاح إذا لم يُحقن `approvalHost` موثوق.
- المضيف وحده يحتفظ بالمفتاح الخاص ويوقّع بعد موافقة بشرية صريحة؛ MCP لا ينشئ موافقة بشرية ولا يتجاوزها.
- التغييرات يجب أن تطابق مسارات الاقتراح وترتيبها ومحتواها تماماً.
- التفويض قصير العمر وأحادي الاستخدام داخل QX Core.
- لا إعادة تلقائية لعملية كتابة فاشلة أو جزئية.
- لا أوامر shell اعتباطية ولا وصول إلى ملفات خارج المشروع.
- لا توجد أدوات MCP للتسليم أو التصدير أو الرفع أو النشر؛ البند 14 مستثنى.
- نقل STDIO محلي فقط في هذا الإصدار؛ لا HTTP أو SSE.

## اتصال ChatGPT: المتطلبات والحدود

هذا الخادم المحلي عبر STDIO ليس متصلاً تلقائياً بـChatGPT. اتصال MCP مخصص داخل ChatGPT يتطلب مساحة عمل مدعومة على الويب وصلاحية إضافة خادم MCP. تطبيق ChatGPT على الهاتف لا يدعم إضافة خوادم MCP مخصصة حالياً.

يمكن تقنياً إبقاء الخادم محلياً واستخدام Secure MCP Tunnel بدلاً من فتح منفذ عام، لكن النفق يحتاج إعداداً في OpenAI Platform ومفتاح تشغيل للنفق؛ لذلك لا يحقق شرط الاستقلال المجاني ومفتوح المصدر بالكامل. لا تشغّل نفقاً ولا تنشر endpoint عاماً دون قرار صريح من المالك.

**قرار المالك الحالي:** المجانية فقط. يُستبعد Secure MCP Tunnel وأي خدمة أو اشتراك مدفوع أو مغلق إلزامي. لا endpoint عام ولا نفق مدفوع. يظل ربط ChatGPT الرسمي مؤجلاً إلى أن يتوفر مسار مجاني فعلي ومتوافق مع متطلبات الأمان؛ لا يُعد هذا تأجيلاً لبقية تنفيذ MCP المحلي المفتوح المصدر.

حتى اعتماد مسار متوافق مع قيود المشروع، حالة الاتصال هي **غير منفذ**. لا تعتبر اختبارات STDIO أو Termux دليلاً على اتصال ChatGPT. معيار الإغلاق هو ظهور أدوات ALI-QX في عميل ChatGPT مدعوم ثم نجاح استدعاء فعلي موثق.

### فصل موافقتين مختلفتين

- `approveAndRegisterTermuxProject`: callback المضيف يعيد `{ approved: true }` بعد موافقة بشرية صريحة لتسجيل مشروع QX؛ هذا المسار لا ينتج توقيعاً تشفيرياً لهوية الموافق.
- `qx_repair_execute`: مضيف إصلاح موثوق منفصل يعرض التغييرات الدقيقة ويعيد توقيع Ed25519 للتحدي؛ المفتاح الخاص يبقى لدى المضيف. لا تخلط بين callback التسجيل ومضيف توقيع الإصلاح.

## الاختبارات

```bash
npm test
```

الاختبارات تغطي سجل الموفّرات الاختياري، ومسار اعتماد QX وتسجيل Termux (الموافقة والرفض والبصمة الدقيقة)، وقراءة السجل والتحقق من الاعتماد ورفض الروابط الرمزية، وتشخيص QX، واقتراح الإصلاح ومعاينته للقراءة فقط، ورفض التنفيذ عند غياب مضيف الموافقة الموثوق، واكتشاف MCP الحديث والتحقق من بيانات كل طلب.



### تهيئة سجل التدقيق في قناة Android

تُبقي قناة Android وضع `requireAudit=true`، لكنها تؤجل إنشاء مجلد ومفتاح وسجل التدقيق الدائم حتى أول طلب `tools/call`. طلبا `server/discover` و`tools/list` لا ينشئان ملفات التدقيق. عند أول استدعاء أداة، يجب حفظ حدث `phase=start` بنجاح قبل تنفيذ الأداة، ثم حفظ حدث الإنهاء قبل إعادة النتيجة؛ وإلا يُرفض التنفيذ أو تُعاد حالة تدقيق غير مكتمل وفق قواعد النقل.

## ما لم يُنفذ بعد

- اختبار تكامل فعلي على جهاز Android بين وسيط QX Studio الاختياري وعملية MCP داخل Termux، بما يشمل بدء/إيقاف الوسيط وقراءة ملف مشروع فعلي وتنفيذ إصلاح تجريبي بعد الموافقة.
- موفّرات أخرى.
- تكامل ChatGPT الرسمي مع مضيف بيئة Android/Termux؛ ما زال غير منفذ.

هذه حدود تنفيذية صريحة، ولا تعتبر وظائف مكتملة بمجرد وجود عقد الموفّر.


## حدود تشغيل STDIO وسجل أحداث التدقيق

أضيفت طبقة حماية على مستوى عملية نقل MCP عبر STDIO:

- الحد الافتراضي للطلبات المتزامنة هو **8**. عند بلوغ الحد يُرفض الطلب الجديد فوراً برمز JSON-RPC -32028؛ لا ينشأ طابور انتظار غير محدود.
- الحد الافتراضي لمعدل استدعاء الأدوات هو **60 استدعاءً خلال نافذة ثابتة مدتها 60 ثانية لكل عملية نقل**. عند تجاوزه يُرفض الطلب برمز -32029.
- يمكن للمضيف الموثوق ضبط maxConcurrentRequests (من 1 إلى 64)، وmaxRequestsPerWindow (من 1 إلى 10000)، وrateWindowMs (من 1000 إلى 3600000) عند إنشاء createQXStdioTransport.
- يصدر النقل سجل حدث لكل طلب tools/call إلى STDERR بالبادئة [QX-MCP-AUDIT]. ويمكن للمضيف تمرير onAudit متزامن لاستقبال السجل وتوجيهه إلى نظام حفظ مركزي.
- حقول السجل: timestamp، وrequestId، واسم الأداة، وproviderId/projectId عند توفرهما، والنتيجة، والمدة، وحجم الطلب، ورمز الخطأ. لا يسجل معاملات الأداة أو محتوى الملفات أو الأسرار.
- قيمة actor: "stdio-client" تعرّف جهة النقل المحلية فقط؛ لا تثبت هوية الشخص الذي أرسل الطلب. سجل STDERR الافتراضي ليس تخزيناً دائماً أو سجلاً غير قابل للتلاعب؛ على المضيف حفظ السجلات وحمايتها إذا تطلب التشغيل ذلك.

**الإلغاء الجزئي:** يدعم نقل STDIO إشعار MCP باسم notifications/cancelled لطلبات qx_smart_test فقط، ويمرر AbortSignal إلى QX smart-test runner ثم إلى منفذ الاختبار. يستطيع المنفذ التوقف تعاونياً؛ لا يمكن إجباره على الإنهاء إذا تجاهل الإشارة. بقية الأدوات وعمليات الموفّرات ومضيف الموافقة غير قابلة للإلغاء عبر النقل حالياً، ولا توجد مهلة شاملة لكل العمليات. لا تعتبر حدود التزامن ومعدل الاستدعاء بديلاً عن الإلغاء أو المهلة الشاملة.

أضيفت اختبارات مباشرة لرفض التزامن الزائد، وحد المعدل، والتحقق من أن سجل التدقيق لا يحتوي معاملات الطلب، وإلغاء qx_smart_test عبر notifications/cancelled. تبقى هذه الاختبارات **NOT RUN** حتى اكتمال تشغيل CI على فرع التغيير.


### STDIO request identifier and limit scope

The transport rejects empty string request IDs and duplicate IDs while an earlier request with that ID is still active. Rate-limit and concurrency counters are scoped to one transport instance; the standard launcher creates one instance per process. They are not shared across multiple independently constructed transport instances.
