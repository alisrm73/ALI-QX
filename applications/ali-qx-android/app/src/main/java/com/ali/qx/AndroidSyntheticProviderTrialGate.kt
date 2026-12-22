package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.atomic.AtomicBoolean

internal data class SyntheticProviderTrialPreview(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val endpointIdentity: String,
    val prompt: String,
    val timeoutMs: Int,
    val maxResponseBytes: Int,
    val maxCompletionTokens: Int,
    val disclosure: String,
    val payloadDigest: String
)

/**
 * Offline proposal gate for one synthetic provider trial.
 * It has no credential, transport, broker, persistence, UI or network dependency.
 */
internal class AndroidSyntheticProviderTrialGate(
    private val requestId: String = createRequestId()
) {
    private var cachedPreview: SyntheticProviderTrialPreview? = null
    private val consumed = AtomicBoolean(false)

    @Synchronized
    fun prepare(): SyntheticProviderTrialPreview {
        cachedPreview?.let { return it }
        val preview = SyntheticProviderTrialPreview(
            requestId, PROVIDER_ID, MODEL_ID, ENDPOINT_IDENTITY, SYNTHETIC_PROMPT,
            REQUEST_TIMEOUT_MS, MAX_RESPONSE_BYTES, MAX_COMPLETION_TOKENS, DISCLOSURE, ""
        )
        require(preview.prompt.toByteArray(StandardCharsets.UTF_8).size <= MAX_PROMPT_BYTES)
        val digest = digest(proposalWithoutDigest(preview))
        return preview.copy(payloadDigest = digest).also { cachedPreview = it }
    }

    /** Confirms the exact preview and returns a single immutable proposal; performs no request. */
    @Synchronized
    fun confirm(reviewed: SyntheticProviderTrialPreview, confirmed: Boolean): ProviderBrokerProposal {
        if (!confirmed) throw SecurityException("QX_SYNTHETIC_TRIAL_NOT_CONFIRMED")
        val expected = prepare()
        require(reviewed == expected) { "QX_SYNTHETIC_TRIAL_PREVIEW_CHANGED" }
        check(consumed.compareAndSet(false, true)) { "QX_SYNTHETIC_TRIAL_ALREADY_CONSUMED" }
        return proposalWithoutDigest(expected).copy(payloadDigest = expected.payloadDigest)
    }

    private fun proposalWithoutDigest(preview: SyntheticProviderTrialPreview) =
        ProviderBrokerProposal(
            requestId = preview.requestId,
            providerId = preview.providerId,
            modelId = preview.modelId,
            messages = listOf(ProviderBrokerMessage("user", preview.prompt)),
            dataSummary = preview.disclosure,
            timeoutMs = preview.timeoutMs,
            maxResponseBytes = preview.maxResponseBytes,
            payloadDigest = "",
            endpointIdentity = preview.endpointIdentity,
            maxCompletionTokens = preview.maxCompletionTokens
        )

    private fun digest(proposal: ProviderBrokerProposal): String {
        val messages = JSONArray()
        proposal.messages.forEach { messages.put(JSONObject().put("role", it.role).put("content", it.content)) }
        val payload = JSONObject()
            .put("providerId", proposal.providerId)
            .put("modelId", proposal.modelId)
            .put("messages", messages)
            .put("dataSummary", proposal.dataSummary)
            .apply { proposal.endpointIdentity?.let { put("endpointIdentity", it) } }
            .put("limits", JSONObject()
                .put("timeoutMs", proposal.timeoutMs)
                .put("maxResponseBytes", proposal.maxResponseBytes)
                .put("maxCompletionTokens", proposal.maxCompletionTokens))
        return MessageDigest.getInstance("SHA-256")
            .digest(canonical(payload).toByteArray(StandardCharsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }

    private fun canonical(value: Any?): String = when (value) {
        null, JSONObject.NULL -> "null"
        is JSONObject -> value.keys().asSequence().toList().sorted().joinToString(
            prefix = "{", postfix = "}"
        ) { key -> JSONObject.quote(key) + ":" + canonical(value.get(key)) }
        is JSONArray -> (0 until value.length()).joinToString(prefix = "[", postfix = "]") {
            canonical(value.get(it))
        }
        is String -> JSONObject.quote(value)
        is Number, is Boolean -> value.toString()
        else -> throw IllegalArgumentException("QX_SYNTHETIC_TRIAL_INVALID")
    }

    companion object {
        const val PROVIDER_ID = "groq"
        const val MODEL_ID = "openai/gpt-oss-120b"
        const val ENDPOINT_IDENTITY = "https://api.groq.com/openai/v1/chat/completions"
        const val SYNTHETIC_PROMPT = "اكتب جملة عربية قصيرة تشرح معنى الطاقة المتجددة."
        const val REQUEST_TIMEOUT_MS = 30_000
        const val MAX_RESPONSE_BYTES = 16 * 1024
        const val MAX_COMPLETION_TOKENS = 256
        const val MAX_PROMPT_BYTES = 512
        private const val DISCLOSURE =
            "وفق مراجعة لوحة Groq بتاريخ 2026-12-22: الخطة الظاهرة Free بسعر \$0؛ " +
            "الحدود المعروضة لهذا النموذج 10 RPM و100 RPD و8K TPM و200K TPD. " +
            "Global ZDR وInference APIs ZDR ظاهران كمفعّلين؛ حالة وسيلة الدفع غير ظاهرة. " +
            "يُسمح بمحاولة اصطناعية واحدة ضمن الحدود المجانية فقط، دون ترقية أو شراء أو إعادة محاولة. " +
            "لن تُرسل محادثات سابقة أو ملفات أو نتائج أدوات أو بيانات شخصية. هذا ليس تفعيلًا للمحادثة العادية."

        private fun createRequestId(): String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(SecureRandom()::nextBytes))
    }
}
