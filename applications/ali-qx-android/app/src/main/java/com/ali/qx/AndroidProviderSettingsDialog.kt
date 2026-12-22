package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.widget.Toast
import android.text.InputType
import android.text.TextUtils
import android.text.method.PasswordTransformationMethod
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Provider settings remain local metadata and encrypted credential custody.
 * Saving a key never sends a request; only the separate one-shot synthetic trial can
 * create a provider transport, after an exact per-request consent.
 */
internal object AndroidProviderSettingsDialog {
    fun show(activity: Activity) {
        val store = AndroidProviderSettingsStore(activity)
        showProviderList(activity, store)
    }

    private fun showProviderList(activity: Activity, store: AndroidProviderSettingsStore) {
        val configurations = runCatching { store.list() }.getOrElse {
            Toast.makeText(activity, it.message ?: "تعذر قراءة إعدادات المزوّدين", Toast.LENGTH_LONG).show()
            return
        }
        val catalog = store.availableCatalog().associateBy { it.id }
        var providerDialog: AlertDialog? = null
        val density = activity.resources.displayMetrics.density
        val content = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((20 * density).toInt(), (12 * density).toInt(), (20 * density).toInt(), 0)
        }
        content.addView(
            TextView(activity).apply {
                text = "الإعدادات والمفتاح محفوظان محلياً فقط. حفظ المفتاح لا ينفّذ اتصالاً. " +
                    "المحادثة العادية تبقى محلية؛ يتاح فقط اختبار Groq الاصطناعي المنفصل بعد مراجعة وموافقة صريحة."
                textSize = 14f
                setPadding(0, 0, 0, (12 * density).toInt())
            },
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        val rows = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
        }
        if (configurations.isEmpty()) {
            rows.addView(
                TextView(activity).apply {
                    text = "لا يوجد مزوّد محفوظ محلياً حتى الآن."
                    textSize = 14f
                    setPadding((8 * density).toInt(), (14 * density).toInt(), (8 * density).toInt(), (14 * density).toInt())
                }
            )
        } else {
            configurations.forEach { configuration ->
                val definition = catalog[configuration.providerId]
                val row = TextView(activity).apply {
                    text = (definition?.displayName ?: configuration.providerId) +
                        "\\n" + configuration.modelId +
                        "\\nمضاف محلياً — غير مفعّل"
                    textSize = 15f
                    setPadding((12 * density).toInt(), (10 * density).toInt(), (12 * density).toInt(), (10 * density).toInt())
                    isClickable = true
                    isFocusable = true
                    setBackgroundResource(android.R.drawable.list_selector_background)
                    setOnClickListener {
                        providerDialog?.dismiss()
                        showConfigurationDetails(activity, store, configuration)
                    }
                }
                rows.addView(
                    row,
                    LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    )
                )
                val divider = android.view.View(activity).apply {
                    setBackgroundColor(0xFFE2E8F0.toInt())
                }
                rows.addView(divider, LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    maxOf(1, (density).toInt())
                ))
            }
        }

        val visibleRows = configurations.size.coerceAtLeast(1).coerceAtMost(4)
        val listHeight = ((visibleRows * 72 + 8) * density).toInt()
        val scroll = ScrollView(activity).apply {
            isFillViewport = true
            addView(rows, ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }
        content.addView(
            scroll,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                listHeight
            )
        )

        providerDialog = AlertDialog.Builder(activity)
            .setTitle("إدارة مزوّدي الذكاء الاصطناعي")
            .setView(content)
            .setPositiveButton("إضافة مرشح") { _, _ ->
                showCatalog(activity, store)
            }
            .setNegativeButton("إغلاق", null)
            .create()
        providerDialog?.show()
    }

    private fun showCatalog(activity: Activity, store: AndroidProviderSettingsStore) {
        val configured = runCatching { store.list().map { it.providerId }.toSet() }
            .getOrElse {
                Toast.makeText(activity, "تعذر قراءة الإعدادات المحلية", Toast.LENGTH_LONG).show()
                return
            }
        val available = store.availableCatalog().filterNot { it.id in configured }
        if (available.isEmpty()) {
            Toast.makeText(activity, "لا توجد مرشحات إضافية في القائمة الموثوقة حالياً", Toast.LENGTH_LONG).show()
            return
        }
        AlertDialog.Builder(activity)
            .setTitle("إضافة مرشح موثوق")
            .setItems(available.map { it.displayName }.toTypedArray()) { _, index ->
                showModels(activity, store, available[index])
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun showModels(
        activity: Activity,
        store: AndroidProviderSettingsStore,
        definition: AndroidProviderCatalogEntry
    ) {
        val models = definition.allowedModels.sorted()
        val disclosure = TextView(activity).apply {
            text = "اختيار النموذج المحلي\n" + definition.description +
                "\n\nالإضافة لا تفعّل المزوّد ولا تتحقق من حدود الحساب."
            textSize = 16f
            setPadding(
                (24 * resources.displayMetrics.density).toInt(),
                (18 * resources.displayMetrics.density).toInt(),
                (24 * resources.displayMetrics.density).toInt(),
                (12 * resources.displayMetrics.density).toInt()
            )
        }
        AlertDialog.Builder(activity)
            .setCustomTitle(disclosure)
            .setItems(models.toTypedArray()) { _, index ->
                runCatching { store.add(definition.id, models[index]) }
                    .onSuccess {
                        Toast.makeText(
                            activity,
                            if (it) "أُضيف الإعداد محلياً فقط؛ المزوّد ما زال غير مفعّل" else
                                "الإعداد موجود مسبقاً",
                            Toast.LENGTH_LONG
                        ).show()
                        showProviderList(activity, store)
                    }
                    .onFailure {
                        Toast.makeText(activity, it.message ?: "تعذرت إضافة الإعداد", Toast.LENGTH_LONG).show()
                    }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun showConfigurationDetails(
        activity: Activity,
        store: AndroidProviderSettingsStore,
        configuration: AndroidProviderConfiguration
    ) {
        val definition = store.availableCatalog().firstOrNull { it.id == configuration.providerId }
        val credentialStore = AndroidProviderCredentialStore(activity)
        val credentialStatus = runCatching { credentialStore.hasCredential(configuration.providerId) }
            .fold(
                onSuccess = { if (it) "مفتاح محفوظ مشفّراً محلياً" else "لا يوجد مفتاح محفوظ" },
                onFailure = { "تعذّر التحقق من حالة المفتاح" }
            )
        AlertDialog.Builder(activity)
            .setTitle(definition?.displayName ?: configuration.providerId)
            .setMessage(
                "الحالة: إعداد محلي فقط — غير مفعّل\n" +
                    "النموذج: " + configuration.modelId + "\n" +
                    "عنوان الخدمة: " + (definition?.endpoint ?: "غير متاح") + "\n" +
                    "بيانات الاعتماد: " + credentialStatus + "\n\n" +
                    "المفتاح لا يُعرض ولا يُرسل إلى Termux أو QX Core. حفظه لا ينفّذ اتصالاً؛ " +
                    "الاستخدام محصور باختبار اصطناعي منفصل بعد موافقة الطلب."
            )
            .setNegativeButton("إدارة المفتاح") { _, _ ->
                showCredentialEditor(activity, configuration.providerId)
            }
            .setNeutralButton("إزالة المزوّد") { _, _ ->
                confirmRemoval(activity, store, configuration)
            }
            .setPositiveButton("إغلاق", null)
            .show()
    }

    private fun showCredentialEditor(activity: Activity, providerId: String) {
        val credentialStore = AndroidProviderCredentialStore(activity)
        val input = EditText(activity).apply {
            hint = "أدخل مفتاح API"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            transformationMethod = PasswordTransformationMethod.getInstance()
            setSingleLine(true)
            importantForAutofill = ViewGroup.IMPORTANT_FOR_AUTOFILL_NO
        }
        val status = TextView(activity).apply {
            text = runCatching {
                if (credentialStore.hasCredential(providerId)) {
                    "يوجد مفتاح محفوظ مشفّراً على هذا الجهاز."
                } else {
                    "لا يوجد مفتاح محفوظ."
                }
            }.getOrElse { "تعذّر التحقق من حالة المفتاح؛ لن يتم تغيير أي بيانات." }
            setPadding(0, 0, 0, 16)
        }
        val content = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val padding = (20 * resources.displayMetrics.density).toInt()
            setPadding(padding, padding, padding, 0)
            addView(status, LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
            ))
            addView(input, LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }

        val builder = AlertDialog.Builder(activity)
            .setTitle("مفتاح المزوّد")
            .setMessage("يُحفظ المفتاح مشفّراً عبر Android Keystore. لن يظهر كاملاً بعد الحفظ، ولن يحدث أي اتصال عند الحفظ.")
            .setView(content)
            .setPositiveButton("حفظ / استبدال", null)
            .setNegativeButton("إغلاق", null)
        if (runCatching { credentialStore.hasCredential(providerId) }.getOrDefault(false)) {
            builder.setNeutralButton("حذف المفتاح", null)
        }
        val dialog = builder.create()
        dialog.setOnDismissListener { input.text?.clear() }
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val editable = input.text
                val secret = CharArray(editable.length)
                TextUtils.getChars(editable, 0, editable.length, secret, 0)
                try {
                    credentialStore.save(providerId, secret)
                    status.text = "تم حفظ المفتاح مشفّراً محلياً. المزوّد ما زال غير مفعّل."
                    Toast.makeText(activity, "تم حفظ المفتاح محلياً دون اتصال", Toast.LENGTH_LONG).show()
                    dialog.dismiss()
                } catch (error: Exception) {
                    status.text = error.message ?: "تعذر حفظ المفتاح؛ لم يتم تفعيل أي اتصال."
                    input.text?.clear()
                } finally {
                    secret.fill('\u0000')
                    editable.clear()
                }
            }
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL)?.setOnClickListener {
                AlertDialog.Builder(activity)
                    .setTitle("حذف المفتاح المحفوظ")
                    .setMessage("سيُحذف مفتاح هذا المزوّد من التخزين المشفّر. لن تتأثر المحادثات أو إعدادات المزوّد.")
                    .setNegativeButton("إلغاء", null)
                    .setPositiveButton("حذف") { _, _ ->
                        runCatching { credentialStore.delete(providerId) }
                            .onSuccess {
                                status.text = "تم حذف المفتاح المحفوظ."
                                Toast.makeText(activity, "تم حذف المفتاح المحلي", Toast.LENGTH_LONG).show()
                                dialog.dismiss()
                            }
                            .onFailure {
                                status.text = it.message ?: "تعذر حذف المفتاح."
                            }
                    }
                    .show()
            }
        }
        dialog.show()
    }

    private fun confirmRemoval(
        activity: Activity,
        store: AndroidProviderSettingsStore,
        configuration: AndroidProviderConfiguration
    ) {
        AlertDialog.Builder(activity)
            .setTitle("تأكيد إزالة المزوّد")
            .setMessage("سيُزال الإعداد المحلي ومفتاح هذا المزوّد إن وُجد. لا يمكن استعادة المفتاح بعد حذفه.")
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إزالة") { _, _ ->
                runCatching {
                    AndroidProviderCredentialStore(activity).delete(configuration.providerId)
                    store.remove(configuration.providerId)
                }.onSuccess {
                    Toast.makeText(activity, "تمت إزالة إعداد هذا المزوّد وبيانات اعتماده الخاصة إن وُجدت", Toast.LENGTH_LONG).show()
                    showProviderList(activity, store)
                }.onFailure {
                    Toast.makeText(activity, it.message ?: "تعذرت إزالة المزوّد بالكامل", Toast.LENGTH_LONG).show()
                }
            }
            .show()
    }
}
