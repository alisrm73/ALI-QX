# تنفيذ دورة حياة المشروع داخل VM | Group 12 VM Lifecycle Execution

## الحالة الحالية

**منفذ ومربوط بمنسّق البناء ومحوّلات Web وAndroid الحالية.**

تم توصيل قدرة VM `projectLifecycleHost.execute` بسياق المشروع وخطة البناء المعتمدين عبر `createProjectLifecycleHost`، ثم بمنسّق `build-orchestrator.js`. يثبت المضيف هوية المشروع وخطة البناء ولا يسمح لبرنامج QX بتمرير بدائل لهما.

الأدلة المدمجة على `main`:
- PR #109 — ربط VM بمضيف دورة الحياة والمنسّق: `04bf77393482701716424e5df2555d8fabe12110`.
- PR #110 — اختبار ربط Android بدورة VM: `996b182dfd3b3bc004f5945c6487fec7d3419d61`.
- فحوص PR #110: QX Core وQIR وVM وBrowser وCore، جميعها ناجحة 5/5.

## سلوك VM

- إذا احتوت وحدة QIR على `project_lifecycle_v1`، فإن `runQIRAsync` يطلب قدرة المضيف `projectLifecycleHost.execute`.
- يمرر VM قائمة المراحل ومواضع الرموز و`AbortSignal` الاختياري في سجل مجمّد.
- ينتظر VM نتيجة المضيف قبل تنفيذ initializer.
- تُعاد نتيجة المضيف في حقل `projectLifecycle` ضمن نتيجة تشغيل VM، بعد تجميد نسخة منها.
- إذا لم تتوفر قدرة المضيف، يفشل التشغيل بالرمز `QX_VM_PROJECT_LIFECYCLE_UNAVAILABLE`.
- يرفض `runQIR` الخطة قبل بدء التنفيذ بالرمز `QX_VM_ASYNC_REQUIRED`.
- لا يحصل برنامج QX على كائن المشروع المعتمد أو خطة البناء أو صلاحية التفويض؛ يحتفظ المضيف الموثوق بهذه القيم ويتحقق منها بنفسه.

## واجهة المضيف

```js
await runQIRAsync(qir, {
  projectLifecycleHost: {
    async execute({ phases, locations, signal }) {
      // المضيف يربط الطلب بسياق مشروع معتمد وخطة بناء موثوقة،
      // ثم يستدعي منسق البناء الحالي.
      return await trustedLifecycleExecution({ phases, locations, signal });
    }
  }
});
```

`trustedLifecycleExecution` تمثيل توضيحي لعملية المضيف، وليس دالة مضافة إلى المستودع بهذا الاسم.

## الربط الفعلي مع المشروع والمنسّق

يوفر `engine/qx-core/src/project-lifecycle-host.js` الدالة `createProjectLifecycleHost({ orchestrator, project, buildPlan })`.

- يتحقق المضيف من خطة البناء بالنسبة إلى المشروع بواسطة `assertBuildPlanForProject`.
- يثبت المضيف المشروع وخطة البناء؛ لا يقبل بدائل يرسلها QIR.
- يتحقق من طلب VM ومواضع المصدر ويجمدها.
- يستدعي المنسّق الحالي عبر `orchestrator.run({ project, buildPlan, phases, signal })`.
- لا ينشئ مسار بناء موازياً ولا ينفذ ملفات أو Gradle أو النشر مباشرة داخل VM.

## منع إعادة الدخول

تستدعي محوّلات Web وAndroid الحالية `runQIR` لتنفيذ QIR في مرحلة RUN التابعة لمنسّق البناء. لذلك تمرر `skipProjectLifecycle: true` عند هذا الاستدعاء الداخلي فقط، حتى لا تعيد تشغيل الخطة نفسها بشكل متكرر. هذا الخيار مخصص لاستدعاءات المضيف الداخلية، ولا يمثل صيغة أو صلاحية لغوية.

## التحقق التكاملي

- PR #109 يختبر مرور مراحل COMPILE وBUILD وRUN وPACKAGE وVERSION عبر VM ومضيف دورة الحياة والمنسّق ومحوّل Web، ويتحقق من نتائج الحزمة والإصدار وبصمات المشروع وخطة البناء ومواضع المصدر.
- PR #109 يختبر رفض DEPLOY عند غياب التفويض بالرمز `QX_BUILD_DEPLOY_NOT_AUTHORIZED` قبل أي كتابة ملفات.
- PR #110 يختبر تمرير المراحل الخمس نفسها عبر VM ومحوّل Android الحالي، ويتحقق من بيانات هدف Android والحزمة وهوية الإصدار.
- PR #110 يختبر رفض DEPLOY غير المصرح به قبل أي آثار جانبية.
- اختبار Android التكاملي يستخدم fixture لمضيف الاختبار؛ لا يدعي تشغيل Gradle فعلياً أو تشغيل التطبيق على جهاز Android.
- فحوص GitHub Actions الخاصة بـ PR #110 اكتملت بنجاح 5/5.

## الحدود

- DEPLOY مدعوم كطلب محمي وفشل مغلق عند غياب التفويض؛ لا يوجد إثبات لتنفيذ نشر خارجي أو لمحوّل نشر فعلي.
- لا يمنح هذا الربط إذن DEPLOY؛ التفويض حصراً لدى المضيف ومنسّق البناء.
- RUN يعني تنفيذ QIR داخل محرك QX، ولا يعني تشغيل التطبيق في متصفح فعلي أو على جهاز Android فعلي.
- اختبار Android VM integration لا يحل محل دليل بناء APK Debug السابق، ولا يثبت تشغيل Gradle في هذا الاختبار.
- لا يغير التنفيذ أشكال الرموز أو Unicode أو ترتيب مراحلها.
