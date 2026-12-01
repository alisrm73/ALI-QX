# Group 6 — Loops & Flow Control V1 Design

**Date:** 2026-11-29  
**Repository:** `alisrm73/ALI-QX`  
**Working branch:** `audit/geometric-language-alignment`  
**Status:** Owner-approved V1; implementation CLOSED — PASS; focused Group 6 verification 15/15. Tested commit SHA not captured.
**Scope:** Group 6 symbols only: `⟳ LOOP`, `⟲ REPEAT`, `⤴ BREAK`, `⤵ CONTINUE`, `⤷ RETURN`, `⤶ EXIT`.

## 1. Intent

Define and implement predictable loop and control-transfer semantics for the six Group 6 geometric symbols. The implementation must preserve existing QX language behavior, reuse the current control-flow graph and runtime machinery wherever possible, and distinguish loop exit, loop continuation, process completion, function return, and whole-program termination.

## 2. Existing implementation facts

- The canonical symbol registry in `engine/qx-core/src/geometric-symbols.js` already registers all six glyphs in `LOOPS_FLOW`; the lexer emits generic `GEOMETRIC_SYMBOL` tokens.
- The parser currently preserves these invocations as generic `GeometricStatement` nodes with arguments and an optional block.
- The geometric AST adapter specializes Group 5 condition statements and comparison expressions, and now maps all six Group 6 symbols to dedicated semantic AST nodes while preserving geometric source metadata.
- The language already has traditional `WHILE` and value-bearing `RETURN` statements.
- QIR already supports `BRANCH`, `JUMP`, and `RETURN`; the QIR lowerer already lowers `WHILE` using explicit condition, body, and exit blocks.
- The VM and browser runtime enforce a 100,000-instruction execution budget and support nested function calls.
- The current QIR validator recognizes `BRANCH`, `JUMP`, and `RETURN` as block terminators. There is no whole-program termination opcode.
- `FINISH` is scoped to the nearest enclosing `PROCESS`; it must remain distinct from all Group 6 transfers.

These facts are the compatibility baseline. Traditional `WHILE` and `RETURN` syntax must remain supported.

## 3. Goals

1. Give each Group 6 symbol one explicit V1 semantic contract.
2. Reject malformed argument lists, missing/forbidden bodies, wrong types, and invalid control-transfer contexts during semantic analysis.
3. Lower loop control to existing `BRANCH` and `JUMP` operations.
4. Support nested loops without confusing their break/continue targets with PROCESS or function targets.
5. Allow geometric `RETURN` with either one value or no value for NULL-returning functions.
6. Add a dedicated whole-program termination path for `EXIT`, including calls made from nested functions.
7. Keep VM and browser runtime behavior aligned.
8. Add focused regression coverage and record only test results actually observed.

## 4. Non-goals

- No changes to the semantics of traditional `WHILE` or traditional `RETURN` syntax beyond shared implementation needed for compatibility.
- No labelled break/continue, multi-level loop exits, asynchronous loops, iterator/collection loops, or loop expressions.
- No implicit type conversion for loop conditions or return values.
- No change to `PROCESS` / `FINISH` scope or behavior.
- No change to unrelated symbol groups, `Mathematics/`, `main`, deployment, release, or publishing.

## 5. Approved symbol contracts

### 5.1 `⟳ LOOP(condition) { body }`

- Statement-only.
- Exactly one argument, statically typed `BOOL`.
- A body is required; alternate branches are forbidden.
- The condition is evaluated before the first iteration and again before every subsequent iteration.
- The body executes while the condition evaluates to `TRUE`.
- A false initial condition executes the body zero times.
- `BREAK` exits this nearest loop; `CONTINUE` returns to condition evaluation.

### 5.2 `⟲ REPEAT(count) { body }`

- Statement-only.
- Exactly one argument, statically typed `NUM`.
- A body is required; alternate branches are forbidden.
- At runtime, the count must be a finite, non-negative safe integer. Fractional, negative, non-finite, or unsafe integer values are rejected with a runtime diagnostic.
- The count expression is evaluated exactly once before the first iteration.
- The body executes exactly `count` times; zero executes it zero times.
- The existing VM/browser instruction budget remains the execution safety limit; no separate arbitrary iteration cap is introduced.
- `BREAK` exits this nearest loop; `CONTINUE` advances the repeat counter and begins the next iteration.

### 5.3 `⤴ BREAK()`

- Statement-only; no arguments, body, or alternate.
- Valid only inside a `LOOP` or `REPEAT` body.
- Exits the nearest enclosing loop only.
- Does not exit a PROCESS, function, or program.

### 5.4 `⤵ CONTINUE()`

- Statement-only; no arguments, body, or alternate.
- Valid only inside a `LOOP` or `REPEAT` body.
- Skips the rest of the current iteration and proceeds to the next iteration of the nearest enclosing loop.
- For `LOOP`, the next step is condition evaluation. For `REPEAT`, the repeat counter is advanced before the next condition check.
- Does not affect PROCESS, function, or program scope.

### 5.5 `⤷ RETURN()` and `⤷ RETURN(value)`

- Statement-only; no body or alternate.
- Valid only inside a function.
- Accepts zero or one argument.
- A zero-argument return is valid only when the function's inferred return type is `NULL`.
- A one-argument return participates in normal function return-type inference and must agree with all other return paths.
- A value-returning function must not fall through without a value.
- The existing traditional `RETURN expression` form remains valid and unchanged.

### 5.6 `⤶ EXIT()`

- Statement-only; no arguments, body, or alternate.
- Valid in any executable context, including the module initializer and nested functions.
- Terminates the entire QX program immediately, not merely the current function, PROCESS, or loop.
- It is distinct from `BREAK`, `CONTINUE`, `RETURN`, and `FINISH`.

## 6. AST design

The parser continues to preserve geometric source identity in generic `GeometricStatement` nodes. The non-mutating geometric AST adapter maps valid-shape Group 6 nodes as follows:

| Geometric symbol | Semantic AST |
|---|---|
| LOOP | `WhileStatement` with geometric-origin metadata |
| REPEAT | `RepeatStatement` |
| BREAK | `BreakStatement` |
| CONTINUE | `ContinueStatement` |
| RETURN | `ReturnStatement` (argument may be absent) |
| EXIT | `ExitStatement` |

The adapter must preserve glyph, symbol identity, original arguments, source location, and whether a body was syntactically present, so malformed forms remain diagnosable. Semantic analysis must validate the geometric metadata and source shape before QIR lowering.

## 7. Semantic analysis and diagnostics

Maintain independent nesting counters for loops and PROCESS bodies, plus the existing function context. Nested `IF`, `WHILE`, `LOOP`, `REPEAT`, and `PROCESS` traversal must preserve the correct contexts.

Reserve a non-conflicting Group 6 diagnostic range beginning at `QX3110`, after checking the current diagnostic registry before implementation. At minimum, diagnose:
- LOOP argument count/type, missing body, and forbidden alternate.
- REPEAT argument count/type, missing body, and forbidden alternate.
- REPEAT runtime count violations at execution time.
- BREAK/CONTINUE arguments or bodies and use outside a loop.
- RETURN excess arguments/body, use outside a function, incompatible return types, and missing value on a value-returning path.
- EXIT arguments/body.

No implicit conversions are allowed.

## 8. QIR and runtime design

### 8.1 LOOP

Lower to a condition block, body block, and exit block using existing `BRANCH` and `JUMP`. The loop-control stack entry targets the exit block for BREAK and condition block for CONTINUE.

### 8.2 REPEAT

Evaluate the count once, validate it as a non-negative safe integer, and store it in a compiler-generated local counter. Lower to condition, body, advance, and exit blocks. CONTINUE targets the advance block (not the condition block), ensuring exactly one counter advance per iteration. BREAK targets the exit block. Nested loops push/pop independent target entries.

### 8.3 RETURN

Reuse the existing `RETURN` QIR terminator. For geometric `RETURN()`, emit a valueless `RETURN` terminator; for `RETURN(value)`, lower the value and emit the existing value-bearing terminator. Update semantic and QIR validation to accept valueless returns only for `NULL` functions. Keep traditional RETURN behavior intact.

### 8.4 EXIT and QIR versioning

Add a dedicated terminal opcode `HALT` for whole-program termination. Because this introduces a new QIR opcode, emit QIR version `2.0` whenever the module uses EXIT. Update QIR validation so HALT is a valid terminal instruction only in version 2.0 or later, and ensure the version-2.0 module continues to permit all previously supported QIR 1.x instructions and features.

In the VM and browser runtime, HALT must propagate through nested function calls to the top-level program runner. It must not be interpreted as a normal function return or swallowed by a CALL instruction. The public execution result should report normal program termination and preserve outputs/globals produced before EXIT; no instructions after EXIT may execute.

### 8.5 PROCESS interaction

Extend any AST traversal used by PROCESS/FINISH lowering and global declaration collection to visit LOOP and REPEAT bodies. FINISH inside a loop nested in a PROCESS must still target the nearest PROCESS continuation. BREAK and CONTINUE inside a loop nested in a PROCESS must still target the nearest loop. EXIT must bypass all enclosing control scopes.

## 9. Test strategy

Focused Group 6 cross-layer tests are present. Verify each behavior with RED→GREEN runs and record only executed results.

- Lexer: exact glyph token identity and source locations for all six symbols.
- Parser/AST: generic syntax preservation, valid argument/body forms, malformed syntax, and specialized AST metadata.
- Semantic analyzer: valid/invalid contexts, BOOL LOOP condition, REPEAT NUM input, invalid repeat count handling, nested loop contexts, function-only RETURN, NULL-only valueless RETURN, and EXIT validity.
- QIR: CFG structure, correct BREAK/CONTINUE targets for nested LOOP/REPEAT, REPEAT count evaluated once, valueless RETURN validation, and HALT/version-2.0 validation.
- VM: zero/one/multiple repeat counts, LOOP false initially, nested loops, BREAK, CONTINUE, early RETURN, valueless RETURN, EXIT at top level and from nested calls, and no execution after EXIT.
- Browser runtime: parity for all runtime-visible behaviors, including nested-call EXIT propagation.
- Regression: focused suites for Groups 1–5 and existing QX parser, QIR, VM, and web backend behavior.

The exact test commands and observed results must be recorded with the tested commit SHA and Node.js version. A focused pass is not a full-suite pass. Browser runtime harness tests are not external production-browser or deployment tests.

## 10. Implementation boundaries and release controls

- Work only in `alisrm73/ALI-QX` on `audit/geometric-language-alignment`.
- Preserve all existing changes and commits.
- Do not modify `Mathematics/`, unrelated groups, or other repositories.
- Do not merge to `main`, publish, deploy, or release.
- Commit each coherent verified implementation/documentation success independently.
- If local test execution is unavailable through the connected GitHub workflow, do not claim tests passed. Provide the exact Termux command and commit SHA for the owner to run, then record the result only after receiving actual output.

## 11. Approaches considered

1. **Lower LOOP/REPEAT/BREAK/CONTINUE through existing CFG operations; add HALT only for EXIT (recommended and selected).** Reuses the established QIR control-flow model and keeps the new opcode surface minimal. The cost is a QIR 2.0 compatibility pass through validators and both runtimes.
2. **Add dedicated opcodes for every Group 6 construct.** Rejected because it duplicates control-flow behavior already represented by BRANCH/JUMP/RETURN and expands VM/backend compatibility burden.
3. **Implement EXIT as a special RETURN value or exception-shaped ordinary result.** Rejected because it conflates program termination with function return and risks resuming execution after a nested call.

## 12. Owner decisions and implementation calls

**Owner-approved on 2026-11-29:** the six symbol contracts and their scopes described in Section 5, including conditional LOOP, counted REPEAT, nearest-loop BREAK/CONTINUE, optional geometric RETURN only for NULL-returning functions, and whole-program EXIT.

**Implementation calls proposed here for owner review:**
- Use a compiler-generated local counter for REPEAT and the existing VM instruction budget as the execution bound.
- Add QIR 2.0 with a HALT terminal opcode for EXIT.
- Propagate HALT through nested CALL frames to the program runner.
- Preserve the traditional WHILE and RETURN syntax.
- Use diagnostic IDs from the QX3110 range only after confirming no collision.

**Owner approval recorded (2026-11-29):** The owner approved this design document and the six Group 6 V1 contracts. The approval gate is satisfied; source implementation and tests may proceed within the scope and release controls above.


## 11. فحص التنفيذ وإضافة اختبارات أولية — 2026-11-29

أظهر الفحص المحدد للمصدر أن مسارات التنفيذ التي كانت موصوفة سابقاً بأنها لم تبدأ موجودة بالفعل في الفرع، ولذلك لم نعد كتابة هذه المسارات أو نستبدلها:

- AST adaptation: `engine/qx-core/src/geometric-ast-adapter.js` — blob SHA `6ff8834ba57ccde52575727837fc76fed4bb0eb6`.
- Semantic validation: `engine/qx-core/src/semantic-analyzer.js` — blob SHA `1f31087bf4822b7e9d9d7685f9dcb8fd792c5ad3`.
- QIR lowering and validation: `engine/qx-core/src/qir.js` — blob SHA `37faaf932df35b2c76fb49410850c00ad37eb66f`.
- VM: `engine/qx-core/src/vm.js` — blob SHA `e3aa008b9332fb740ad36aa72021853101748fae`.
- Browser runtime: `engine/qx-core/src/web-backend.js` — blob SHA `49e70af9ff1c0c4418d17f0b164c4c3d679e1124`.

أضيف ملف الاختبارات المركّز:
`engine/qx-core/test/group-6-loops-flow.test.js`

ويغطي AST metadata، التحقق الدلالي، LOOP، REPEAT count snapshot وzero iterations، رفض العدّادات غير الصالحة وقت التشغيل، BREAK/CONTINUE في الحلقات المتداخلة، RETURN بالقيمة وبدونها، رفض مسارات RETURN المختلطة، EXIT من دالة متداخلة، وتنفيذ Browser Runtime.

- Commit إضافة الاختبارات: `213a2875aec24ededcca0ac6cf9f3a73f4f98b90`.
- Commit تصحيح fixture: `97007a9da5bfdda534ab57331c8b6bba3b3f68fa`.
- Commit توثيق حالة المصدر في سجل العقود: `3d2a8339668133a6e4824b46f42da2f6d7b87e34`.

**حالة التحقق:** لم يُشغّل ملف الاختبارات بعد. لا توجد نتيجة PASS أو عدد اختبارات ناجحة أو testedCommit معتمد للمجموعة السادسة حتى الآن. حالات التنفيذ في سجل العقود تعني أن المسارات موجودة في المصدر، لكنها تنتظر التحقق بالتشغيل. لا يُعلن إغلاق المجموعة السادسة قبل استلام نتيجة تشغيل فعلية على Node.js.


## 13. تحديث نقطة التنفيذ — 2026-11-29

تم توسيع ملف الاختبارات المركّز بثلاثة اختبارات إضافية:
- FINISH داخل LOOP متداخل داخل PROCESS، للتأكد من بقاء FINISH موجهاً إلى أقرب PROCESS.
- EXIT يحافظ على globals والمخرجات السابقة ويمنع تنفيذ التعليمات اللاحقة.
- مدقّق QIR يرفض REPEAT_INIT وHALT عند خفض إصدار الوحدة إلى 1.9، ويشترط QIR 2.0.

Commit إضافة هذه الاختبارات: 346d18e1c0ac85a0012947c9b601e92376a61c06.

تم فحص GitHub Actions بعد الـCommit:
- workflow الموجود: .github/workflows/group6-validation.yml ويحدد Node.js 24.22.3 ويشغّل npm ci ثم npm test.
- استعلام تشغيلات Actions للفرع لم يُظهر أي تشغيل، كما لم تظهر check-runs لهذا الـCommit.
- لم تُشغّل اختبارات المشروع محلياً في هذه الجلسة؛ فحص إصدار Node وحده لا يُعد اختباراً.

الحالة: مسارات التنفيذ والاختبارات موجودة في المصدر، لكن التحقق بالتشغيل ما زال معلقاً. لا توجد نتيجة PASS أو testedCommit معتمد للمجموعة السادسة. يلزم تشغيل الاختبارات على Termux أو توفير تشغيل CI فعلي قبل ترقية الحالات أو إعلان الإغلاق.


## 14. معالجة إخفاق fixtures — 2026-11-29

أرسل المالك مخرجات تشغيل Termux أظهرت فشل اختبارين من الاختبارات المضافة في commit 346d18e1c0ac85a0012947c9b601e92376a61c06. التتبع حدد فشل إنشاء QIR داخل fixtures: اختبار EXIT كان يعلن متغيراً بعد EXIT، واختبار إصدار QIR كان يبني REPEAT بوسيط ثابت دون متغير عدّاد معلن، ما أنتج أخطاء QIR_E_GLOBAL_SCHEMA / QIR_E_DECLARE قبل assertions المقصودة.

تم تعديل fixtures فقط في commit 836164edf0af851fc6c28c609df725ffca86114f:
- اختبار EXIT يحتفظ بإعلان global قبل EXIT ويختبر عدم ظهور UI output اللاحق، دون إعلان global غير قابل للوصول بعد EXIT.
- اختبار REPEAT_INIT يستخدم متغير NUM معلناً ويختبر رفض إصدار 1.9.
- اختبار HALT يستخدم global معلناً قبل EXIT ويختبر رفض إصدار 1.9.

لم تُشغّل الاختبارات بعد هذا التصحيح. الحالة لا تزال PENDING_VERIFICATION، ولا يوجد ادعاء نجاح أو تغيير testedCommit.


## 15. معالجة إخفاقات تشغيل Termux اللاحقة — 2026-11-29

أرسل المالك إخفاقات إضافية بعد commit 836164edf0af851fc6c28c609df725ffca86114f:
1. اختبار Browser EXIT كان يقارن جميع أبناء qx-output مع مصفوفة فارغة، بينما runtime يضيف عقدة qx-meta لتقرير عدد التعليمات المنفذة. تم تضييق assertion ليتحقق من عدم وجود عناصر qx-value فقط، مع السماح بعقد metadata التشغيلية.
2. اختبارات QIR 2.0 كانت تفشل قبل اختبار version gate لأن ModuleLowerer لا يضيف حقل mutable إلى globals وDECLARE ما لم يكن usesImmutable مفعلاً. لكن validator يشترط mutable في إصدارات QIR من 1.5 حتى 2.0. تم توسيع اكتشاف usesImmutable ليشمل REPEAT وEXIT، بما يضمن schema متسقاً عند إصدار QIR 2.0.

التغييرات:
- commit 893f80ef8a58eddbb64814979d1b2d3e29582ffd: إصلاح توليد mutability schema لـQIR 2.0.
- commit 1634cc09123008c6491f086daf40124d8bae032c: إصلاح assertion الخاص ببيانات Browser metadata.

هذه إصلاحات مستندة إلى trace المستخدم، ولم تُشغّل الاختبارات بعد التعديل. الحالة ما زالت PENDING_VERIFICATION.


## 16. إصلاح فحص LOAD في كتل QIR غير القابلة للوصول — 2026-11-29

أظهر تشغيل Termux بعد الإصلاحات السابقة 14/15 نجاحاً. الفشل الوحيد كان في اختبار Browser runtime للحلقات، برسالة QIR_E_UNINITIALIZED_LOAD. أظهر تحليل تدفق التحكم أن REPEAT الذي ينتهي جسمه دائماً بـBREAK يترك advance block غير قابل للوصول، لكنه يحتوي تعليمات LOAD/تحديث العداد التي أنشأها خافض QIR. كان مدقق التهيئة يفحص LOAD في جميع الكتل، ويعامل الكتلة غير الموجودة في خريطة حالات الوصول كأنها تبدأ بحالة فارغة، فيصدر إنذاراً كاذباً عن متغير غير مهيأ.

الإصلاح في commit bc19716d4accc2654e4eccf62648ef968b2af622: فحص QIR_E_UNINITIALIZED_LOAD أصبح مشروطاً بوجود حالة تدفق للكتلة في flow.inStates، أي أن فحص التهيئة لا يطلق تشخيصاً عن LOAD داخل كتلة غير قابلة للوصول. بقية فحوصات QIR لم تُعطل أو تُخفف.

هذا إصلاح مصدر مستند إلى trace المستخدم، ولم يُعد تشغيل الاختبار بعده. حالة المجموعة السادسة تبقى PENDING_VERIFICATION حتى يقدم Termux نتيجة جديدة.


## 17. تحقق Regression Suite وإصلاح اختبار EXIT — 2026-11-29

شغّل المالك الأمر `npm test` من `engine/qx-core` على Termux باستخدام Node.js `v24.22.3`. أظهرت المخرجات:

- tests: 529
- pass: 529
- fail: 0
- cancelled: 0
- skipped: 0
- todo: 0
- duration: 8763.948839 ms

كان الاختبار القديم في `test/geometric-ast-adapter.test.js` يتعامل مع كل الرموز على أنها غير مدعومة، ويختبر EXIT بصيغة `⤶()`، وهي صيغة صحيحة ومدعومة. صُحّح fixture بحيث يختبر EXIT بوسيط غير صالح `⤶(1)`، مع إبقاء الصيغة السابقة لبقية الرموز، وتمرير `statementSource` نفسه إلى فحص Semantic Analyzer وQIR lowering.

- Commit تثبيت إصلاح الاختبار: `98d8b86` — `test: validate invalid EXIT arguments`.
- نتيجة 529/529 شُغّلت على شجرة العمل بعد تعديل fixture وقبل إنشاء هذا الـCommit؛ كان HEAD حين تشغيلها `a59b2a12064b00cf0e3b129ab155753f3aa11b39`، وكان ملف الاختبار المعدّل موجوداً في working tree. لذلك لا يُنسب تشغيل الاختبار إلى Commit `98d8b86` باعتباره Commit أُعيد اختباره بعد إنشائه.
- بعد إنشاء Commit، أظهر `git status --short` شجرة عمل نظيفة.

**حدود الدليل:** هذا تشغيل كامل لـ`npm test` بنتيجة 529/529 في QX core، وليس اختبار نشر أو متصفح إنتاج خارجي. كما أن نجاح Regression Suite لا يغلق وحده جميع عقود Group 6؛ تبقى مراجعة الأدلة المركّزة السابقة وتحديد نطاق التحقق لكل رمز وفق نتائجها الفعلية.

## 18. تحقق Group 6 المركّز وتسوية سجل الأدلة — 2026-11-29

أبلغ المالك عن تشغيل الملف `node --test test/group-6-loops-flow.test.js` من `engine/qx-core` على Termux باستخدام Node.js `v24.22.3`. النتيجة المعروضة:

- tests: 15
- pass: 15
- fail: 0
- cancelled: 0
- skipped: 0
- todo: 0
- duration: 776.501 ms

يغطي الملف الرموز الستة: تكييف AST، والتحقق الدلالي، وسلوك LOOP وREPEAT، وBREAK/CONTINUE للحلقة الأقرب، وRETURN ذي القيمة وبدون قيمة، وEXIT/HALT وانتشاره عبر استدعاءات الدوال، وتشغيل Browser Runtime ضمن harness، وعلاقة FINISH بأقرب PROCESS، وحفظ المخرجات والحالة السابقة، وإلزام QIR 2.0 لـREPEAT_INIT وHALT.

**قيد هوية التشغيل:** مخرجات الطرفية التي قدمها المالك لا تتضمن `git rev-parse HEAD`، لذلك لا يمكن تثبيت SHA للـCommit المختبر. لا ننسب نتيجة 15/15 إلى Commit بعينه، وتبقى هذه نتيجة تشغيل Termux موثقة مع Commit غير ملتقط.

كما أن نتيجة `npm test` الكاملة 529/529 موثقة في القسم 17، وقد شُغّلت على HEAD `a59b2a12064b00cf0e3b129ab155753f3aa11b39` مع تصحيح fixture في `geometric-ast-adapter.test.js` موجوداً في working tree ومضافاً إلى staging، قبل إنشاء Commit الاختبار. Commit الاختبار بعد إعادة ترتيب التاريخ أصبح `1f27e46fceff0133af224e8152360d6a039ce030`؛ لم يُعد تشغيل `npm test` على هذا Commit بعد إنشائه.

**تسوية الحالة:** مسارات AST وSemantic Analyzer وQIR وVM وBrowser Backend مسجلة الآن على أنها منفذة ومغطاة بنتيجة الاختبار المركّز 15/15، مع التصريح بأن SHA المختبر غير ملتقط. نتيجة 529/529 تبقى Regression Suite كاملة لـqx-core، وليست بديلاً عن دليل التشغيل المركّز أو عن اختبار نشر خارجي.

**الحدود:** لا يثبت هذا الدليل تشغيل متصفح إنتاج خارجي أو نشر التطبيق، ولا يثبت التحقق المستقل من جميع الرموز الـ72. لا دمج إلى main ولا نشر.

## 19. تسوية الحالة النهائية وإزالة تعارض نقاط التحقق — 2026-12-01

**الحالة الحالية:** Group 6 V1 مغلقة ومتحققة ضمن نطاق الاختبارات المركزة. مسارات LOOP وREPEAT وBREAK وCONTINUE وRETURN وEXIT موجودة في AST وSemantic Analyzer وQIR وVM وBrowser Runtime، ونتيجة الاختبار المركّز 15/15 مثبتة. هذا الإغلاق لا يعني نجاح الاختبارات على HEAD الحالي لـmain أو اختبار نشر/متصفح إنتاج خارجي.

### أدلة التشغيل المركّز المسجلة

1. سجل التحقق في هذا الملف (القسم 18): `node --test test/group-6-loops-flow.test.js`، النتيجة 15/15، مدة 776.501 ms، Termux، Node.js v24.22.3. لم يتضمن خرج الطرفية SHA للاختبار؛ لذلك يبقى testedCommit غير مسجل.
2. سجل التحقق المستقل في `QX/spec/GEOMETRIC-GROUP-6-LOOPS-FLOW-IMPLEMENTATION.md`: النتيجة 15/15، مدة 689.946769 ms. لم يتضمن ذلك الخرج Node.js version أو testedCommit؛ لا تُستنتج أي منهما.

يُحتفظ بالمدتين كسجلّي تشغيل كما وردتا في مصدريهما، ولا تُدمجان في نتيجة واحدة ولا يُفترض أنهما على Commit واحد.

### تسوية السجلات القديمة

- عبارات «لم تُشغّل الاختبارات» و«PENDING_VERIFICATION» و«implementation in progress» في الأقسام 11–17 تسجل نقاطاً تاريخية سبقت نتيجة 15/15؛ لم تعد وصف الحالة الحالية، وتُقرأ كسجل لتطور التنفيذ وإصلاح fixtures.
- نتيجة qx-core الكاملة 529/529 تبقى دليلاً تاريخياً منفصلاً على HEAD `a59b2a12064b00cf0e3b129ab155753f3aa11b39` مع تصحيح fixture مرحلي staged قبل Commit الاختبار. لا تُنسب إلى Commit لاحق ولا تُستخدم بديلاً عن نتيجة Group 6 المركزة.
- لا يوجد SHA موثّق لتشغيل Group 6 المركّز؛ يظل هذا القيد معلناً ولا يُملأ بالتخمين.
- لا تغيير في الرموز أو العقود أو Grammar أو QIR أو الكود التنفيذي ضمن هذه التسوية التوثيقية.

**نتيجة التسوية:** الحالة المعتمدة للمجموعة السادسة هي CLOSED — PASS ضمن التحقق المركّز 15/15، مع الاحتفاظ بقيد tested SHA غير الملتقط وحدود الأدلة أعلاه. لم تُشغّل اختبارات جديدة في هذا التعديل التوثيقي.