package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.widget.Toast

/**
 * Local-only provider setup UI. It never accepts API keys, selects an active provider,
 * constructs a transport, requests network permission, or sends a request.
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
        val labels = configurations.map { configuration ->
            val definition = catalog[configuration.providerId]
            (definition?.displayName ?: configuration.providerId) +
                " · مضاف محلياً وغير مفعّل · " + configuration.modelId
        }.toTypedArray()

        AlertDialog.Builder(activity)
            .setTitle("إدارة مزوّدي الذكاء الاصطناعي")
            .setMessage(
                "هذه إعدادات محلية فقط. لا يتم إدخال أو حفظ مفتاح API، ولا اختيار مزوّد نشط، " +
                    "ولا إجراء أي اتصال خارجي."
            )
            .setItems(labels) { _, index ->
                showConfigurationDetails(activity, store, configurations[index])
            }
            .setPositiveButton("إضافة مرشح") { _, _ ->
                showCatalog(activity, store)
            }
            .setNegativeButton("إغلاق", null)
            .show()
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
        AlertDialog.Builder(activity)
            .setTitle("اختيار النموذج المحلي")
            .setMessage(
                definition.description + "\n\nالإضافة لا تفعّل المزوّد ولا تتحقق من حدود الحساب."
            )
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
        AlertDialog.Builder(activity)
            .setTitle(definition?.displayName ?: configuration.providerId)
            .setMessage(
                "الحالة: إعداد محلي فقط — غير مفعّل\n" +
                    "النموذج: " + configuration.modelId + "\n" +
                    "عنوان الخدمة: " + (definition?.endpoint ?: "غير متاح") + "\n\n" +
                    "لا يوجد مفتاح API ضمن هذا الإعداد. إزالة الإعداد ستحذف أيضاً بيانات اعتماد هذا المزوّد وحده إن وُجدت، " +
                    "ولا تمس المحادثات أو إعدادات المزوّدين الآخرين."
            )
            .setNeutralButton("إزالة المزوّد") { _, _ ->
                confirmRemoval(activity, store, configuration)
            }
            .setPositiveButton("إغلاق", null)
            .show()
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
