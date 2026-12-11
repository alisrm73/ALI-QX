# ALI-QX — سجل أدلة الاختبارات المثبتة

**تاريخ السجل:** 2026-12-11  
**المستودع:** `alisrm73/ALI-QX`  
**الفرع المرجعي عند إعداد السجل:** `main`  
**SHA المرجعي:** `4be54ad84e51eee513ca7686731f19544c857380`

هذا السجل يفصل بين: نجاح اختبار مثبت بسجل CI، نجاح جزئي لبعض وظائف workflow، فشل بنيوي/بيئي، واختبار لم يكتمل. لا تُنقل نتيجة من SHA إلى SHA آخر، ولا تعني نتيجة CI أن التطبيق اختُبر على هاتف فعلي.

## 1. خط الأساس المثبت على QX Core

| العنصر | الدليل |
|---|---|
| Workflow | QX phase 6 core validation |
| Run | [48758341144](https://github.com/alisrm73/ALI-QX/actions/runs/48758341144) |
| Commit | `428774b889152fe3b52b783813503a236d269db9` |
| النتيجة | **696 passed / 696 tests / 0 failed** |
| Node.js | 22.16.0 |
| Job | `core` — completed / success |

الـlog يحتوي على ملخص الاختبارات الصريح: `# tests 696`, `# pass 696`, `# fail 0`. هذه نتيجة QX Core على SHA المذكور، وليست ادعاءً بأن كل اختبارات المستودع أو كل مجموعات اللغة مستقلةً اجتازت 696 اختباراً.

## 2. PR #165 — دليل التوثيق الذي دُمج

- PR: [#165](https://github.com/alisrm73/ALI-QX/pull/165)
- Head SHA: `a9039e6a0193cff98f98d165c2da68c36de7cb9d`
- Merge commit: `4be54ad84e51eee513ca7686731f19544c857380`
- الحالة: merged إلى `main`.

| Workflow | Run | النتيجة |
|---|---:|---|
| QX Release Engineering - Helper Tests | [48766070070](https://github.com/alisrm73/ALI-QX/actions/runs/48766070070) | success |
| QX Studio - Flutter checks | [48766070128](https://github.com/alisrm73/ALI-QX/actions/runs/48766070128) | success |
| QX phase 4 VM validation | [48766070175](https://github.com/alisrm73/ALI-QX/actions/runs/48766070175) | success |
| QX phase 5 browser validation | [48766070176](https://github.com/alisrm73/ALI-QX/actions/runs/48766070176) | success |
| QX phase 3 QIR validation | [48766070191](https://github.com/alisrm73/ALI-QX/actions/runs/48766070191) | success |

كل الـ5 workflows أعلاه اكتملت بنجاح على head SHA الخاص بـPR #165. هذه فحوص PR التوثيقي، ولا تُستبدل بها نتيجة QX Core 696/696 ذات SHA مختلف الموضحة في القسم 1.

## 3. فحوص main بعد دمج PR #165

على merge commit `4be54ad84e51eee513ca7686731f19544c857380`:

| Workflow | Run | النتيجة |
|---|---:|---|
| QX Release Engineering - Helper Tests | [48766617801](https://github.com/alisrm73/ALI-QX/actions/runs/48766617801) | success |
| QX Studio - Flutter checks | [48766617933](https://github.com/alisrm73/ALI-QX/actions/runs/48766617933) | success |

سجل Release Engineering يتضمن:
- 20 اختبار Python ناجحاً لأدوات release/Gradle/SBOM/manifest.
- إنشاء والتحقق من SPDX SBOM يحوي 547 حزمة Maven.
- تغطية SBOM: 547/547 من إحداثيات Maven المقفلة.
- التحقق الصارم من 13 ملف Gradle lock دون بناء أو توقيع APK/AAB.

هذه نتائج workflow على merge commit المذكور، ولا تتضمن QX Core full-suite على هذا SHA.

## 4. فحوص ناجحة على فرع QX Standalone Android — غير مدمجة

- PR: [#164](https://github.com/alisrm73/ALI-QX/pull/164)
- Head SHA: `6b947d60d93429e922f3ff87ab1de17fa84197d5`
- حالة PR وقت إعداد السجل: open / not merged.

| المجال | Run | النتيجة |
|---|---:|---|
| QIR validation | [48761303197](https://github.com/alisrm73/ALI-QX/actions/runs/48761303197) | success |
| VM validation | [48761303219](https://github.com/alisrm73/ALI-QX/actions/runs/48761303219) | success |
| Core validation | [48761303255](https://github.com/alisrm73/ALI-QX/actions/runs/48761303255) | success |
| Group 6 validation | [48761303334](https://github.com/alisrm73/ALI-QX/actions/runs/48761303334) | success |
| Browser validation | [48761303372](https://github.com/alisrm73/ALI-QX/actions/runs/48761303372) | success |
| MCP package tests | [48761303227](https://github.com/alisrm73/ALI-QX/actions/runs/48761303227) | success |
| Release Engineering helpers + Android lock smoke | [48761303313](https://github.com/alisrm73/ALI-QX/actions/runs/48761303313) | success |

**غير مكتمل:** Flutter checks run [48761303295](https://github.com/alisrm73/ALI-QX/actions/runs/48761303295) كان job `checks` / step `Test` بحالة in_progress عند آخر تحقق. لا يُسجل كنجاح ولا كفشل نهائي.

نجاح هذه الوظائف يخص head SHA لفرع PR #164 فقط. لا يعني دمج PR #164 أو نجاح Flutter workflow أو اختبار APK على جهاز فعلي.

## 5. فحوص Phase 9 — ناجحة على PR head المحدد

- Head SHA: `927d09138a262d7c95903921a05cacb03686eeca`

| Workflow | Run | النتيجة |
|---|---:|---|
| QIR validation | [48757594393](https://github.com/alisrm73/ALI-QX/actions/runs/48757594393) | success |
| VM validation | [48757594156](https://github.com/alisrm73/ALI-QX/actions/runs/48757594156) | success |
| Core validation | [48757594199](https://github.com/alisrm73/ALI-QX/actions/runs/48757594199) | success |
| Group 6 validation | [48757594300](https://github.com/alisrm73/ALI-QX/actions/runs/48757594300) | success |
| Browser validation | [48757594164](https://github.com/alisrm73/ALI-QX/actions/runs/48757594164) | success |
| MCP package tests | [48757594240](https://github.com/alisrm73/ALI-QX/actions/runs/48757594240) | success |
| Flutter checks | [48757594188](https://github.com/alisrm73/ALI-QX/actions/runs/48757594188) | success |
| Release Engineering helpers + Android lock smoke | [48757594198](https://github.com/alisrm73/ALI-QX/actions/runs/48757594198) | success |

Flutter job log على هذا SHA يثبت 97 Flutter tests passed، كما يتضمن 20 Python helper tests ناجحة، و13 Gradle lockfiles، وSBOM 547/547. لا ننقل هذه الأعداد إلى SHA آخر.

**تنبيه:** توجد push-triggered runs على هذا الفرع بنتائج مختلفة؛ لذلك الجدول أعلاه يقتصر على PR-head workflow runs المحددة، ولا يخفي اختلاف نتيجة push run [48757586087](https://github.com/alisrm73/ALI-QX/actions/runs/48757586087) الذي انتهى failure.

## 6. PR #167 — نجاحات جزئية وفشل بيئي مسجل

- PR: [#167](https://github.com/alisrm73/ALI-QX/pull/167)
- Head SHA عند آخر تحقق: `092e0263d2e7300edd374782aa8c43cb0c1a05f5`
- الغرض: مقترح تصميم Runtime V2؛ لا Runtime code changes.

| Workflow | Run | النتيجة |
|---|---:|---|
| QX phase 3 QIR validation | [48766741646](https://github.com/alisrm73/ALI-QX/actions/runs/48766741646) | success |
| QX phase 4 VM validation | [48766741634](https://github.com/alisrm73/ALI-QX/actions/runs/48766741634) | success داخل job منفصل؛ انظر ملاحظة run |
| QX phase 5 browser validation | [48766741677](https://github.com/alisrm73/ALI-QX/actions/runs/48766741677) | success |
| QX Studio - Flutter checks | [48766741647](https://github.com/alisrm73/ALI-QX/actions/runs/48766741647) | success |
| QX Release Engineering - Helper Tests | [48766741634](https://github.com/alisrm73/ALI-QX/actions/runs/48766741634) | workflow غير ناجح ككل بسبب Android lock smoke |

Run [48766741634](https://github.com/alisrm73/ALI-QX/actions/runs/48766741634) احتوى job ناجحاً لاختبارات release helpers، وjob فاشلاً باسم `android-gradle-lock-smoke`. سجل الفشل [job 149920265375](https://github.com/alisrm73/ALI-QX/actions/runs/48766741634) يوضح أن Maven Central أعاد HTTP 429 Too Many Requests عند تنزيل Kotlin Gradle plugin BOM، ثم تعذر حل الاعتمادات. لا يظهر في هذا السجل فشل assertion لاختبار المشروع؛ لكنه يظل **فشل workflow فعلياً** ولا نسجله نجاحاً.

لا تُعلن PR #167 أخضر بالكامل حتى يعاد فحص Android lock smoke بنجاح على نفس head SHA أو SHA أحدث. لا يتم دمج PR #167 ضمن سجل الاختبارات هذا؛ فهو مقترح التصميم الذي ينتظر المراجعة والاعتماد.

## 7. قواعد منع تضارب الأدلة مستقبلاً

1. كل نتيجة تُسجل مع commit SHA + workflow run ID + job conclusion.
2. `success` يعني نجاح ذلك الـworkflow/job فقط؛ لا يعني نجاح كل CI أو اختبار الهاتف.
3. `in_progress`, `queued`, `action_required`, `cancelled`, `failure` لا تُحوّل إلى نجاح.
4. لا نخلط بين PR event وpush event، حتى لو كانا على commit SHA نفسه.
5. لا ننقل نتيجة بين SHA مختلفة إلا إذا أعد تشغيل الاختبار على SHA المقصود.
6. نفرّق بين اختبارات QX Core، QIR، VM، Browser، Flutter، MCP، Release Engineering، Gradle lock/SBOM.
7. لا يُعد smoke check الخاص بالاعتماديات بناء APK/AAB، ولا يثبت التثبيت أو التشغيل على جهاز Android.
8. الاختبارات التي لم يثبت لها run/job log تبقى `غير مثبتة` حتى توفير دليلها.

## 8. حدود ما يثبته هذا السجل

- لا يثبت اختباراً ميدانياً على هاتف أو Termux.
- لا يثبت أن APK الأخير قابل للتثبيت؛ سبق الإبلاغ عن مشكلة parsing في APK، ولا يُمحى هذا البلاغ بنتائج CI.
- لا يثبت تشغيل موصلات Group 7 الحية أو فرض سياسات Group 8 على Runtime أو النشر الخارجي في Group 12.
- لا يثبت أن PR #164 أو PR #167 قد دُمج.
- لا يُنشئ APK/AAB ولا يوقّع أو ينشر أي إصدار.

**الخلاصة:** السجل يثبت نتائج CI الناجحة المحددة أعلاه، ويحفظ حالات pending والفشل البيئي بشكل صريح. هذا هو مرجع الاختبارات قبل اعتماد تصميم Runtime V2.
