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
- الدالة `qx-build.mjs` تعيد استخدام `engine/qx-core/src/web-backend.js` نفسه، وتخدم المسارين `/api/health` و`/api/qx/build`.
- تستخدم وظيفة البناء الحزمة الرسمية `@netlify/identity` للتحقق من الجلسة، وتستورد وحدات QX المحلية عبر Web Request/Response API.
- الخادم `server.mjs` يبقى مسار التطوير المحلي. على Netlify، تتولى Function معالجة API.
- لم يُنفّذ نشر فعلي أو اختبار تجميع Netlify بعد. يجب اختبار حزمة الوظيفة وزمن البناء ضمن حد التنفيذ المتزامن قبل اعتماد النشر.

## الحدود الحالية

- واجهة التصفح والتنقل والتخطيط المتجاوب موجودة.
- صفحات الوحدات الأخرى حالياً حالات صريحة غير متصلة، وليست وظائف مكتملة.
- تسجيل الحساب والدخول والخروج واستعادة كلمة المرور وتغيير البريد وكلمة المرور تستخدم Netlify Identity عبر الحزمة الرسمية `@netlify/identity`.
- يجب تفعيل Identity يدوياً في لوحة Netlify قبل أن تعمل الحسابات؛ الكود يفشل مغلقاً إذا لم تكن الخدمة مهيأة.
- دالة البناء على Netlify لا تقبل طلبات البناء إلا من مستخدم مسجل الدخول، وتتحقق من Origin وIdentity server-side.
- الخادم المحلي `server.mjs` مخصص للتطوير على loopback فقط ولا يحاكي مصادقة Netlify؛ لا تستخدمه كخادم عام.
- وظيفة البناء لا تنفذ تخزيناً دائماً للمشاريع؛ حالة التخزين ما زالت غير مهيأة.
- حماية الموقع الخاص يجب ضبطها والتحقق منها على مستوى مشروع Netlify قبل النشر؛ وجود Function لا ينشئ مصادقة بحد ذاته.
- لا تُخزّن كلمات مرور أو مفاتيح أو أسرار في ملفات الواجهة.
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

اختبارات التطبيق تستخدم Node.js المدمج، ويُستخدم `esbuild` لتجميع واجهة المتصفح وتضمين SDK دون ملفات CDN:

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

- The application shell at `/` and `/index.html` is gated at Netlify's CDN using the Identity `member` role.
- Unauthenticated visitors receive the dedicated public `/login.html` entry point; the main application bundle is not loaded by that page.
- The `userSignup` event handler deliberately preserves the user record without granting the `member` role. New users do not receive application access automatically.
- The current Netlify Identity registration mode is Invite only. The authorized owner account must be assigned the `member` role explicitly through Netlify's administrative controls before it can access the application.
- Static JavaScript and CSS assets remain publicly retrievable; they contain client code only and must never contain secrets or private user data.
- The QX build API retains its independent server-side Identity verification.
- Netlify Identity must be enabled in the Netlify project settings before real account flows can work.
- The CDN redirect behavior, invitation acceptance, confirmation callback, and login/logout transitions must be verified on a real Deploy Preview before production deployment. Local Node tests do not prove CDN enforcement.


## Firebase Authentication

- Authentication is handled through Firebase Authentication REST endpoints; browser code calls only the same-origin `/api/auth/*` Netlify Function.
- The server stores the Firebase ID token in an HttpOnly, Secure, SameSite=Lax cookie. Client JavaScript never receives the token.
- The Netlify Edge Function validates the cookie with Firebase before serving `/` or `/index.html`; the build API independently verifies the same session.
- Email/password sign-in is used. New accounts are restricted by `ALI_QX_ALLOWED_SIGNUP_EMAILS` and must verify their email before they can sign in.
- Configure these Netlify environment variables for Production and Deploy Previews: `ALI_QX_FIREBASE_API_KEY` and `ALI_QX_ALLOWED_SIGNUP_EMAILS`. The latter is a comma-separated list of approved email addresses.
- In the Firebase project, enable Email/Password sign-in and add the Netlify site domains to Authorized domains. Configure email action links to return to `/login.html`.
- Firebase project provisioning and the API key are external prerequisites; this repository does not create a Firebase project or contain credentials.
- Existing Neon persistence configuration and schema are not modified by this authentication adapter.
