# مصفوفة التوافق والتكامل للغة QX
# QX Geometric Language Compatibility & Integration Matrix

**الحالة | Status:** Groups 1 و9 و10 موثقة وفق حدودها المنفذة: Group 1 compile-time/QIR metadata؛ Group 9 I/O ضمن host capabilities محدودة؛ Group 10 CALL/FUNCTION تنفيذ وMODULE/COMPONENT/EVENT metadata وTRIGGER trusted-host dispatch. هذا الملف يحدد حدود التوافق، وتُقرأ حالة كل رمز من الخطة الرئيسية ومصفوفة التغطية.
**الفرع | Branch:** `audit/geometric-language-alignment`
**المرجع الأعلى للأبجدية | Canonical vocabulary:** `الدستور الهندسي للغة QX — QX Geometric Language Specification.md`

## 1. الغرض

تحدد هذه الوثيقة العلاقة بين الأبجدية الهندسية المعتمدة للغة QX وبين نواة المحرك الموجودة حالياً. تمنع الخلط بين اعتماد الرموز تصميمياً وبين دعمها فعلياً في سلسلة التنفيذ.

## 2. الخلاصة التنفيذية

يوجد في المستودع مساران يجب عدم دمجهما اصطلاحياً:

1. **الأبجدية الهندسية المعتمدة:** 12 مجموعة و72 رمزاً؛ الأشكال والأسماء والوظائف الواردة في الدستور معتمدة.
2. **شريحة المحرك القابلة للتنفيذ حالياً:** تشمل الصياغة التنفيذية الحالية مثل `DATA.CREATE` و`UI.SHOW`، إضافة إلى Group 1 كتصريحات compile-time وQIR 2.2 metadata، وGroup 9 كـI/O ضمن host capabilities محدودة، وGroup 10 حيث CALL/FUNCTION تنفذان عبر QIR/VM/Web، وMODULE/COMPONENT/EVENT تبقى metadata-only، وTRIGGER يتيح dispatch متزامناً وصريحاً عبر trusted host. بقية الرموز لها حالات متفاوتة حسب سجل العقود؛ لا يجوز تعميم دعم رمز على بقية الأبجدية أو وصف metadata بأنه Runtime.

Grammar V1 معتمدة وموجودة في Parser، وتنتج العقد النحوية العامة `GeometricStatement` و`GeometricCallExpression`. جسر AST غير مدمّر يحافظ على المصدر ويكيّف Group 1 declarations، وGroup 10 CALL/FUNCTION/MODULE/COMPONENT/EVENT/TRIGGER وفق عقودها. يطبق Semantic Analyzer تحقق Group 1 compile-time، وGroup 9 I/O، وGroup 10 function/call typing وdeclaration metadata وevent/trigger binding. QIR يدعم metadata 2.2 للمجموعة الأولى، وIO_CALL 2.3 للمجموعة التاسعة، وEVENT/TRIGGER metadata 2.4 للمجموعة العاشرة. CALL/FUNCTION لهما مسار VM/Web؛ MODULE/COMPONENT metadata فقط، وEVENT لا ينشئ مصدراً تلقائياً، وTRIGGER يتطلب dispatch صريحاً من trusted host. لا يجوز تعميم دعم رمز على بقية الأبجدية.

## 3. مصفوفة الطبقات

| الطبقة | الوضع الموجود | التوافق مع الأبجدية الهندسية | الإجراء المطلوب |
|---|---|---|---|
| سجل الرموز | 72 رمزاً في الدستور وسجل مركزي في `geometric-symbols.js` | مطابق في الفحص الساكن: 72/72، و12 مجموعة × 6 | توحيد الهوية الدستورية والداخلية وتسلسل Unicode في السجل التنفيذي |
| عقود الرموز | ملف `GEOMETRIC-SYMBOL-CONTRACTS-V1.json` يضم 72 عقداً مستقلاً | DRAFT على مستوى الملف؛ عقود Groups 1–10 تُقرأ حسب حالة كل رمز، وGroups 9 و10 تمت مواءمة سجلاتها مع عقود التنفيذ والأدلة | استكمال الحقول غير المحسومة فقط؛ لا تعميم حالة مجموعة على أخرى |
| Unicode | جداول Unicode 18.0.0 وتطبيع NFC ومعالجة معرفات | لا يثبت التقاط الرموز الهندسية المركبة | توثيق نقاط الترميز واختبارات كل رمز |
| Lexer | يقرأ الصياغة التنفيذية الحالية، ويسجل الرموز الـ72 في `geometric-symbols.js` ويلتقطها كـ`GEOMETRIC_SYMBOL` مع glyph/name/group والموقع؛ يطابق الأطول أولاً للرموز المركبة | دعم الالتقاط الأولي موجود على فرع المراجعة؛ لم تُشغّل الاختبارات بعد | تشغيل اختبارات الرموز على Node.js والتحقق من حدود Unicode على المنصات |
| Parser | يحلل الصياغة التنفيذية الحالية، واستدعاءات الرموز الهندسية `GLYPH(args)` والكتل `{...}` والاستدعاءات المتداخلة؛ يربط ELSE_IF/ELSE بعقدة IF | توجد Grammar V1 baseline وعقد AST عامة؛ لا توجد بعد قيود دلالية خاصة بكل رمز | اختبارات القواعد، ثم إضافة قيود التركيبات الصحيحة والخاطئة لكل مجموعة |
| AST | يحتفظ بالعقد النحوية العامة؛ ويضيف `geometric-ast-adapter.js` mapping غير مدمّر للرموز الستة الأولى إلى أنواعها المتخصصة | Group 1 AST mapping منفذ؛ Semantic يستهلك التصريحات بعد التحقق ويولّد metadata V2 عبر QIR؛ لا Runtime lowering | استكمال mapping والعقود للمجموعات الأخرى دون افتراض دلالات غير معتمدة |
| Semantic Analyzer | يتحقق من الشريحة التقليدية، وGroup 1 عبر `analyzeCreationDefinitions`، وGroup 9 I/O، وGroup 10 function/call typing وMODULE/COMPONENT/EVENT/TRIGGER declarations | Group 1 compile-time؛ Group 9 عمليات I/O ضمن host capability؛ Group 10 CALL/FUNCTION typing، وMODULE/COMPONENT/EVENT metadata، وTRIGGER same-module binding | الحفاظ على حدود كل مجموعة؛ لا صلاحيات host ضمنية ولا cross-module resolution |
| QIR | تمثيل وسيط منفذ ومتحقق؛ يدعم `creation_definitions_v2` 2.2 وGroup 9 `IO_CALL` 2.3 وGroup 10 EVENT/TRIGGER metadata v1 في QIR 2.4 | Group 1 compile-time metadata؛ Group 9 I/O operands؛ Group 10 existing function/call lowering وversioned `event_metadata_v1`/`trigger_metadata_v1` مع validator | الحفاظ على التوافق الخلفي وإصدارات QIR لكل مجموعة؛ لا تضف opcode أو تعيد تفسير إصدار سابق |
| VM | تنفذ تعليمات QIR التشغيلية الحالية، بما فيها Group 9 I/O وGroup 10 function calls و`dispatchEvent` الصريح | Group 1 لا يتطلب VM؛ Group 9 يستخدم ioHost؛ Group 10 FUNCTION/CALL تنفيذ محدود، وMODULE/COMPONENT/EVENT declarations فقط، وTRIGGER dispatch متزامن bounded | حافظ على التفويض الصريح وحدود host؛ لا module loader أو autonomous event source |
| Web Backend | يولد مخرجات ويب من QIR الحالي، ويدعم Group 9 I/O المحدود وGroup 10 FUNCTION/CALL و`host.qxRuntime.dispatchEvent` | Group 1 metadata فقط؛ Group 9 بلا ملفات أو تخزين دائم أو شبكة؛ Group 10 MODULE/COMPONENT metadata فقط، وEVENT بلا listeners تلقائية، وTRIGGER عبر trusted host dispatch | حافظ على حدود كل مجموعة ولا توسّع صلاحيات host أو lifecycle |
| INTEGRATION | يوجد Integration Broker وعقد طلبات في الشريحة الحالية | لا يعني أن كل CONNECT/API/AUTH وغيرها مدعوم | ربط كل رمز بقدرة فعلية فقط بعد تعريف العقد والصلاحيات |
| الاختبارات | اختبارات Group 1 وملفات Group 9/10 ضمن `engine/qx-core/test/` | Group 1 focused 8/8 وQIR metadata 5/5؛ Group 10 full qx-core 633/633 على source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`، Termux Node `v24.22.3`، duration `10951.135146 ms`، وتشمل خمسة ملفات Group 10. دليل تاريخي محلي، لا GitHub CI claim ولا تشغيل جديد على main | لا تخلط full-suite بالدليل focused-only؛ حافظ على حدود metadata-only وhost dispatch |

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

## 8. ترتيب العمل المقترح

1. اكتمل الجرد الآلي الأولي للرموز والهوية النصية في بيئة الفحص؛ تبقى اختبارات العرض والتقاط الرموز على Android وWindows والمتصفحات وNode.js.
2. استكمال سجل الرموز التنفيذي بهوية داخلية ثابتة والاسم الدستوري وتسلسل Unicode، مع مطابقة آلية للدستور.
3. Grammar V1 معتمدة؛ لا تُعاد مراجعتها ولا تُغيّر دون موافقة صريحة. تقتصر القرارات الجديدة على الدلالات الخاصة بالرموز أو أي تعديل نحوي مقترح.
4. نُفذ جسر AST للمجموعة الأولى، كما نُفذت عقودها الدلالية compile-time وQIR metadata V2؛ تبقى المجموعات الأخرى حسب حالات عقودها.
5. يحلل Semantic Analyzer تصريحات Group 1 ويمنع أي رمز آخر غير محسوم من المرور إلى QIR.
6. يحافظ QIR على metadata schema 2.2 للمجموعة الأولى دون تعليمات VM/Web Runtime؛ وتُربط المجموعات الأخرى فقط بعقود متوافقة مثبتة.
7. تشغيل اختبارات الوحدة والتكامل والمتصفح وتوثيق النتائج على commit واحد.


## 9. معيار إعلان التوافق

لا يعلن أن QX متكاملة مع الأبجدية الهندسية إلا عند وجود trace قابل للفحص لكل رمز/تركيب مدعوم:

`source glyphs → tokens → AST → semantic result → QIR → VM/Web output`

ويجب أن تتطابق النتيجة مع الوظيفة المعتمدة في الدستور، وأن تتضمن اختبارات إيجابية وسلبية. هذه الوثيقة جرد للتوافق الحالي وخطة بوابات؛ ليست إعلاناً عن اكتمالها.

## 10. حالة التحقق في هذه المراجعة

- أُضيفت ملفات المصدر `geometric-ast-adapter.js` واختباراته، وربطت الوحدة في `index.js` وSemantic Analyzer؛ Commit التنفيذ `fb522b7c5710f286d226eb6b110246727c0ef6cf`، وتصحيح fixtures للاختبار في `f66ccda029338eff586542da35a0ab28bebabc85`.
- فُحصت شجرة المستودع والوثائق الأساسية وسجل الأوامر وملفات Lexer/Parser وQIR/VM/Web Backend وملفات سير CI ذات الصلة.
- فُحصت جداول الرموز الـ72 مباشرة من الدستور آلياً في بيئة JavaScript؛ لا يغني ذلك عن تشغيل اختبارات المحرك.
- أُضيف `.github/workflows/geometric-language-validation.yml` لتشغيل `npm test` على فرع العمل عند تغييرات المحرك أو مواصفات اللغة؛ لم تظهر أي Workflow Runs جديدة لهذا الفرع بعد Commit التنفيذ، كما أن combined status للـCommit `f66ccda029338eff586542da35a0ab28bebabc85` لا يعرض checks.
- لم يُشغّل `npm test` محلياً؛ تعذر استنساخ المستودع في بيئة التنفيذ بسبب فشل DNS للوصول إلى `github.com`. لا توجد نتيجة اختبار جديدة يمكن نسبتها إلى HEAD الحالي.
- أُجري فحص smoke محدود باستخدام المصدر الفعلي الذي جُلب من Commit `f66ccda029338eff586542da35a0ab28bebabc85` داخل بيئة JavaScript V8: نجحت تحويلات الأنواع الستة، والحفاظ على AST الأصلي، ورفض Semantic Analyzer للعقود غير المحسومة. كما اجتاز ملف الاختبار فحص parsing syntax. هذا لا يشغّل ملف الاختبارات ولا يحل محل `npm test`.
- **ملاحظة تاريخية قبل مصالحة Group 1:** في تلك اللقطة لم يُشغّل `npm test` ولم تظهر Workflow Runs أو checks. هذه الملاحظة لا تصف الحالة اللاحقة؛ راجع نتائج Termux المثبتة في القسم 11 أدناه.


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
