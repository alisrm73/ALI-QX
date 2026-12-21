package com.ali.qx

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Non-secret provider setup metadata. Endpoint and model allow-lists always come from
 * the trusted in-app catalog; persisted preferences never define network destinations.
 */
internal data class AndroidProviderCatalogEntry(
    val id: String,
    val displayName: String,
    val endpoint: String,
    val allowedModels: Set<String>,
    val description: String
) {
    init {
        require(id.matches(Regex("^[a-z][a-z0-9._-]{0,63}$")))
        require(displayName.isNotBlank() && displayName.length <= 80)
        require(endpoint.startsWith("https://") && endpoint.length <= 300)
        require(allowedModels.isNotEmpty() && allowedModels.size <= 16)
        require(allowedModels.all { it.isNotBlank() && it.length <= 120 })
        require(description.length <= 500)
    }
}

internal data class AndroidProviderConfiguration(
    val providerId: String,
    val modelId: String
)

internal interface AndroidProviderSettingsPersistence {
    fun read(): String?
    fun write(value: String)
}

internal class AndroidProviderSettingsStore private constructor(
    private val persistence: AndroidProviderSettingsPersistence,
    private val catalog: Map<String, AndroidProviderCatalogEntry>
) {
    constructor(context: Context) : this(
        object : AndroidProviderSettingsPersistence {
            override fun read(): String? =
                context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
                    .getString(PREFERENCES_KEY, null)

            override fun write(value: String) {
                check(
                    context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
                        .edit().putString(PREFERENCES_KEY, value).commit()
                ) { "تعذر حفظ إعدادات المزوّدين محلياً" }
            }
        },
        TRUSTED_CATALOG
    )

    internal constructor(
        persistence: AndroidProviderSettingsPersistence,
        catalogEntries: Collection<AndroidProviderCatalogEntry>
    ) : this(persistence, catalogEntries.associateBy { it.id })

    @Synchronized
    fun list(): List<AndroidProviderConfiguration> {
        val raw = persistence.read() ?: return emptyList()
        check(raw.toByteArray(Charsets.UTF_8).size <= MAX_SETTINGS_BYTES) {
            "إعدادات المزوّدين تتجاوز الحد المسموح؛ لم يتم تعديلها"
        }
        val root = JSONObject(raw)
        check(root.length() == 2 && root.optInt("schemaVersion", -1) == SCHEMA_VERSION) {
            "إصدار إعدادات المزوّدين غير مدعوم؛ لم يتم تعديلها"
        }
        val values = root.optJSONArray("providers")
            ?: throw IllegalStateException("سجل المزوّدين المحلي غير صالح")
        check(values.length() <= MAX_PROVIDERS) {
            "عدد المزوّدين المحفوظين يتجاوز الحد المسموح"
        }
        val seen = mutableSetOf<String>()
        return (0 until values.length()).map { index ->
            val item = values.optJSONObject(index)
                ?: throw IllegalStateException("إعداد مزوّد محلي غير صالح")
            check(item.length() == 2) { "إعداد مزوّد يحتوي حقولاً غير مدعومة" }
            val providerId = item.optString("providerId")
            val modelId = item.optString("modelId")
            val definition = catalog[providerId]
                ?: throw IllegalStateException("إعداد مزوّد غير موجود في القائمة الموثوقة")
            check(seen.add(providerId)) { "سجل المزوّدين يحتوي معرّفاً مكرراً" }
            check(modelId in definition.allowedModels) { "النموذج المحفوظ غير مسموح لهذا المزوّد" }
            AndroidProviderConfiguration(providerId, modelId)
        }
    }

    @Synchronized
    fun add(providerId: String, modelId: String): Boolean {
        val definition = catalog[providerId]
            ?: throw IllegalArgumentException("المزوّد غير موجود في القائمة الموثوقة")
        require(modelId in definition.allowedModels) { "النموذج غير مسموح لهذا المزوّد" }
        val current = list()
        if (current.any { it.providerId == providerId }) return false
        check(current.size < MAX_PROVIDERS) { "وصلت إلى الحد الأقصى لعدد المزوّدين" }
        persist(current + AndroidProviderConfiguration(providerId, modelId))
        return true
    }

    @Synchronized
    fun remove(providerId: String): Boolean {
        require(catalog.containsKey(providerId)) { "المزوّد غير موجود في القائمة الموثوقة" }
        val current = list()
        val updated = current.filterNot { it.providerId == providerId }
        if (updated.size == current.size) return false
        persist(updated)
        return true
    }

    fun availableCatalog(): List<AndroidProviderCatalogEntry> =
        catalog.values.sortedBy { it.displayName }

    private fun persist(configurations: List<AndroidProviderConfiguration>) {
        val providers = JSONArray()
        configurations.forEach { item ->
            providers.put(
                JSONObject()
                    .put("providerId", item.providerId)
                    .put("modelId", item.modelId)
            )
        }
        val encoded = JSONObject()
            .put("schemaVersion", SCHEMA_VERSION)
            .put("providers", providers)
            .toString()
        check(encoded.toByteArray(Charsets.UTF_8).size <= MAX_SETTINGS_BYTES) {
            "إعدادات المزوّدين تتجاوز الحد المسموح"
        }
        persistence.write(encoded)
    }

    companion object {
        private const val PREFERENCES_NAME = "qx_provider_settings"
        private const val PREFERENCES_KEY = "provider_configurations_v1"
        private const val SCHEMA_VERSION = 1
        private const val MAX_PROVIDERS = 8
        private const val MAX_SETTINGS_BYTES = 16 * 1024

        private val TRUSTED_CATALOG = listOf(
            AndroidProviderCatalogEntry(
                id = "groq",
                displayName = "Groq",
                endpoint = "https://api.groq.com/openai/v1/chat/completions",
                allowedModels = setOf("openai/gpt-oss-120b", "openai/gpt-oss-20b"),
                description = "مرشح اختياري؛ حدود الحساب المجانية الفعلية لم يتم التحقق منها."
            )
        ).associateBy { it.id }
    }
}
