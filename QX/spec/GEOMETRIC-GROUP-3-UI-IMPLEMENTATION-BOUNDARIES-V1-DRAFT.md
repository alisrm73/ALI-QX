# المجموعة الهندسية الثالثة — عقد التنفيذ وحدوده V1

**الحالة:** الرموز الستة SCREEN وPANEL وBLOCK وWINDOW وBUTTON وLAYOUT منفذة؛ ودليل المجموعة الكامل 628/628 ناجح على Commit المصدر `a97caee44d3cb7bf8e7a1178ce51dad6a72277b3`.
**آخر مزامنة توثيقية:** 2026-12-01.
**النطاق:** المجموعة الثالثة فقط، دون تغيير أشكال الرموز أو وظائفها الدستورية أو الكود التنفيذي.

## 1. البنية المعتمدة

تعتمد المجموعة الثالثة شجرة الواجهة الحالية `QX.UI.TREE` ولا تنشئ نظام واجهات موازياً.

- شجرة الواجهة بيانات وصفية ثابتة Declarative، ويجري التحقق منها كاملة قبل العرض.
- حل المكونات وإصداراتها من اختصاص Host Registry، وتُثبت الإصدارات الدقيقة في `qx.ui-lock.json`.
- لا تعديل على Snapshots أو إصدارات Registry المنشورة؛ تضاف المكونات عبر Snapshot جديد.
- لا HTML أو JavaScript أو callbacks أو `eval` أو `Function` أو `innerHTML` أو CSS اعتباطي قادم من مصدر QX.
- BUTTON هو الاستثناء التفاعلي المحدود والمعتمد: يحمل اسم EVENT ثابتاً، ويحوّل المضيف الضغط إلى `dispatchEvent(eventName, {})` عبر EVENT/TRIGGER القائمين. لا ينفذ JavaScript أو callback مصدرية ولا يمنح صلاحيات DOM للمصدر.
- لا صلاحيات ملفات أو شبكة أو تخزين أو تنقل أو نوافذ نظام تشغيل تنشأ من رموز المجموعة.

## 2. عقود الرموز الستة

### SCREEN — △

- تصريح على مستوى الوحدة فقط، مرة واحدة كحد أقصى.
- بلا وسائط، وكتلته مطلوبة.
- ينشئ غلاف `QX.UI.TREE`.
- الأبناء المباشرون المسموحون: PANEL وBLOCK وWINDOW وLAYOUT وBUTTON.
- لا يسمح بتداخل SCREEN.

### PANEL — ▱

- وسيط واحد بالضبط: Identifier يمثل معرّف الواجهة.
- الكتلة مطلوبة.
- يسمح به داخل SCREEN أو PANEL أو WINDOW أو LAYOUT.
- أبناؤه: PANEL أو BLOCK فقط.
- يستخدم `UI.CONTAINER@1.0.0`.

### BLOCK — ▰

- وسيطان بالضبط: Identifier ثم تعبير من النوع TXT.
- لا كتلة ولا alternate.
- يسمح به داخل SCREEN أو PANEL أو WINDOW أو LAYOUT.
- يستخدم `UI.TEXT_BLOCK@1.0.0`.

### WINDOW — ◫

- ابن مباشر لـSCREEN فقط.
- وسيطان بالضبط: Identifier ثم تعبير TXT للعنوان.
- الكتلة مطلوبة وغير فارغة، وأبناؤها PANEL أو BLOCK فقط.
- العنوان نص حرفي مطلوب، بحد أقصى 200 محرف.
- يستخدم `UI.WINDOW@1.0.0` في Snapshot `ui-registry-1.2.0`.
- لا يمثل نافذة نظام تشغيل أو Modal، ولا يوفر فتحاً أو إغلاقاً أو إدارة تركيز.

### LAYOUT — ▤

- ابن مباشر لـSCREEN فقط.
- وسيطان بالضبط: Identifier ثم StringLiteral حرفية قيمتها ROW أو COLUMN.
- الكتلة مطلوبة وغير فارغة، وأبناؤها PANEL أو BLOCK فقط.
- يستخدم `UI.LAYOUT@1.0.0` في Snapshot `ui-registry-1.2.0`.
- لا يدعم CSS أو gap أو alignment أو wrapping أو responsive breakpoints أو قياسات حرة.

### BUTTON — ⌑

- ابن مباشر لـSCREEN فقط في V1.
- ثلاثة وسائط بالضبط: Identifier للزر، تعبير TXT للتسمية، وIdentifier لاسم EVENT.
- لا كتلة ولا alternate.
- يجب أن يكون EVENT معرفاً في الوحدة نفسها، ذا payload فارغ، ومرتبطاً بـTRIGGER صالح.
- يستخدم `UI.BUTTON@1.0.0` في Snapshot `ui-registry-1.3.0`.
- يعرض المضيف زر HTML أصلياً ويرسل الضغط عبر آلية `dispatchEvent` القائمة.
- لا يدعم payload أو form submission أو navigation أو styling أو callbacks مصدرية.

## 3. قواعد مشتركة

- معرّفات عقد الواجهة فريدة على مستوى شجرة SCREEN كلها، وتطابق صيغة معرّف المضيف.
- لا alternate branches في تصريحات واجهة المجموعة.
- WINDOW وLAYOUT وBUTTON أبناء مباشرين لـSCREEN فقط.
- PANEL وBLOCK يسمح بهما داخل SCREEN أو PANEL أو WINDOW أو LAYOUT.
- لا يضاف رمز واجهة أو سلوك أو خاصية غير منصوص عليها في العقود أعلاه.
- لا تتغير Snapshots القديمة: `ui-registry-1.0.0` و`1.1.0` و`1.2.0` محفوظة؛ أضيف `1.3.0` لـBUTTON.

## 4. مسار QIR ووقت التشغيل

- يستخدم بناء شجرة الواجهة QIR 1.7 و`MAKE_UI_TREE` ثم أمر `UI.TREE` القائم؛ لا يضاف Opcode جديد لإنشاء WINDOW أو LAYOUT.
- BUTTON يعيد استخدام تمثيل EVENT/TRIGGER المعتمد في QIR 2.4، ولا ينشئ نظام أحداث موازياً.
- يتحقق VM وWeb Backend من الشجرة وRegistry وLock قبل العرض.
- العرض في Browser Runtime مثبت ضمن اختبارات المستودع؛ لا يُدّعى اختبار متصفح إنتاج خارجي أو نشر.

## 5. أدلة التحقق

1. **SCREEN/PANEL/BLOCK:** مجموعة مركزة 184/184 على Commit `ea557ed8639507a2e753be3bfe94ea847c0cbc21`.
2. **WINDOW/LAYOUT:** مجموعة `qx-core` الكاملة 621/621 على Commit `d96a669417ae6180006ebf76f5fbfd8e936d38e7`.
3. **الرموز الستة بما فيها BUTTON:** مجموعة `npm test` الكاملة في `engine/qx-core` بنتيجة **628/628**، صفر فشل أو إلغاء أو تخطي أو todo، على Commit المصدر `a97caee44d3cb7bf8e7a1178ce51dad6a72277b3`. يثبت سجل التحقق اشتمالها على اختبارات BUTTON وWINDOW/LAYOUT وتوافق UI Registry/Lock.

النتائج أعلاه تاريخية ومقيدة بـCommit المصدر المذكور. لا تعني إعادة تشغيل الاختبارات على HEAD الحالي لـ`main`، ولا تثبت بناء تطبيق إنتاج أو نشره.

## 6. حدود التغيير

- لا تعديل على الرموز الـ72 أو أسمائها أو Unicode أو وظائفها الدستورية.
- لا إعادة بناء Web أو Android من الصفر.
- لا تغيير في Snapshots السابقة أو QX.UI.TREE@1.0.
- لا إضافة صلاحيات أو سلوك غير منصوص عليه في عقود المجموعة.
- أي توسيع للعقود أو Registry يحتاج إصداراً وقراراً منفصلين.
