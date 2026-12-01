# مصفوفة التوافق والتكامل للغة QX
# QX Geometric Language Compatibility & Integration Matrix

**الحالة | Status:** Groups 1 و9 و10 و11 موثقة وفق حدودها المنفذة. Group 12 لديها دورة منتج Web/Android مثبتة في PR #88، لكن رموزها اللغوية الستة BUILD/COMPILE/PACKAGE/RUN/DEPLOY/VERSION ما زالت غير مدعومة دلالياً في Semantic/QIR؛ لا تعني بنية المنتج تنفيذ رموز اللغة. لا يعني دعم هذه المجموعات اكتمال جميع الرموز الـ72.
**الفرع | Branch:** `audit/geometric-language-alignment`
**المرجع الأعلى للأبجدية | Canonical vocabulary:** `الدستور الهندسي للغة QX — QX Geometric Language Specification.md`

## 1. الغرض

تحدد هذه الوثيقة العلاقة بين الأبجدية الهندسية المعتمدة للغة QX وبين نواة المحرك الموجودة حالياً. تمنع الخلط بين اعتماد الرموز تصميمياً وبين دعمها فعلياً في سلسلة التنفيذ.

## 2. الخلاصة التنفيذية

يوجد في المستودع مساران يجب عدم دمجهما اصطلاحياً:

1. **الأبجدية الهندسية المعتمدة:** 12 مجموعة و72 رمزاً؛ الأشكال والأسماء والوظائف الواردة في الدستور معتمدة.
2. **شريحة المحرك القابلة للتنفيذ حالياً:** تشمل الصياغة التنفيذية الحالية مثل `DATA.CREATE` و`UI.SHOW`، إضافة إلى Groups 1 و9–11 ضمن حدودها الموثقة. كما توجد دورة منتج Web/Android عبر build orchestrator وadapters، موثقة بشكل مستقل في PR #88؛ وهي بنية منتج ولا تمنح الرموز الهندسية الستة للمجموعة 12 دعماً دلالياً. بقية الرموز لها حالات متفاوتة حسب سجل العقود؛ لا يجوز تعميم دعم رمز على بقية الأبجدية أو وصف metadata بأنه Runtime.

Grammar V1 معتمدة وموجودة في Parser، وتنتج العقد النحوية العامة `GeometricStatement` و`GeometricCallExpression`. جسر AST غير مدمّر يحافظ على المصدر ويكيّف Groups 1 و10 و11 وفق عقودها. يطبق Semantic Analyzer تحقق Groups 1 و9 و10 و11 ضمن حدودها الموثقة. QIR يدعم metadata 2.2 للمجموعة الأولى، وIO_CALL 2.3 للمجموعة التاسعة، وEVENT/TRIGGER metadata 2.4 للمجموعة العاشرة، وتعليمات التشخيص والاستثناءات 2.5 للمجموعة الحادية عشرة. لا توجد حالياً عقود Semantic/QIR معتمدة لرموز Group 12؛ دورة المنتج Web/Android منفصلة عن دعم تلك الرموز.

## 3. مصفوفة الطبقات

| الطبقة | الوضع الموجود | التوافق مع الأبجدية الهندسية | الإجراء المطلوب |
|---|---|---|---|
| سجل الرموز | 72 رمزاً في الدستور وسجل مركزي في `geometric-symbols.js` | مطابق في الفحص الساكن: 72/72، و12 مجموعة × 6 | توحيد الهوية الدستورية والداخلية وتسلسل Unicode في السجل التنفيذي |
| عقود الرموز | ملف `GEOMETRIC-SYMBOL-CONTRACTS-V1.json` يضم 72 عقداً مستقلاً | DRAFT على مستوى الملف؛ Groups 1–11 تُقرأ حسب حالة كل رمز. حقول Group 12 الدلالية ما زالت UNSPECIFIED، وحالة Semantic/QIR للرموز الستة UNSUPPORTED | لا تُخترع عقود Group 12 من أسماء الرموز أو من دورة المنتج؛ تُعتمد العقود قبل تنفيذ Semantic/QIR |
| Unicode | جداول Unicode 18.0.0 وتطبيع NFC ومعالجة معرفات | لا يثبت التقاط الرموز الهندسية المركبة | توثيق نقاط الترميز واختبارات كل رمز |
| Lexer | يقرأ الصياغة التنفيذية الحالية، ويسجل الرموز الـ72 في `geometric-symbols.js` ويلتقطها كـ`GEOMETRIC_SYMBOL` مع glyph/name/group والموقع؛ يطابق الأطول أولاً للرموز المركبة | دعم الالتقاط الأولي موجود على فرع المراجعة؛ لم تُشغّل الاختبارات بعد | تشغيل اختبارات الرموز على Node.js والتحقق من حدود Unicode على المنصات |
| Parser | يحلل الصياغة التنفيذية الحالية واستدعاءات الرموز الهندسية `GLYPH(args)` والكتل `{...}`؛ Group 11 يدعم استدعاءات الرموز الستة وكتلة EXCEPTION مع RECOVER أخير مباشر | Group 11 syntax/AST path مثبت ضمن التنفيذ؛ لا تعديل على Grammar V1 | الحفاظ على قيود RECOVER البنيوية؛ لا إعادة كتابة Grammar |
| AST | يحتفظ بالعقد النحوية العامة؛ `geometric-ast-adapter.js` يكيّف Group 1 وGroup 10 وGroup 11 إلى الأنواع المتخصصة مع حفظ المصدر والرمز الأصلي | Group 11: WarningStatement/ErrorStatement/ExceptionStatement/RecoverClause/DebugStatement/LogStatement | الحفاظ على adapter غير المدمّر ومعلومات المصدر |
| Semantic Analyzer | يتحقق من Group 1 وGroup 9 وGroup 10، ويطبق Group 11 signatures/context/type checks وEXCEPTION/RECOVER ownership والحقول المسموحة | Group 11 يتحقق من TXT/LOG scalar fields، RECOVER النهائي المباشر، والربط read-only | لا تبتلع أخطاء المضيف أو VM؛ لا تنقيح تلقائي لمحتوى LOG |
| QIR | يدعم `creation_definitions_v2` 2.2 وGroup 9 `IO_CALL` 2.3 وGroup 10 EVENT/TRIGGER metadata 2.4 وGroup 11 QIR 2.5 | Group 11: `DIAGNOSTIC`, `RAISE`, `TRY_PUSH`, `TRY_POP` مع schema/target validation | الحفاظ على توافق الإصدارات السابقة وعدم ترقية برنامج لا يستخدم Group 11 |
| VM | تنفذ QIR التشغيلي الحالي، بما فيه Group 9 I/O وGroup 10 function calls/dispatch وGroup 11 diagnostics/exception recovery | Group 11 يتعافى فقط من QXLanguageError عبر أقرب handler؛ أخطاء VM/host لا تُلتقط | الحفاظ على فصل language errors عن invariant/host errors |
| Web Backend | يولد مخرجات ويب من QIR الحالي، ويدعم Groups 9–11 ضمن حدودها؛ كما يشارك في دورة منتج Web عبر lifecycle adapter | دورة المنتج تشمل COMPILE/BUILD/RUN/PACKAGE/VERSION على مستوى orchestration؛ لا تعني تنفيذ رموز Group 12 اللغوية | لا console/network/filesystem/host introspection غير معتمد؛ لا content-based secret redaction claim |
| INTEGRATION | يوجد Integration Broker وعقد طلبات في الشريحة الحالية | لا يعني أن كل CONNECT/API/AUTH وغيرها مدعوم | ربط كل رمز بقدرة فعلية فقط بعد تعريف العقد والصلاحيات |
| الاختبارات | Group 1 focused 8/8 وQIR metadata 5/5؛ Group 10 full suite 633/633؛ Group 11 full qx-core 642/642؛ Group 12 Web full suite 652/652 وWeb lifecycle 1/1، ثم Android full suite 660/660 وbackend 5/5 وlifecycle 3/3، وGradle assembleDebug BUILD SUCCESSFUL | أدلة Group 12 مرتبطة بعمل PR #88؛ Node `v24.22.3`، Gradle 9.9.2، AGP 9.5.1. هذه اختبارات بنية المنتج وليست اختبارات قبول للرموز اللغوية الستة | لا تُنسب النتائج إلى HEAD الحالي دون تشغيل جديد؛ لا release signing أو deployment claim |

## 3.1 Group 12 — فصل دورة المنتج عن الرموز اللغوية

- **دورة المنتج Web:** COMPILE → BUILD → RUN → PACKAGE → VERSION؛ دليل التنفيذ في `QX/spec/GROUP-12-WEB-LIFECYCLE-EVIDENCE.md`. سجل PR #88: full qx-core suite 652/652 وWeb lifecycle integration 1/1 على Node.js v24.22.3، مع pre-commit HEAD `ab7bce092708b0c11ae266bd91ec44210e934c47`.
- **دورة المنتج Android:** Android Native Host يولّد Gradle project ويستهلك أصول Web المحلية عبر WebView، مع typed bridge محدود. دليل التنفيذ في `QX/spec/GROUP-12-ANDROID-LIFECYCLE-EVIDENCE.md`. سجل PR #88: backend tests 5/5، lifecycle integration 3/3، full qx-core suite 660/660، وGradle `assembleDebug` ناجح باستخدام Gradle 9.9.2 وAGP 9.5.1؛ تم التحقق من APK Debug وأصوله وتوقيعه.
- **حدود المنتج:** لا Release signing ولا نشر خارجي. DEPLOY خارج دورة المنتج الافتراضية ويتطلب تفويضاً صريحاً.
- **حدود اللغة:** الرموز ⬟ BUILD و⬢⃝ COMPILE و⬣⃝ PACKAGE و⬤ RUN و⬥ DEPLOY و⬦ VERSION معروفة في Registry/Lexer/Parser، لكن حقول عقودها الدلالية ما زالت UNSPECIFIED، وSemantic/QIR = UNSUPPORTED، وVM/Backend = NOT_REACHED وفق سجل العقود ومصفوفة التغطية. لا تُعد دورة المنتج أو أسماء مراحلها تنفيذاً لهذه الرموز.

## 4. فحص هوية Unicode للرموز المركبة

أُجري فحص آلي مباشر على جداول الدستور: 12 مجموعة، في كل مجموعة 6 رموز؛ المجموع 72 رمزاً و72 اسماً وظيفياً فريداً. جميع سلاسل الرموز مميزة، منها 69 رمزاً بنقطة ترميز واحدة و3 رموز مركبة متعددة النقاط، ولم تظهر تصادمات بعد NFC. أظهر فحص grapheme segmentation في بيئة الفحص أن الرموز الـ72 كلها تتكون من عنقود كتابي واحد لكل رمز. الرموز المركبة الثلاثة هي:

| الرمز | تسلسل Unicode | نقاط الترميز |
|---|---|---|
| ⛓️‍💥 | U+26D3 U+FE0F U+200D U+1F4A5 | أربع نقاط ترميز، تسلسل emoji مع variation selector وZWJ |
| ⬢⃝ | U+2B22 U+20DD | نقطتا ترميز، دائرة تجميعية |
| ⬣⃝ | U+2B23 U+20DD | نقطتا ترميز، دائرة تجميعية |

أظهر فحص grapheme segmentation في بيئة الفحص أن كل تسلسل مركب أعلاه يظهر كعنقود كتابي واحد. هذا فحص sanity check وليس بديلاً عن اختبارات رسم الخطوط على Android وWindows والمتصفحات، ولا عن اختبارات Lexer على بيئة Node.js المستهدفة.

## 5. فصل الإصدارات والمسؤوليات

- يظل `QX Core V1 executable slice` وصفاً للشريحة التنفيذية الموجودة، وليس بديلاً عن الدستور الهندسي.
- الدستور الهندسي هو المرجع الوحيد لشكل الرموز الـ72 وأسمائها ووظائفها المعتمدة.
- صيغة `DOMAIN.COMMAND(values)` في المحرك الحالي توصف بأنها صياغة الشريحة التنفيذية الحالية فقط؛ لا تُعرض باعتبارها الصياغة النهائية للأبجدية الهندسية.
- لا يُكسر QIR أو VM أو Web Backend الحالي لمجرد بدء دعم الأبجدية الهندسية. يجب الحفاظ على التوافق الخلفي، أو تقديم إصدار/مسار جديد موثق مع اختبارات مقارنة.
- لا يجوز اعتبار أسماء الرموز الإنجليزية أو الأوامر الحالية بديلاً عن الرمز الهندسي نفسه.

## 6. بوابات التكامل الإلزامية

لا يعتبر أي رمز مدعوماً تنفيذياً حتى يجتاز السلسلة التالية:

1. **Unicode identity:** نقاط الترميز الدقيقة، التسلسل المركب، التطبيع، حدود الرمز، وعرضه على المنصات المستهدفة.
2. **Lexical contract:** أن يصدر Lexer نوع token ثابتاً ومميزاً دون التباس مع رموز أخرى.
3. **Grammar contract:** قواعد موضع الرمز، القيم والمعاملات، الكتل، الفواصل، وإنهاء التعليمات.
4. **AST contract:** عقد بنية AST ومواقع المصدر.
5. **Semantic contract:** الأنواع والنطاقات والاعتماديات والآثار الجانبية والصلاحيات.
6. **QIR contract:** تحويل حتمي يحافظ على المعنى ومعلومات المصدر.
7. **Runtime/backend contract:** سلوك VM وWeb Backend متطابق ضمن حدود القدرة المعلنة.
8. **Acceptance tests:** اختبارات قبول ورفض وحدود وأمان وتوافق وانحدار.

فشل أي بوابة يعني أن الرمز غير مكتمل التنفيذ، حتى لو كان معروفاً لدى Lexer أو مسجلاً في جدول.

## 7. قرارات محمية

- لا تغيير على الأشكال الـ72 أو أسمائها أو وظائفها المعتمدة دون موافقة صريحة.
- لا اختراع grammar أو punctuation أو ترتيب أو precedence في هذه الوثيقة.
- لا حذف أو استبدال للمحرك الحالي أو عقوده أو QIR.
- لا ترقية ادعاء حالة التنفيذ دون اختبار قابل لإعادة التشغيل ودليل مرتبط برأس commit محدد.
- لا خلط بين مرجع Mathematics والأبجدية الهندسية لـQX.

## 8. ترتيب العمل وحالة التقدم | Work Order and Current Status

1. اكتمل الجرد الآلي الأولي للرموز والهوية النصية في بيئة الفحص؛ تبقى اختبارات العرض والتقاط الرموز على Android وWindows والمتصفحات وNode.js.
2. استكمال سجل الرموز التنفيذي بهوية داخلية ثابتة والاسم الدستوري وتسلسل Unicode، مع مطابقة آلية للدستور.
3. Grammar V1 معتمدة؛ لا تُعاد مراجعتها ولا تُغيّر دون موافقة صريحة. تقتصر القرارات الجديدة على الدلالات الخاصة بالرموز أو أي تعديل نحوي مقترح.
4. نُفذ جسر AST وعقود Group 1؛ كما نُفذت Groups 9–11 ضمن حدودها الموثقة. وأُضيفت دورة منتج Web/Android للمجموعة 12، دون دعم دلالي لرموزها اللغوية الستة.
5. يحافظ Semantic Analyzer على تحقق Groups 1 و9–11؛ ولا يسمح بمرور أي عقد غير محسوم إلى QIR كقدرة قابلة للتنفيذ. رموز Group 12 ما زالت UNSUPPORTED في Semantic/QIR.
6. يحافظ QIR على إصدارات 2.2–2.5 الخاصة بالمجموعات المثبتة، مع تعليمات Group 9/11 وإصدارات metadata للمجموعات 1 و10؛ ولا توجد حالياً lowering أو تعليمات QIR معتمدة لرموز Group 12.
7. تشغيل اختبارات الوحدة والتكامل والمتصفح وتوثيق النتائج على commit واحد.


## 9. معيار إعلان التوافق

لا يعلن أن QX متكاملة مع الأبجدية الهندسية إلا عند وجود trace قابل للفحص لكل رمز/تركيب مدعوم:

`source glyphs → tokens → AST → semantic result → QIR → VM/Web output`

ويجب أن تتطابق النتيجة مع الوظيفة المعتمدة في الدستور، وأن تتضمن اختبارات إيجابية وسلبية. هذه الوثيقة جرد للتوافق الحالي وخطة بوابات؛ ليست إعلاناً عن اكتمالها.

## 10. لقطة التدقيق الأولية — تاريخية | Historical Initial Audit Snapshot

- أُضيفت ملفات المصدر `geometric-ast-adapter.js` واختباراته، وربطت الوحدة في `index.js` وSemantic Analyzer؛ Commit التنفيذ `fb522b7c5710f286d226eb6b110246727c0ef6cf`، وتصحيح fixtures للاختبار في `f66ccda029338eff586542da35a0ab28bebabc85`.
- فُحصت شجرة المستودع والوثائق الأساسية وسجل الأوامر وملفات Lexer/Parser وQIR/VM/Web Backend وملفات سير CI ذات الصلة.
- فُحصت جداول الرموز الـ72 مباشرة من الدستور آلياً في بيئة JavaScript؛ لا يغني ذلك عن تشغيل اختبارات المحرك.
- أُضيف `.github/workflows/geometric-language-validation.yml` لتشغيل `npm test` على فرع العمل عند تغييرات المحرك أو مواصفات اللغة؛ لم تظهر أي Workflow Runs جديدة لهذا الفرع بعد Commit التنفيذ، كما أن combined status للـCommit `f66ccda029338eff586542da35a0ab28bebabc85` لا يعرض checks.
- لم يُشغّل `npm test` محلياً؛ تعذر استنساخ المستودع في بيئة التنفيذ بسبب فشل DNS للوصول إلى `github.com`. لا توجد نتيجة اختبار جديدة يمكن نسبتها إلى HEAD الحالي.
- أُجري فحص smoke محدود باستخدام المصدر الفعلي الذي جُلب من Commit `f66ccda029338eff586542da35a0ab28bebabc85` داخل بيئة JavaScript V8: نجحت تحويلات الأنواع الستة، والحفاظ على AST الأصلي، ورفض Semantic Analyzer للعقود غير المحسومة. كما اجتاز ملف الاختبار فحص parsing syntax. هذا لا يشغّل ملف الاختبارات ولا يحل محل `npm test`.
- **ملاحظة تاريخية:** هذا القسم يسجل لقطة التدقيق الأولى قبل مصالحة Groups 1 و7–11. عبارات عدم تشغيل الاختبارات وغياب checks فيه تصف ذلك التوقيت فقط، ولا تصف الحالة اللاحقة للمجموعات التي أُغلقت في الأقسام التالية.


## 11. Group 1 reconciliation — 2026-11-30

- **Symbols:** ⬡ ORIGIN, ⬢ FORM, ◈ CORE, ⬣ SEED, ⬠ ROOT, ⟐ IDENTITY. Constitutional glyphs and Unicode sequences remain unchanged.
- **Semantic source:** `engine/qx-core/src/creation-definitions.js` validates the module declaration, direct-child placement, shared declaration namespace, FORM field schema, CORE→FORM and SEED→CORE references, exactly one ROOT→SEED, and immutable unique IDENTITY assignments. `semantic-analyzer.js` consumes these declarations as compile-time definitions.
- **QIR:** `creation_definitions_v2` schema `2.2` is emitted deterministically and validated for QIR versions `2.2`–`2.4`. Existing QIR tests cover metadata lowering, deterministic ordering, serialization, invalid metadata rejection, and absence of Group 1 runtime instructions.
- **Runtime boundary:** Group 1 is compile-time only. VM and Web Backend runtime execution are intentionally not designed or claimed.
- **Commits:** focused test expansion `78ef77289b01871890e2d320ef8a14616ab757e9`; contract reconciliation `27a12bd97d815ea6281b52be177282f97f5cbacf`; coverage matrix reconciliation `b48404d662d56fc36f81c0c26b8f9b26931acc58`.
- **Verification (reconciled 2026-12-01):** `node --test test/creation-definitions.test.js` passed `8/8`, and the QIR metadata integration tests passed `5/5`, as recorded in the contract JSON at tested commit `5d773ebe768803ebf7dc0e3cdb1a975c70f6dd9f`, using Termux with Node.js `v24.22.3`. The historical full `npm test` result was `633/633` on source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`. The earlier checkpoint based on `856e4dac...` and correction `56af062...` is historical and superseded by these later recorded results. No GitHub CI success or fresh run on current `main` is claimed. Group 1 is **IMPLEMENTED — VERIFIED** for its compile-time Semantic/QIR metadata contract only; VM/Web runtime remains intentionally not designed.

## Group 7–8 Contract Reconciliation — 2026-11-30

- Reconciled all 12 Group 7 and Group 8 symbol contract records with the existing semantic analyzers and QIR metadata validators.
- Group 7 remains workspace-local declarative metadata; no network access, external I/O, or automatic import resolution.
- Group 8 remains declarative security metadata; no authentication, encryption, or access enforcement.
- Both groups emit QIR 2.2 metadata and do not generate runtime instructions beyond the initializer RETURN.
- VM and backend runtime execution remain outside the approved scope.
- Group 7 focused evidence: parser/Group 7 tests 15/15; `node --test test/group-7-integration-definitions.test.js` 11/11; historical full qx-core suite 569/569 (duration 9035.86884 ms). The full-suite output omitted tested SHA and Node.js version.
- Group 8 focused evidence: `node --test test/group-8-security-definitions.test.js` 8/8; geometric AST adapter tests 18/18; historical full qx-core suite 569/569 (duration 9035.86884 ms). The full-suite output omitted tested SHA and Node.js version.
- Group 8 remains closed for AST recognition, semantic validation, QIR 2.2 descriptive metadata, and malformed-metadata rejection only; no authentication, authorization enforcement, encryption, or runtime data validation.
- Result: PASS within the metadata-only boundaries; no runtime behavior is inferred. No new test run is claimed by this documentation update.


## Group 9 — Input & Output Reconciliation — 2026-12-01

- **Symbols:** ⊞ INPUT, ⊟ OUTPUT, ⊠ READ, ⊡ WRITE, ⊢ DISPLAY, ⊣ RECEIVE. Glyph identities and Unicode sequences are unchanged.
- **Contract:** `QX/spec/GEOMETRIC-GROUP-9-INPUT-OUTPUT-IMPLEMENTATION.md` defines the six statement-only signatures, target mutability/type rules, and explicit host boundary. Bodies and alternate branches are rejected.
- **AST/Semantic:** the generic `GeometricStatement` and source metadata are preserved; a specialized AST node is not required. Semantic validation is operation-specific and checks mutable DATA/COLLECTION targets and exact host-returned types.
- **QIR:** dedicated validated `IO_CALL` instructions begin at QIR 2.3; operation-specific operand schemas are validated. Existing QIR versions for programs not using Group 9 remain unchanged.
- **VM:** optional `ioHost` supports `input`, `read`, `write`, and `receive`. The synchronous runner rejects Promise-returning I/O with `QX_VM_ASYNC_REQUIRED`; the asynchronous runner awaits it. Missing methods fail closed. No direct process stdin, operating-system file access, or network connections are added.
- **Web:** INPUT renders a matching browser control; OUTPUT and DISPLAY use output channels and safe `textContent`; READ/WRITE use a run-scoped in-memory store. Static browser builds reject RECEIVE without a trusted receive host; no cookies, persistent browser storage, files, or network are used.
- **Verification evidence:** owner-supplied full `qx-core` suite 568/568 passed, duration 10075.463185 ms, recorded in the Group 9 implementation contract. The supplied output omitted tested commit SHA, exact command, and Node.js version; no new run or CI success is claimed by this reconciliation.
- **Disposition:** IMPLEMENTED — VERIFIED within the documented host capability boundary; not unrestricted system or network I/O.


## Group 10 — Calls & Components Reconciliation — 2026-12-01

- **Symbols:** ⌘ CALL, ⌬ MODULE, ⌭ COMPONENT, ⌮ FUNCTION, ⌯ EVENT, ⌰ TRIGGER. Glyph and Unicode identities remain unchanged.
- **AST/Semantic:** CALL adapts to `CallExpression`; FUNCTION to `FunctionDeclaration`; MODULE to `ModuleDeclaration`; COMPONENT to `GeometricComponentDeclaration`; EVENT to `GeometricEventDeclaration`; TRIGGER to `GeometricTriggerDeclaration`. The adapter preserves original glyph/source metadata and does not mutate the parser AST. All six have operation-specific semantic validation.
- **CALL/FUNCTION:** same-module static typed calls and function bodies use existing QIR function/call representation and execute in VM/Web with bounded call depth and instruction budget. Direct and mutual recursion, dynamic dispatch, named/spread arguments, and cross-module resolution are rejected.
- **MODULE:** optional one-per-source-module Identifier; metadata is retained in semantic analysis only and is not lowered into QIR. It does not load files, resolve imports/exports, or enable cross-module calls; ORIGIN remains separate.
- **COMPONENT:** exact read-only registry resolution by `(componentType, pinnedVersion, registryRelease)`; immutable identity/schema digest is semantic-analysis metadata only and is not lowered into QIR. No registry mutation, UI instantiation, DOM rendering, or lifecycle changes.
- **EVENT:** typed module-local payload schema in `event_metadata_v1` under QIR 2.4. Declaration alone creates no source, handler, dispatch, subscription, or listener.
- **TRIGGER:** `trigger_metadata_v1` in QIR 2.4 binds one same-module EVENT to one same-module geometric FUNCTION. Only explicit trusted-host synchronous dispatch is available through `host.qxRuntime.dispatchEvent`; payload shape/types are exact and bounded, with cycle/accessor/re-entrancy and execution-limit checks. No autonomous listener, timer, queue, polling, or background task is created.
- **Verification:** owner-supplied full qx-core suite 633/633 at source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`, Termux on Android, Node.js `v24.22.3`, command `cd engine/qx-core && npm test`, duration `10951.135146 ms`. The run discovered five Group 10 test files. No separate focused-only result or GitHub Actions success is claimed; this is historical evidence, not a new run on current `main`.
- **Disposition:** IMPLEMENTED — VERIFIED within each symbol's stated execution/metadata boundary; no cross-module loader, unrestricted host capability, or autonomous event source.


## 12. Group 11 — Errors & Diagnostics Reconciliation — 2026-12-01

- **Symbols:** ⚠ WARNING، ⛔ ERROR، ⛑ RECOVER، ⛒ DEBUG، ⛓️‍💥 EXCEPTION، ⛕ LOG. Glyph/Unicode identities remain unchanged; EXCEPTION retains the four-code-point sequence `U+26D3 U+FE0F U+200D U+1F4A5`.
- **AST/Semantic:** non-mutating AST adapter maps the six symbols to specialized nodes and preserves source metadata. Semantic validation enforces TXT signatures, LOG scalar RECORD values and unique field names, one final direct RECOVER clause, and the restricted RECOVER record fields (`code`, `message`, `location`; nested location `line`, `column`, `offset`).
- **QIR:** Group 11 selects QIR 2.5 and uses `DIAGNOSTIC` for WARNING/DEBUG/LOG, `RAISE` for ERROR, and `TRY_PUSH`/`TRY_POP` for EXCEPTION/RECOVER. Validators check version, operands, handler targets, and recovery-field access.
- **VM/Web:** only language-originated QX errors are caught; VM invariant failures and host exceptions bypass RECOVER. Browser diagnostics use safe `textContent`; DEBUG is gated by `window.__QX_DEBUG_ENABLED__`.
- **LOG security boundary:** arbitrary objects are not serialized and no external sink is implicit, but string contents are not inspected or redacted automatically; callers must not pass secrets or sensitive values.
- **Verification:** full qx-core suite 642/642 at source commit `327950fb5fecb3f0e194a3fe0b011b75e28185cd`, Termux/Android, Node.js `v24.22.3`, duration `10626.156262 ms`. No separate focused-only result, GitHub Actions success, or fresh run on current `main` is claimed.
- **Merge:** PR #87 merged to `main` using Merge; merge commit `0506f32a198c63e569a2c4e3bd6baf0c0358a946`.
- **Disposition:** IMPLEMENTED — VERIFIED — MERGED within the stated diagnostic and exception boundaries.
