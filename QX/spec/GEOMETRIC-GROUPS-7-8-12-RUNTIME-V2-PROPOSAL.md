# توسعة التشغيل للمجموعات الهندسية 7 و8 و12 — Runtime V2 Proposal

**الحالة:** مسودة تصميم تنفيذية لمرحلة ما بعد V1، بدأ إعدادها بطلب المالك بتاريخ 2026-12-11. ليست إعلاناً عن تنفيذ Runtime جديد، ولا تغيّر إغلاق V1 أو عقوده.
**المرجع:** `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`
**مبدأ الحماية:** لا إعادة كتابة للمحرك، لا رموز جديدة، لا تغيير للـglyphs أو التواقيع المعتمدة، ولا توسيع ضمني لصلاحيات المضيف.

## 1. الهدف والحدود

الهدف هو نقل المجموعات 7 و8 و12 من حدود V1 الحالية إلى قدرات تشغيلية مضبوطة وقابلة للاختبار، مع إبقاء سلوك V1 متوافقاً كما هو.

- Group 7: من تصريحات التكامل metadata إلى ربط موارد وموديولات وعمليات موصلات مسجلة عبر مضيف موثوق.
- Group 8: من تصريحات الأمان metadata إلى هوية وصلاحيات وإنفاذ وصول وتشفير وتحقق بيانات عند Runtime.
- Group 12: من دورة حياة محلية مع DEPLOY جزئي إلى واجهة نشر قابلة للتوسعة بمحوّلات أهداف، وبوابة تفويض صريحة وسجل نشر قابل للتحقق.

هذه التوسعة لا تعني فتح شبكة عامة من داخل QX، أو تسليم أسرار إلى البرنامج، أو اختيار خدمة نشر نيابة عن المالك.

## 2. قرارات التوافق

1. تبقى الرموز الـ72 وأسماؤها وأشكالها وتواقيع V1 كما هي.
2. تبقى metadata الحالية `integration_definitions_v1` و`security_definitions_v1` صالحة كما هي.
3. تُضاف عقود V2 منفصلة ومؤشرة بإصدار؛ لا يعاد تفسير QIR 2.2 القديم على أنه Runtime-enabled.
4. لا يكتسب أي برنامج QX قدرة خارجية من مجرد وجود تصريح لغوي. يلزم manifest موثوق + host capability + grant محدد.
5. يجب أن يعمل البرنامج في وضع deny-by-default إذا غاب manifest أو الموصل أو الهوية أو الإذن أو محوّل الهدف.
6. لا تُتاح أسرار أو مفاتيح أو كائنات اتصال أو ملفات اعتماد إلى AST/QIR/VM.
7. كل عملية خارجية لها مهلة، وحدود بايتات، وحد تزامن، وإلغاء، وتنقيح للأخطاء، وسجل تدقيق لا يحتوي أسراراً.
8. تظل V1 قابلة للتشغيل دون أي إعدادات V2؛ لا ترقية تلقائية ولا migration تكسر المشاريع القديمة.

## 3. Group 7 — Linking & Communication Runtime V2

### 3.1 الاستفادة من الموجود

يوجد بالفعل `engine/qx-core/src/integration-broker.js` كوسيط مضيف يوفّر:
- سجل موصلات وعمليات ثابتاً.
- صلاحيات مطلوبة لكل عملية ومنعاً افتراضياً عند غياب grant.
- JSON request/response محدود الحجم.
- مهلة وإلغاء وحداً للطلبات المتزامنة.
- إخفاء تفاصيل فشل adapter.

لكن هذا الوسيط ليس حتى الآن مسار Runtime موصولاً بتصريحات Group 7، كما أن grants الحالية ثابتة ولا تربط كل طلب بهوية/مشروع/مورد محدد.

### 3.2 مسؤولية الرموز

| الرمز | Runtime V2 المقترح | القيد |
|---|---|---|
| CONNECT | يعرّف alias لموصل موجود في registry موثوق | لا URL أو endpoint حر داخل QX |
| LINK | يحل علاقة بين موردين معروفين في workspace/project manifest | لا تحميل أو اتصال تلقائي |
| BIND | يربط component بمصدر بيانات ذي schema معروف | تحقق النوع والمخطط قبل التسليم |
| IMPORT | يحل module من workspace/package lock الموثوق | لا remote import أو dynamic code |
| EXPORT | يعلن واجهة عامة ضمن module manifest | لا نشر تلقائي |
| API | يربط اسم API بعمليات موصل مسجلة ومحددة الصلاحيات | لا arbitrary HTTP أو shell |

### 3.3 عقد المضيف

يُوسّع broker بعقد طلب داخلي يتضمن:
- `projectId` و`projectDigest` و`runtimeSessionId`.
- `principalId` opaque صادر عن Host Identity Provider.
- `connectorId` و`operationId` وإصدار العقد.
- المورد/النطاق المطلوب وpermission set.
- payload JSON محدوداً، وAbortSignal.
- credential handle لا قيمة credential.

يتحقق المضيف من grant لكل طلب: principal + project + connector + operation + resource + expiry. يُجلب السر داخل adapter من Secret Provider ولا يغادر المضيف. لا يملك QX وسيلة لتكوين endpoint أو تجاوز registry.

### 3.4 حماية الاتصال

- لا outbound network عام ولا URLs يحددها المستخدم في QX.
- كل adapter يعلن hosts/schemes/ports ثابتة ومراجعة.
- رفض localhost/private/link-local/metadata IPs افتراضياً، ومنع redirects خارج allowlist، والتحقق من DNS/العنوان عند الاتصال لتقليل SSRF وDNS rebinding.
- حدود افتراضية: request 64 KiB، response 256 KiB، timeout 10s، concurrency 8؛ يمكن خفضها per connector ولا توسع إلا بعقد واختبارات.
- تنقيح headers والtokens وquery strings من logs والأخطاء.

## 4. Group 8 — Security & Permissions Runtime V2

### 4.1 طبقات الإنفاذ

1. **Identity:** Host Identity Provider يصدر principal opaque؛ لا كلمات مرور أو tokens خام في QX.
2. **Policy:** policy registry موثوق يحول تصريحات AUTH/PERMISSION/ACCESS إلى قواعد قابلة للتقييم، مع subject/action/resource/project/environment.
3. **Authorization:** فحص deny-by-default عند كل عملية محمية، لا عند بداية الجلسة فقط. انتهاء الصلاحية أو غياب السياسة يعني deny.
4. **Secrets:** Secret Provider يعيد credential إلى adapter الموثوق فقط بواسطة handle؛ لا تُخزن الأسرار في QIR أو project files أو logs.
5. **Encryption:** خدمة تشفير مضيفية بمفاتيح غير قابلة للاستخراج؛ الحد الأدنى المقترح AEAD مثل AES-256-GCM مع nonce فريد لكل عملية، وتخزين algorithm/key-version/nonce/tag مع ciphertext. لا تُنفذ crypto يدوياً داخل VM.
6. **Validation:** schema registry بإصدارات ثابتة؛ validation قبل دخول البيانات إلى runtime وبعد نتائج الموصلات/الحدود الخارجية.

### 4.2 مسؤولية الرموز

| الرمز | Runtime V2 المقترح | الفشل المغلق |
|---|---|---|
| SECURITY | يفعّل policy profile معتمد للمشروع | لا profile = deny للعمليات المحمية |
| AUTH | يطلب هوية من Host Identity Provider | provider غائب/هوية غير صالحة = unauthenticated |
| PERMISSION | يعرّف grant policy ضمن manifest الموثوق | لا يمنح البرنامج نفسه الصلاحية |
| ACCESS | يطلب authorization على مورد وفعل محددين | default deny |
| ENCRYPT | يمرر البيانات إلى Host Crypto Provider باستخدام key handle | لا key/provider = خطأ، ولا fallback إلى plaintext |
| VALIDATE | يتحقق وفق schema مسجل ومحدد الإصدار | schema غائب/غير صالح = reject |

التوقيعات اللغوية الحالية لا تحمل كل تفاصيل السياسة؛ لذلك تحفظ التفاصيل في policy manifest موثوق مرتبط ببصمة المشروع، وتبقى الرموز مراجع typed إليه. لا نضيف معاملات جديدة إلى الرموز في هذه المرحلة.

### 4.3 متطلبات أمنية إلزامية

- فصل صلاحيات المستخدم عن صلاحيات التطبيق وعن صلاحيات الموصل.
- أقل صلاحية ممكنة، grants محددة المورد والفعل والمدة.
- عدم الثقة بمدخلات QIR أو نتائج adapters؛ تحقق schema وحدود ونسخ immutable.
- حماية replay حيث تنطبق، وربط العمليات الحساسة بـsession/request nonce.
- سجل تدقيق append-only مع correlation IDs وقرار السماح/الرفض، بلا أسرار أو بيانات شخصية غير لازمة.
- أخطاء عامة للمستخدم، وأسباب داخلية منقحة للمطور.
- إلغاء الجلسة يبطل grants قصيرة العمر ويوقف العمليات الجارية قدر الإمكان.
- لا ادعاء بأن هذه المنظومة بديل عن OS sandbox أو حماية الجهاز.

## 5. Group 12 — Deployment Runtime V2

### 5.1 ما يبقى من V1

يبقى `build-orchestrator` وتسلسل `compile → build → run → package → version → deploy` ومحوّلات Web/Android الحالية. لا تُعاد كتابة build pipeline.

### 5.2 عقد محوّل النشر

كل deploy adapter يسجل:
- target/provider ID وإصدار adapter.
- أنواع الحزم المقبولة وتحقق digest/signature.
- البيئات والقنوات المسموح بها.
- preflight يوضح الأثر المتوقع قبل النشر.
- deploy operation يستقبل package digest وversion ID وapproval token محدود النطاق.
- idempotency key يمنع التكرار العرضي.
- receipt ثابت يتضمن provider deployment ID وartifact digest ووقت التنفيذ والحالة.
- rollback أو disable operation إذا كان المزود يدعمها، مع وصف صريح لحدودها.

### 5.3 بوابة النشر

1. لا يُستدعى deploy ضمن DEFAULT_PHASES.
2. يُنفذ preflight بلا آثار جانبية ويعرض target/environment/version/digest.
3. يطلب المضيف موافقة صريحة من المستخدم على هذا النشر المحدد.
4. يصدر المضيف authorization token قصير العمر ومقيداً ببصمات المشروع والحزمة والبيئة.
5. يتحقق adapter من token والحزمة قبل أي أثر خارجي.
6. يسجل receipt منقحاً؛ فشل التحقق يمنع النشر.
7. لا تحفظ بيانات اعتماد المزود في QX أو مستودع Git أو workflow logs.

### 5.4 ما لا نختاره الآن

لا يُختار مزود استضافة Web أو متجر Android أو قناة توزيع أو بيئة إنتاج في هذه المواصفة. أول تنفيذ يكون adapter تجريبياً محلياً/اختبارياً لا يرسل بيانات خارج الجهاز. إضافة مزود حقيقي تتطلب قراراً منفصلاً باسم المزود والبيئة والصلاحيات.

## 6. تكامل المجموعات الثلاث

كل عملية connector أو deploy تمر بالتسلسل التالي:

`QX declaration → Semantic/QIR validation → Host capability request → Identity → Policy authorization → Adapter → bounded result → audit event`

- Group 7 يحدد العملية والموصل.
- Group 8 يقرر من يستطيع تنفيذها وعلى أي مورد وبأي مدة.
- Group 12 يدير حزم المشروع وإصداراته وتسليمها، ولا يتجاوز بوابة Group 8.
- لا توجد طريق مباشرة من VM إلى network/filesystem/secrets/deploy.

## 7. خطة التنفيذ والبوابات

### المرحلة A — Contracts & threat model
- اعتماد هذه المواصفة وتثبيت schemas وerror codes وQIR versioning.
- رسم data-flow وtrust boundaries وabuse cases.
- بوابة الخروج: مراجعة العقود قبل تغيير runtime.

### المرحلة B — Security host foundation
- بناء policy evaluator وidentity/secret/crypto/schema provider interfaces.
- اختبارات deny-by-default، انتهاء grant، cross-project isolation، secret redaction، tamper/replay، ورفض plaintext fallback.
- استخدام providers وهمية في CI فقط.

### المرحلة C — Group 7 runtime wiring
- ربط CONNECT/LINK/BIND/IMPORT/EXPORT/API بسجل declarations وhost broker.
- إضافة module resolver محلياً ومقيداً بالـmanifest.
- اختبارات QIR→VM→host broker، grants، SSRF guard، timeout، cancellation، limits، وعدم تسريب الأسرار.

### المرحلة D — Group 12 deployment foundation
- إضافة preflight وapproval token وdeployment receipt وidempotency.
- بناء local test adapter لا ينفذ أي نشر خارجي.
- اختبارات رفض غياب التفويض، digest mismatch، expired token، replay، partial failure، وrollback contract.

### المرحلة E — Provider-specific adapters
- لا تبدأ قبل تحديد المزود والبيئة من المالك.
- يضاف adapter واحد كل مرة، مع اختبار sandbox رسمي ثم موافقة منفصلة قبل أي نشر إنتاجي.

## 8. بوابة القبول العامة

لا تُعلن أي مجموعة V2 مكتملة إلا عند تحقق كل ما يلي:
- توافق V1 واختبارات عدم الانحدار.
- اختبارات parser/semantic/QIR/VM/host integration.
- اختبار إيجابي وسلبي لكل رمز Runtime مدعوم.
- اختبارات صلاحيات وفشل مغلق وحدود موارد.
- اختبارات عزل المشاريع والمستخدمين.
- مراجعة أمنية للـthreat model ونتائج abuse tests.
- CI كامل مرتبط بـcommit SHA محدد.
- توثيق قدرات كل adapter وحدودها، وعدم الخلط بين mock/sandbox/production.

## 9. المحظورات والقرارات المؤجلة

- لا تغيير في رموز اللغة الـ72 أو glyphs أو signatures.
- لا شبكة عامة أو dynamic imports أو shell/process من VM.
- لا أسرار أو مفاتيح داخل QX/QIR/المستودع.
- لا اعتماد مزود خدمة مدفوع أو مجاني بعينه قبل قرار المالك.
- لا نشر خارجي أو توقيع Release أو رفع APK/AAB دون موافقة صريحة مستقلة.
- لا تعديل إعدادات GitHub/Cloudflare أو secrets أو permissions دون موافقة.
- لا تُعتبر mock tests إثباتاً لاتصال حي أو نشر فعلي.

## 10. سجل الوضع الحالي

| المجال | الموجود على main | ما يحتاجه V2 |
|---|---|---|
| Group 7 | metadata declarations + host-owned `integration-broker.js` محدود | runtime wiring، principal-aware grants، manifest resolution، provider adapters |
| Group 8 | metadata declarations فقط | identity/policy enforcement، secrets provider، crypto provider، schema validation |
| Group 12 | lifecycle orchestrator + Web/Android build adapters؛ DEPLOY authorization gate | preflight/approval token/receipt/idempotency + local test adapter، ثم provider-specific adapter بقرار مستقل |

**هذه وثيقة تصميم فقط.** لا تدعي أن Runtime V2 أو موصلات حية أو إنفاذ أمني أو نشر خارجي قد نُفذت. لا تتغير حالة V1 حتى تُختبر كل مرحلة وتُدمج على حدة.
