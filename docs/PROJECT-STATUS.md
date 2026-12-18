## تحديث نافذ — 2026-12-17: Android أولاً وWeb مؤجل

- تطبيق Android الأصلي Kotlin في `applications/ali-qx-android/` هو واجهة المنتج النشطة والأولوية الحالية.
- إصدار Web المستقل مؤجل وليس متقاعداً؛ تُحفظ شيفرته واختباراته وتصميمه ووثائقه وWeb Backend لاستئنافه لاحقاً دون حذف.
- تطبيق Flutter القديم `applications/qx-studio/` وحده متقاعد ومحذوف بقرار 2026-12-16.
- لا يعني هذا الترتيب اكتمال تطبيق Android أو بناء APK جديد أو تثبيته ميدانياً.

---

## تحديث نافذ — 2026-12-16: تقاعد تطبيق Flutter القديم

- أُزيل `applications/qx-studio/` بالكامل، بما فيه كود التطبيق واختباراته وأصوله وأدواته.
- أُزيلت سير عمل Flutter/Android Release المخصصة له، ومدخل Runtime المحمول ومولّد أصوله الخاصان به.
- مرجع الواجهة الحالية: [ALI-QX Web Engineering Blueprint](ALI-QX-WEB-ENGINEERING-BLUEPRINT.md). هذا لا يثبت اكتمال الويب أو بناء/تثبيت APK جديد.
- محرك QX وQIR وWeb Backend وAndroid Backend وAndroid Build Host وMCP server محفوظة. سجلات Flutter وAPK التاريخية محفوظة كأدلة تاريخية فقط.
- تفاصيل التغيير والتحقق: [سجل التقاعد](FLUTTER-QX-STUDIO-RETIREMENT-2026-12-16.md).

---
# تحديث حالة Version بعد الدمج — 2026-12-13\n\n- Version implementation PR #219 merged on main at `1eb94ee53d63524c2849e7f6bd94f68679d224cc`.\n- PR checks passed on head `47ea1e5411107b2046b070a80674202395848691`.\n- Post-merge CI runs: Core `49108834328`, Android Backend Compile `49108834298`, Android APK Build Host `49108834276`, Flutter `49108834237`, Release Engineering `49108834290`.\n- Version post-merge acceptance checks all completed successfully: Core `49108834328`, Android Backend Compile `49108834298`, Android APK Build Host `49108834276`, Flutter `49108834237`, Release Engineering `49108834290` (both helper tests and Gradle lock smoke success).\n- Version closeout evidence is merged on main in `docs/PHASE-VERSION-CLOSEOUT-2026-12-13.md` via PR #220; documentation merge SHA `e952b3d3e22f0a233af9a5bdadb2f1e78b690a56`. Post-merge Flutter `49109862990` and Release Engineering `49109862931` both completed/success. Version is CLOSED within documented scope; next lifecycle phase is Deploy, which remains separate and unauthorized until its own review/approval.\n- Scope: version manifest pins project/package/APK hash, size, signature/zipalign evidence and toolchain metadata. No external publishing, release signing, AAB, or device install/run claimed.\n\n---\n\n# تحديث Version — 2026-12-13 (فرع عمل، لا يُعد حالة main بعد)\n\n- Package CLOSED على main عند SHA `d328f4960eccf8ef5d8f2607265379512bad4b59`.\n- Version implementation PR #219 مدمج على main عند `1eb94ee53d63524c2849e7f6bd94f68679d224cc`، وفحوص PR وما بعد الدمج ناجحة بالكامل.\n- توثيق الإغلاق PR #220 مدمج على main عند `e952b3d3e22f0a233af9a5bdadb2f1e78b690a56`، وفحوص ما بعد الدمج ناجحة. Version مغلقة ضمن نطاقها؛ المرحلة التالية Deploy مستقلة ولا تُنفّذ قبل مراجعة نطاقها وتفويضها.\n- لا يشمل Version نشر خارجي أو Release signing أو AAB أو device testing.\n\n---\n\n# ALI-QX — الحالة الرسمية ونقطة التوقف

## تحديث الحالة المعتمد — 2026-12-13

- **SHA مصدر APK المثبت:** `d328f4960eccf8ef5d8f2607265379512bad4b59`
- **Compile:** CLOSED — 100% ضمن معاييرها.
- **Build:** CLOSED — 100% ضمن معاييرها.
- **Run:** CLOSED — 100% ضمن معاييرها.
- **Package:** CLOSED — 100% ضمن معاييرها، مع بناء Debug APK حقيقي والتحقق الإلزامي من التوقيع والمحاذاة.

**دليل Package الحالي:** [workflow run 49106057878](https://github.com/alisrm73/ALI-QX/actions/runs/49106057878) — completed/success على SHA أعلاه. APK بحجم 1,371,368 bytes، SHA-256 `4b78613592aad2cc5b8eb5ddc3844408e3425556183db5f9ec498e991f2b0c7f`. اجتاز `apksigner verify` و`zipalign -c -v 4`. Artifacts: [Debug APK](https://api.github.com/repos/alisrm73/ALI-QX/actions/artifacts/16672891611/zip) و[checksum](https://api.github.com/repos/alisrm73/ALI-QX/actions/artifacts/16671934728/zip).

**حدود الإثبات:** هذا Debug APK موقّع بشهادة Android Debug؛ لا يدّعي Release signing أو AAB أو تثبيتاً وتشغيلاً على جهاز فعلي أو نشرًا خارجياً. المرحلة التالية حسب ترتيب دورة الحياة هي Version. راجع [إغلاق Package](PHASE-PACKAGE-CLOSEOUT-2026-12-13.md).

> بقية محتوى هذه الصفحة أدناه لقطات تاريخية على SHAs مختلفة. أي إشارة إلى Flutter أو QX Studio أو الجسر المحمول تصف إصداراً سابقاً قبل قرار التقاعد بتاريخ 2026-12-16، ولا تمثل حالة main الحالية.


**تاريخ اللقطة:** 2026-12-12  
**المستودع:** alisrm73/ALI-QX  
**الفرع المرجعي:** main  
**Commit المرجعي للمصدر والاختبارات:** b6cb0d67b96eb5da7324e5988dc56d813615f83a  
**عنوان Commit المصدر:** fix(ci): build QuickJS from writable temporary workspace  
**تحديث تنظيم المستودع:** أضيفت فهرسة ووثائق تنظيمية فقط في commits: 65457a488a1e209146c8a23f3e5046de449e0e85، 135727a541fa6eabbe5051bd42dfc04956170724، dfd673681c0e389496296f3687f7048901a4c880، 2c639401aed23f3f1a117063da455fb65b117c91. لم تتغير ملفات المصدر أو الاختبارات أو workflows في هذه commits.

> هذه الصفحة هي لوحة الحالة التشغيلية الحالية. عند اختلافها مع تقارير تدقيق أقدم، تُقدّم هذه الصفحة للحالة الراهنة فقط، مع بقاء التقارير الأقدم محفوظة كأدلة تاريخية تخص SHA وتاريخها المحددين. لا تغيّر هذه الصفحة نطاق المنتج أو قرارات المالك.

## 1. الحكم المختصر

**ALI-QX متقدم وقابل للبناء والاختبار آلياً، لكنه ليس إصداراً نهائياً مقبولاً بعد.** لا حاجة لإعادة بناء المشروع من الصفر. نقطة العمل التالية هي إغلاق أدلة التكامل والقبول، لا إضافة نطاق أو تكاملات إنتاجية جديدة.

## 2. ما هو مثبت على main

- نواة QX: Lexer وParser وAST والتحليل الدلالي وQIR وVM.
- Web Backend وAndroid Backend وAndroid Build Host ضمن حدود العقود والاختبارات الموجودة.
- إدارة المشاريع وخطة البناء وتوليد المصدر وWorkspace والاختبارات الذكية والتشخيص والإصلاح والتصدير.
- تطبيق Flutter القديم: متقاعد ومحذوف بتاريخ 2026-12-16؛ تبقى سجلاته التاريخية فقط.
- MCP STDIO وStreamable HTTP، وTrusted MCP composition، وV2 Integration Broker، وPolicy Evaluator، وOIDC verifier، وسجل التدقيق المحلي.
- ملفات اختبارات المصدر، وأدوات التحقق من إعداد Android والاعتماديات وSBOM.

وجود المكوّن في المستودع لا يثبت وحده اكتمال جميع مساراته أو قبوله على جهاز فعلي. المرجع التنفيذي هو الكود والاختبارات والقيود المذكورة أدناه.

## 3. أدلة CI المرتبطة برأس main

التحقّق المسجل على رأس main المشار إليه أعلاه:

| المسار | التشغيل | النتيجة المسجلة |
|---|---:|---|
| QX Core + MCP + Flutter checks | [48983560837](https://github.com/alisrm73/ALI-QX/actions/runs/48983560837) | نجاح؛ QX Core 730/730، MCP 122/122، Flutter 111/111، وFlutter Analyze ناجح |
| Release Engineering helper checks | [48983560857](https://github.com/alisrm73/ALI-QX/actions/runs/48983560857) | نجاح؛ اختبارات المساعدات 24/24، وفحوص Gradle locks وSPDX SBOM ناجحة |
| Android APK build | [48983663734](https://github.com/alisrm73/ALI-QX/actions/runs/48983663734) | نجاح بناء APK ورفع Artifact |

**Artifact البناء:** QX-Studio-Android-APK، حجم الحزمة المرفوعة 28,485,086 بايت، وانتهاء الاحتفاظ المسجل 2026-12-19. سجل البناء أظهر APK بحجم يقارب 61.1 MB. لا تخلط بين حجم APK وحجم ملف Artifact المضغوط.

**حدود الإثبات:** هذا يثبت نجاح CI وبناء ملف APK ورفعه فقط. لا يثبت تثبيته وتشغيله على هاتف فعلي، ولا يثبت قبول التوقيع بمفتاح إصدار يملكه المستخدم، ولا يثبت نشر إصدار نهائي. لا توجد موافقة هنا على إنشاء مفتاح توقيع أو أسرار أو نشر.

## 4. حالة اللغة والرموز الـ72

- الدستور يحدد 72 رمزاً ضمن 12 مجموعة، وهو اعتماد تصميمي لهوية الرموز ومعانيها.
- ملف QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json يحتوي 72 عقداً، لكن الحالة العليا فيه DRAFT بسبب حقول ومراجعات تعاقدية غير محسومة.
- لا يعني ذلك أن الرموز الـ72 كلها غير منفذة. الحالة تختلف لكل رمز وطبقة، ويجب مطابقة الدستور والعقد وGrammar وAST وSemantic وQIR وVM/Backend والاختبار قبل ترقية أي حالة.
- المجموعة 7 و8 تبقيان حدود Metadata/Declarations على مستوى اللغة، ولا تعنيان موصلات عامة أو فرض صلاحيات وأمن Runtime.
- المجموعة 10 مختلطة بحسب الرمز؛ والمجموعة 12 تدعم دورة محلية محددة، بينما DEPLOY لا ينشر خارجياً دون مضيف موثوق وتفويض.

**المطلوب:** مصالحة موثقة للعقود الـ72 واحداً واحداً، دون تغيير معنى رمز أو اعتماد تنفيذ غير مثبت.

## 5. حالة المنتج والمراحل

| المجال | الحالة المعتمدة حالياً |
|---|---|
| الأساس والحوكمة ونطاق المنتج | مثبتة؛ راجع الخطة الرئيسية |
| QX Core واللغة | منفذة بمستويات مختلفة لكل رمز، مع قيود موثقة |
| Web وAndroid backends | موجودة ومختبرة ضمن النطاق؛ لا تعني اكتمال كل المخرجات الممكنة |
| Groups 11 و12 | تنفيذ مدمج ضمن الحدود الموثقة |
| Project planning / Workspace / diagnostics / repair / export | موجودة ومختبرة وفق أدلة كل مسار |
| التكاملات الإنتاجية الخارجية (Product Item 7) | مستثناة من V1 بقرار المالك؛ لا تُفتح تلقائياً |
| MCP / Product Item 15 | أساس موثوق مدمج واختبار HTTP محلي حقيقي؛ قبول العميل والجهاز والبيئة التشغيلية ما زال مطلوباً |
| Final Release / Product Item 16 | غير مغلق |

لا تستخدم عبارة «المراحل 0–7 مكتملة 100%» كتعميم. الخطة الرئيسية وسجلات الإغلاق تحدد النطاق الدقيق لكل بند، وبعضها مغلق ضمن حدود لا تشمل جميع القدرات المتصورة.

## 6. ما بقي — بالترتيب

1. **توحيد مرجع العقود:** مصالحة سجل الرموز الـ72 مع المصدر والأدلة، وتثبيت ما هو implemented أو metadata-only أو غير مصمم.
2. **توافق Runtime:** توسيع مصفوفة Node/QuickJS والاختبارات المستهدفة لـWeb/Android، مع توثيق الاختلافات المشروعة بدلاً من ادعاء تطابق شامل.
3. **مسارات الصلاحيات:** جرد العمليات الحساسة والتحقق أن كل مسار مطلوب يمر عبر المضيف الموثوق والوسيط، مع رفض افتراضي واختبارات منع.
4. **اختبار ميداني:** لم يعد اختبار تطبيق Flutter القديم بوابة نشطة بعد تقاعده. تبقى اختبارات Android Backend وMCP الميدانية المستقلة غير مثبتة ما لم يسجل لها دليل منفصل.
5. **قبول MCP Client:** اختبار عميل MCP حقيقي مدعوم عبر مسار مجاني وموافق عليه من المالك. اختبار loopback المحلي ليس اتصالاً عن بعد، ولا يثبت اتصال ChatGPT.
6. **تشخيص APK parsing:** سجل addendum السابق يذكر بلاغاً عن ملف APK فشل في التحليل، ولم يحسم هوية الملف أو بيانات الحزمة أو التوقيع أو توافق SDK. لا تعتبر نجاح CI حلاً لهذا البلاغ تلقائياً.
7. **بوابة الإصدار:** إثبات الهوية والبصمة وإعادة الإنتاج والتوقيع وSBOM/provenance والتثبيت والتحديث والقراءة الراجعة. قرار عدم إنشاء هوية توقيع شخصية ما زال قائماً؛ لا تُنشأ مفاتيح أو أسرار ولا يُنشر شيء دون موافقة صريحة.

## 7. ما هو خارج النطاق أو غير مصرح به

- لا توسعة للتكاملات الخارجية الإنتاجية في V1؛ قرار الاستثناء قائم.
- لا تفعيل لموفر أو Relay أو Identity Provider خارجي دون موافقة المالك.
- لا خدمات مدفوعة ولا ترقية خطة ولا التزام مالي.
- لا إنشاء مفتاح توقيع شخصي أو تخزين أسرار في Git.
- لا نشر أو توزيع إصدار نهائي قبل إغلاق بوابة الإصدار وموافقة المالك.

## 8. Pull Requests والفروع — لا تخلطها مع main

وقت إعداد هذا السجل، توجد 8 طلبات دمج مفتوحة:

| PR | الموضوع | الوضع |
|---:|---|---|
| [#156](https://github.com/alisrm73/ALI-QX/pull/156) | Phase 8 closeout documentation | خارج main؛ لا يُعد منجزاً حتى يدمج أو يُحسم |
| [#157](https://github.com/alisrm73/ALI-QX/pull/157) | Private MCP tunnel plan | خارج main؛ لا تفعيل أو خدمة خارجية تلقائية |
| [#158](https://github.com/alisrm73/ALI-QX/pull/158) | Durable MCP audit | خارج main؛ افحص الفروق قبل القرار |
| [#159](https://github.com/alisrm73/ALI-QX/pull/159) | OIDC identity and policy | خارج main؛ افحص الفروق قبل القرار |
| [#162](https://github.com/alisrm73/ALI-QX/pull/162) | AI assistant and MCP SDK | خارج main؛ لا تنسب إضافاته إلى main |
| [#167](https://github.com/alisrm73/ALI-QX/pull/167) | Runtime V2 scope documentation | خارج main؛ يحتاج مراجعة فرق |
| [#196](https://github.com/alisrm73/ALI-QX/pull/196) | Install MCP deps before Android APK build | خارج main؛ main لديه بالفعل مسار تثبيت ناجح في البناء الأحدث |
| [#199](https://github.com/alisrm73/ALI-QX/pull/199) | Install MCP deps before QX Studio build | خارج main؛ main لديه بالفعل مسار تثبيت ناجح في البناء الأحدث |

عدد الفروع المرصود وقت التنظيم: 74 فرعاً، منها main. أُجريت مقارنة لكل الفروع الـ73 الأخرى مع main: عشرة فروع بلا commits متقدمة (مرشحة للحذف)، و63 فرعاً تحمل commits غير مدمجة يجب الحفاظ عليها. تفاصيل الأسماء والنتائج في [تدقيق الفروع](BRANCH-CLEANUP-AUDIT-2026-12-12.md). لم يُحذف أي فرع لأن أداة GitHub المتصلة لا توفر عملية حذف branch/ref. لا تحذف فرعاً آخر لمجرد قدمه أو تشابه اسمه؛ يجب مقارنة commits والملفات الفريدة أولاً. لا يُعد أي فرع عملاً معتمداً حتى يندمج في main بموافقة المالك.

في جرد شجرة main وقت التنظيم: 418 مدخلاً (مجلدات وملفات)، منها 385 ملفاً. لم تظهر أي مجموعات ملفات متطابقة حرفياً بحسب Git blob SHA. لذلك لم يُحذف أي ملف على أساس تشابه الاسم أو الموضوع؛ التقارير التاريخية المختلفة بقيت محفوظة.

## 9. نقطة البدء ونقطة التوقف

**نقطة البدء الوحيدة:** ابدأ بقراءة هذا الملف، ثم [الخطة الرئيسية](../QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md)، ثم وثيقة المجال المحدد، ثم المصدر والاختبارات المقابلة على main.

**أول عمل موصى به:** جرد/مصالحة العقود الـ72 مع الأدلة الموجودة، لأنه يثبت ما اكتمل وما هو وصفي وما يحتاج اختباراً، دون إضافة نطاق جديد.

**نقطة التوقف الحالية:** بعد المصالحة، لا تنتقل إلى تشغيل موفر خارجي أو اتصال MCP بعيد أو إعداد توقيع/نشر أو حذف فروع وملفات إلا بعد تحديد الفرق والأثر والحصول على موافقة المالك.

## 10. سجل هذا الترتيب

- التاريخ: 2026-12-12.
- الفرع المرجعي: main، Commit أعلاه.
- نوع التغيير الموثق هنا: توثيق وفهرسة فقط.
- لا تغيير على كود المحرك أو التطبيق أو MCP أو workflows.
- لا حذف ملفات أو فروع أو طلبات دمج.
- لا بناء جديد ولا تثبيت على جهاز ولا نشر.
- لا خدمات مدفوعة أو إعدادات حساب أو أسرار.

---

**قاعدة الحسم:** عند استئناف العمل، افحص رأس main أولاً؛ إذا تغيّر SHA عن هذا السجل، حدّث الحالة بناءً على الرأس الجديد قبل تنفيذ أي خطوة.
