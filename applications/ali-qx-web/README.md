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
- لا يوجد تسجيل دخول أو حسابات أو كلمات مرور؛ يفتح التطبيق مباشرة لكل الزوار.
- واجهة البناء متاحة دون حساب.
- المشاريع والملفات محفوظة في مساحة عامة مشتركة بين جميع الزوار عند ضبط قاعدة البيانات.
- The CDN redirect behavior, invitation acceptance, confirmation callback, and login/logout transitions must be verified on a real Deploy Preview before production deployment. Local Node tests do not prove CDN enforcement.
