# ALI-QX Web

واجهة الويب الجديدة لمنظومة ALI-QX. هذا التطبيق مستقل عن واجهة QX Studio المحمولة، ويستخدم الهوية الفاتحة الزرقاء/الصفراء والهيكل البنيوي المرجعي المثبت في الخطة الرئيسية.

## التشغيل المحلي

يتطلب Node.js 22 أو أحدث. من جذر المستودع ثبّت التبعيات وجهّز حزمة المتصفح:

```sh
npm install
npm run build:web
node applications/ali-qx-web/server.mjs
```

ثم افتح `http://127.0.0.1:4173` في المتصفح. يستمع الخادم إلى loopback افتراضياً ولا يفتح منفذاً عاماً.

لتشغيل البناء والاختبارات معاً:

```sh
npm run test:web
```

## تشغيل Netlify

- ملفات الواجهة العامة فقط تُجهّز في `applications/ali-qx-web/dist` بواسطة أمر البناء المحدد في `netlify.toml`.
- وظائف الخادم موجودة خارج مجلد النشر في `netlify/functions`، ولا تُنسخ إلى ملفات الموقع العامة.
- الدالة `qx-build.mjs` تعيد استخدام `engine/qx-core/src/web-backend.js` نفسه، وتخدم المسارات `/api/health` و`/api/auth/session` و`/api/qx/build`.
- تسجيل الدخول يتم عبر Supabase Auth؛ وتتحقق وظائف Netlify من access token مباشرةً مع Supabase Auth قبل منح صلاحية `member`.
- إنشاء الحساب يمر عبر `/api/auth/signup` للتحقق الخادمي من قائمة البريد المسموح بها قبل تمرير الطلب إلى Supabase.
- الدالة الطرفية `netlify/edge-functions/supabase-gate.js` تحمي `/` و`/index.html` عبر cookie من نوع HttpOnly تتحقق منه مباشرةً لدى Supabase؛ تصدره `/api/auth/session` وتمسحه `/api/auth/logout`.
- الخادم `server.mjs` يبقى مسار التطوير المحلي. على Netlify، تتولى Function معالجة API.
- لم يُنفّذ نشر فعلي أو اختبار تجميع Netlify بعد. يجب اختبار حزمة الوظيفة وزمن البناء ضمن حد التنفيذ المتزامن قبل اعتماد النشر.

## الحدود الحالية

- واجهة التصفح والتنقل والتخطيط المتجاوب موجودة.
- صفحات الوحدات الأخرى حالياً حالات صريحة غير متصلة، وليست وظائف مكتملة.
- تسجيل الحساب والدخول والخروج واستعادة كلمة المرور وتغيير البريد وكلمة المرور تستخدم Supabase Auth عبر واجهات Auth REST؛ تغيير البريد يمر عبر `/api/auth/change-email` لفرض قائمة السماح وحماية ربط المالك القديم.
- يلزم ضبط `ALI_QX_SUPABASE_URL` و`ALI_QX_SUPABASE_PUBLISHABLE_KEY` في إعدادات Netlify؛ المفتاح publishable عام ومضمّن في حزمة المتصفح، ولا يجوز استخدام service-role/secret key في المتصفح. يجب أن تتاح متغيرات البناء في نطاق Build، وأن تتاح متغيرات الخادم وقائمة البريد في نطاق Functions الذي تستخدمه Edge Functions أيضاً.
- يلزم ضبط `ALI_QX_ALLOWED_SIGNUP_EMAILS` كقائمة عناوين مفصولة بفواصل منقوطة أو أسطر جديدة. كل من التسجيل وصلاحية `member` يتحققان من القائمة خادمياً.
- يلزم ضبط `ALI_QX_OWNER_EMAIL` و`ALI_QX_LEGACY_OWNER_ID` لربط حساب المالك الجديد بمعرّف المالك القديم في Neon. لا يُفعّل الربط قبل التحقق من المعرّف القديم؛ وإلا لن تظهر المشاريع القديمة للحساب الجديد.
- إعداد Supabase Auth يجب أن يفرض تأكيد البريد الإلكتروني، وأن يسمح بروابط إعادة التوجيه إلى `/login.html` على عنوان الموقع وDeploy Preview.
- دالتا البناء والتخزين لا تقبلان إلا جلسة Supabase صالحة وبريداً معتمداً، وتتحققان من Origin server-side.
- يحمي Edge Function مدخل التطبيق `/` و`/index.html`، بينما تبقى ملفات CSS/JS الثابتة قابلة للوصول العام ولا تحتوي بيانات خاصة. وتظل حماية البيانات والعمليات الفعلية داخل Netlify Functions.
- الخادم المحلي `server.mjs` مخصص للتطوير على loopback فقط ولا يحاكي مصادقة Netlify؛ لا تستخدمه كخادم عام.
- وظيفة البناء لا تنفذ تخزيناً دائماً للمشاريع؛ حالة التخزين ما زالت غير مهيأة.
- لا تحمي Netlify CDN ملفات الواجهة الثابتة بواسطة دور Supabase؛ لذلك تُعامل كملفات عامة، وتبقى صلاحية البيانات والعمليات داخل وظائف الخادم فقط.
- لا تُخزّن كلمات مرور أو مفاتيح أو أسرار في ملفات الواجهة.
- Supabase مستخدم للمصادقة فقط؛ تبقى الاستضافة والوظائف على Netlify والتخزين الدائم على Neon.
- لا توجد أي تبعية إلى Cloudflare أو Worker أو D1 أو خدمة استضافة محددة.
- لا تُضاف تبعيات خارجية قبل توثيق الحاجة وموافقة المالك.

## المعمارية

1. واجهة المتصفح: عرض وتفاعل فقط، ولا تمنح نفسها صلاحيات المضيف.
2. خدمات التطبيق: API موثوق مستقل عن مزود الاستضافة، مسؤول عن العمليات التي تتطلب صلاحيات.
3. QX Core: يعاد استخدام المحرك الحالي عبر طبقة توافق للمتصفح أو خدمة تشغيل موثوقة؛ لا يُنشأ محرك لغة ثانٍ.
4. التخزين: واجهة تخزين قابلة للاستبدال، مع فصل بيانات المشاريع عن أسرار المصادقة.
5. الموفّرات: MCP وTermux وAndroid وAI تكاملات اختيارية ذات حالة اتصال وصلاحيات معلنة.

أي اختيار لخدمة خلفية أو استضافة مجانية يجب أن يثبت توافقه وحدوده واستمراريته قبل اعتماده. إلغاء Cloudflare قرار معماري ثابت لهذا المسار.

## التحقق

اختبارات التطبيق تستخدم Node.js المدمج، ويُستخدم `esbuild` لتجميع واجهة المتصفح وتضمين إعدادات Supabase العامة دون ملفات CDN:

```sh
node --test applications/ali-qx-web/tests/*.test.mjs
```

## اللغات واتجاه الواجهة

- الواجهة تدعم العربية والإنجليزية عبر مفتاح اللغة في الشريط العلوي.
- العربية هي اللغة الافتراضية، واتجاهها RTL؛ الإنجليزية تستخدم LTR.
- يتم حفظ اختيار اللغة محلياً في المتصفح باستخدام `localStorage`، دون إرسال تفضيل اللغة إلى خدمة خارجية.
- مفاتيح النصوص المرئية موحدة عبر `data-i18n` وقاموس ترجمة داخل `src/app.js`.
- تخطيط الشريط الجانبي والتنقل والتنبيهات ومساحة العمل يراعي اتجاه الصفحة.
- لا توجد مكتبات ترجمة أو خطوط أو خدمات خارجية مضافة لهذه الميزة.

### Language and layout direction

- The top-bar language control switches between Arabic and English.
- Arabic is the default language and uses RTL; English uses LTR.
- The selected language is stored locally in the browser with `localStorage`; no external service receives this preference.
- Visible interface strings use `data-i18n` keys and the in-app dictionary in `src/app.js`.
- The sidebar, navigation, notices, and workspace layout adapt to the active direction.
- No translation libraries, remote fonts, or external services were added.

## Application access boundary

- Supabase Auth هو مزود المصادقة الوحيد الذي يستخدمه التطبيق في هذا المسار؛ لا تُستخدم أدوار Netlify Identity كحدّ صلاحيات.
- التسجيل لا يمر مباشرةً من المتصفح إلى Supabase: الدالة `/api/auth/signup` ترفض أي بريد غير موجود في `ALI_QX_ALLOWED_SIGNUP_EMAILS`.
- وظائف `/api/auth/session` و`/api/auth/change-email` و`/api/qx/build` و`/api/projects/*` تتحقق من access token لدى Supabase Auth، ثم تطبق قائمة البريد المعتمد خادمياً. لا تعتمد على `user_metadata` أو أي دور يرسله المتصفح.
- تحمي Edge Function مساري `/` و`/index.html` بواسطة cookie آمن HttpOnly، وتتحقق من صلاحية الحساب وقائمة السماح قبل تسليم التطبيق.
- واجهة التطبيق الثابتة عامة تقنياً؛ لا تُخزّن فيها بيانات خاصة أو أسرار. جميع عمليات البيانات والبناء تبقى محمية داخل Netlify Functions.
- مستخدمو Netlify Identity لا ينتقلون تلقائياً إلى Supabase؛ يلزم إنشاء/تأكيد حساب Supabase بالبريد المعتمد.
- يجب ربط بريد المالك بمعرّف المالك السابق في Neon باستخدام `ALI_QX_OWNER_EMAIL` و`ALI_QX_LEGACY_OWNER_ID` بعد استخراج المعرّف والتحقق منه. لا تُجرى أي إعادة كتابة أو نقل لبيانات Neon ضمن هذا التغيير.
- يجب اختبار التسجيل المسموح والمرفوض، تأكيد البريد، الدخول، الخروج، استعادة كلمة المرور، وصلاحيات واجهات API في Deploy Preview قبل أي نشر إنتاجي.
