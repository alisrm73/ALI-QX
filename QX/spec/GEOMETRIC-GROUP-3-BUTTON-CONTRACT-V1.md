# المجموعة الثالثة — عقد BUTTON للإصدار الأول

**الحالة:** معتمد للتنفيذ بتوجيه المالك بتاريخ 2026-11-30.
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
- لا يسمح بالزر إلا داخل SCREEN أو PANEL أو WINDOW أو LAYOUT.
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