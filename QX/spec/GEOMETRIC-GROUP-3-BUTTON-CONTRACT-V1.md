# المجموعة الثالثة — عقد BUTTON للإصدار الأول

**الحالة:** منفذ ومتحقق منه ضمن مجموعة الاختبارات الكاملة 628/628 على Commit المصدر `a97caee44d3cb7bf8e7a1178ce51dad6a72277b3`.
**النطاق:** BUTTON (`⌑`) ضمن Group 3 فقط، مع إعادة استخدام EVENT/TRIGGER المعتمدين في Group 10.

## الصيغة

```qx
⌑(saveButton, "Save", SaveClicked)
```

## العقد

- BUTTON تصريح واجهة بلا كتلة وبلا alternate.
- الوسائط بالترتيب: Identifier فريد للزر، تعبير TXT للتسمية، Identifier لاسم EVENT معرف في الوحدة نفسها.
- يجب أن يكون للحدث TRIGGER واحد صالح عبر آلية Group 10 الحالية.
- يجب أن يكون مخطط EVENT فارغاً؛ لا يمرر الزر payload أو بيانات DOM إلى QX.
- يسمح بالزر كابن مباشر لـSCREEN فقط في V1؛ يرفض استخدامه داخل PANEL أو WINDOW أو LAYOUT أو أي موضع آخر.
- يترجم إلى UI.BUTTON@1.0.0 مع label ثابت وeventName ثابت في QX.UI.TREE.
- المضيف يرسم عنصر HTML button أصلياً، ويستدعي dispatchEvent(eventName, {}) عند الضغط فقط.
- تنفيذ الضغط يمر عبر EVENT/TRIGGER وQX FUNCTION المعتمدين؛ لا JavaScript أو callback مصدرية ولا أوامر متصفح اعتباطية.
- لا يدعم disabled/state/style/submit/navigation/form/keyboard shortcuts أو payload ديناميكي في هذا العقد.
- يُضاف UI.BUTTON إلى Snapshot جديد ui-registry-1.3.0 مع الحفاظ على Snapshots 1.0.0 و1.1.0 و1.2.0 دون تعديل.
- لا يتغير QX.UI.TREE@1.0 أو opcode أو QIR 2.4؛ لا يعمل الزر إلا مع وحدة QIR 2.4 التي تدعم EVENT/TRIGGER.

## التحقق والرفض

- يرفض المعرف المكرر أو غير الصالح، والتسمية غير TXT أو الفارغة أو الأطول من 120 محرفاً.
- يرفض EVENT غير الموجود أو غير المرتبط بـTRIGGER أو ذا payload غير فارغ.
- يرفض BUTTON خارج شجرة SCREEN، وأي كتلة أو alternate أو وسيطات إضافية.
- تظل قواعد lock والـregistry والـdigest والحدود الحالية مطبقة.
- لا يضيف العقد أي صلاحيات ملفات أو شبكة أو تخزين أو DOM للمصدر.

## الاختبارات المطلوبة

Parser/AST، Semantic قبول ورفض، QIR schema والنسخة 2.4، UI Registry/Lock 1.3.0، VM dispatch، Web renderer click dispatch، النص الحرفي، event missing/unbound/payload mismatch، وتوافق كل snapshots السابقة.

## سجل القرار

أزال توجيه المالك بتاريخ 2026-11-30 تأجيل BUTTON السابق، ووجّه بتنفيذه. هذا العقد يربط الضغط حصراً بـEVENT/TRIGGER الموجودين ولا ينشئ نظام أحداث موازياً.

## دليل التحقق المثبت

- Commit المصدر المختبَر: `a97caee44d3cb7bf8e7a1178ce51dad6a72277b3`.
- الأمر: `npm test` من `engine/qx-core` على Termux.
- النتيجة: **628/628**، صفر فشل أو إلغاء أو تخطي أو todo.
- سجل النتيجة: `QX/spec/GEOMETRIC-GROUP-3-VALIDATION-2026-11-30.md`.
- تشمل النتيجة اختبارات BUTTON وUI Registry/Lock وEVENT/TRIGGER ضمن المجموعة الكاملة.
- لا يثبت هذا الدليل اختباراً جديداً على HEAD الحالي لـ`main` أو CI أو نشر إنتاجي.
