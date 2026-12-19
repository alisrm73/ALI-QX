package com.ali.qx

import java.net.URI
import java.security.MessageDigest
import java.util.UUID

internal interface AndroidWorkspaceRepairSigner {
    fun publicKeyPem(): String
    fun sign(serializedChallenge: String): String
}

internal data class AndroidWorkspaceRepairChange(
    val relativePath: String,
    val mode: String,
    val content: String,
    val expectedContentDigest: String?,
    val originalContent: String? = null
)

internal data class AndroidWorkspaceRepairApprovalRequest(
    val projectId: String,
    val projectTitle: String,
    val projectDigest: String,
    val proposal: Map<String, Any?>,
    val changes: List<AndroidWorkspaceRepairChange>,
    val serializedChallenge: String
)

internal class AndroidWorkspaceRepairDispatcher(
    private val store: ProjectStore,
    private val signer: AndroidWorkspaceRepairSigner?,
    private val approvalHost: ((AndroidWorkspaceRepairApprovalRequest) -> Boolean)?
) {
    private data class PendingApproval(
        val projectId: String,
        val signature: String,
        val projectDigest: String,
        val changes: MutableMap<String, AndroidWorkspaceRepairChange>
    )

    private val pending = mutableMapOf<String, PendingApproval>()
    private val adapter = AndroidProjectWorkspaceAdapter(store)

    fun dispatch(request: AndroidWorkspaceBridgeRequest): AndroidWorkspaceBridgeResponse? {
        val uri = runCatching { URI(request.path) }.getOrNull() ?: return null
        return when (uri.path) {
            "/v1/approval/public-key" -> {
                if (request.method != "GET" || request.bodyPresent) {
                    response(405, error("workspace_method_not_allowed", "This route accepts GET only"))
                } else {
                    val pem = signer?.publicKeyPem()
                        ?: return response(503, error("workspace_signer_unavailable", "Ed25519 approval signing is unavailable"))
                    response(200, mapOf("publicKey" to pem))
                }
            }
            "/v1/approval/request" -> {
                if (request.method != "POST" || !request.bodyPresent || request.body == null) {
                    response(405, error("workspace_method_not_allowed", "This route requires a bounded POST body"))
                } else {
                    runCatching { requestApproval(request.body) }.fold(
                        onSuccess = { response(200, it) },
                        onFailure = { response(400, error("workspace_approval_invalid", safeMessage(it))) }
                    )
                }
            }
            else -> {
                val match = Regex("^/v1/projects/([^/]+)/repair-file$").matchEntire(uri.path)
                    ?: return null
                if (request.method != "POST" || !request.bodyPresent || request.body == null) {
                    response(405, error("workspace_method_not_allowed", "This route requires a bounded POST body"))
                } else {
                    val projectId = match.groupValues[1]
                    runCatching { applyApprovedFile(projectId, request.body) }.fold(
                        onSuccess = { response(200, it) },
                        onFailure = { response(403, error("workspace_repair_denied", safeMessage(it))) }
                    )
                }
            }
        }
    }

    private fun requestApproval(body: Map<String, Any?>): Map<String, Any?> {
        require(body.keys == setOf("project", "proposal", "changes", "serializedChallenge")) {
            "طلب الموافقة يحتوي على حقول غير متوقعة"
        }
        val project = body["project"] as? Map<*, *> ?: error("بيانات المشروع غير صالحة")
        require(project.keys == setOf("projectId", "title", "digest")) {
            "بيانات المشروع تحتوي على حقول غير متوقعة"
        }
        val projectId = project["projectId"] as? String ?: error("معرّف المشروع غير صالح")
        val projectTitle = project["title"] as? String ?: error("اسم المشروع غير صالح")
        val projectDigest = project["digest"] as? String ?: error("بصمة المشروع غير صالحة")
        require(DIGEST.matches(projectDigest)) { "بصمة المشروع غير صالحة" }
        val approved = store.readApprovedProjectModel(projectId)
            ?: error("المشروع غير معتمد حالياً")
        require(approved.title == projectTitle && approved.digest == projectDigest) {
            "تغير اعتماد المشروع منذ إعداد طلب الإصلاح"
        }

        val proposal = body["proposal"] as? Map<String, Any?> ?: error("مقترح الإصلاح غير صالح")
        validateProposal(proposal, projectDigest)
        val rawChanges = body["changes"] as? List<*> ?: error("قائمة التغييرات غير صالحة")
        require(rawChanges.isNotEmpty() && rawChanges.size <= MAX_CHANGES) {
            "يجب أن يحتوي الإصلاح على تغيير واحد إلى 20 تغييراً"
        }
        var totalReviewBytes = 0
        val changes = rawChanges.map { raw ->
            val item = raw as? Map<*, *> ?: error("أحد تغييرات الإصلاح غير صالح")
            require(item.keys == setOf("relativePath", "mode", "content", "expectedContentDigest")) {
                "تغيير الإصلاح يحتوي على حقول غير متوقعة"
            }
            val path = item["relativePath"] as? String ?: error("مسار الإصلاح غير صالح")
            val mode = item["mode"] as? String ?: error("نوع الإصلاح غير صالح")
            val content = item["content"] as? String ?: error("محتوى الإصلاح غير صالح")
            val expected = item["expectedContentDigest"] as? String
            require(isSafeRelativePath(path) && path.endsWith(".qx") && path != ".qx-project.json") {
                "مسار الإصلاح غير مسموح"
            }
            require(mode == "create" || mode == "replace") { "نوع الإصلاح غير مسموح" }
            require((mode == "create" && item["expectedContentDigest"] == null) ||
                (mode == "replace" && expected != null && DIGEST.matches(expected))) {
                "شرط بصمة الملف لا يطابق نوع الإصلاح"
            }
            val newBytes = content.toByteArray(Charsets.UTF_8).size
            require(newBytes <= MAX_FILE_BYTES) { "ملف الإصلاح يتجاوز الحد المسموح" }
            totalReviewBytes += newBytes
            var originalContent: String? = null
            if (mode == "replace") {
                val current = store.readProjectFile(projectId, path)
                require(digest(current) == expected) { "تغير الملف منذ المعاينة: $path" }
                originalContent = current
                totalReviewBytes += current.toByteArray(Charsets.UTF_8).size
            } else {
                require(store.listProjectFiles(projectId).none { it.name == path }) {
                    "ملف الإنشاء موجود مسبقاً: $path"
                }
            }
            require(totalReviewBytes <= MAX_APPROVAL_BYTES) {
                "مجموع المحتوى السابق والجديد يتجاوز حد المراجعة الآمنة داخل التطبيق"
            }
            AndroidWorkspaceRepairChange(path, mode, content, expected, originalContent)
        }
        require(changes.map { it.relativePath }.distinct().size == changes.size) {
            "مسارات تغييرات الإصلاح يجب أن تكون فريدة"
        }
        validateProposalPaths(proposal, changes)
        val serializedChallenge = body["serializedChallenge"] as? String
            ?: error("تحدي الموافقة غير صالح")
        require(serializedChallenge.toByteArray(Charsets.UTF_8).size <= MAX_CHALLENGE_BYTES) {
            "تحدي الموافقة يتجاوز الحد المسموح"
        }
        val challenge = parseJsonObject(serializedChallenge)
        require(challenge.keys == setOf(
            "schemaVersion", "challengeId", "projectId", "projectDigest", "proposalId", "changesDigest"
        )) { "حقول تحدي الموافقة غير صالحة" }
        require(canonicalJson(challenge) == serializedChallenge) {
            "صيغة تحدي الموافقة ليست الصيغة القانونية المتوقعة"
        }
        val challengeId = challenge["challengeId"] as? String ?: error("معرّف تحدي الموافقة غير صالح")
        require(UUID.fromString(challengeId).toString() == challengeId) {
            "معرّف تحدي الموافقة غير صالح"
        }
        require(challenge["schemaVersion"] == "1.0.0" &&
            challenge["projectId"] == projectId &&
            challenge["projectDigest"] == projectDigest &&
            challenge["proposalId"] == proposal["id"] &&
            challenge["changesDigest"] == changeSetDigest(changes)) {
            "تحدي الموافقة لا يطابق المشروع أو المقترح أو المحتوى الدقيق"
        }
        val approvalRequest = AndroidWorkspaceRepairApprovalRequest(
            projectId, projectTitle, projectDigest, proposal, changes, serializedChallenge
        )
        val accepted = approvalHost?.invoke(approvalRequest) == true
        if (!accepted) return mapOf("approved" to false)
        val signature = signer?.sign(serializedChallenge)
            ?: error("مفتاح توقيع الموافقة غير متاح")
        require(SIGNATURE.matches(signature)) { "توقيع الموافقة الناتج غير صالح" }
        synchronized(pending) {
            pending[challengeId] = PendingApproval(
                projectId,
                signature,
                projectDigest,
                changes.associateByTo(mutableMapOf()) { it.relativePath }
            )
        }
        return mapOf("approved" to true, "signature" to signature)
    }

    private fun applyApprovedFile(projectId: String, body: Map<String, Any?>): Map<String, Any?> {
        require(body.keys == setOf(
            "challengeId", "signature", "projectDigest", "relativePath",
            "mode", "content", "expectedContentDigest"
        )) { "طلب تطبيق الإصلاح يحتوي على حقول غير متوقعة" }
        val challengeId = body["challengeId"] as? String ?: error("معرّف الموافقة غير صالح")
        val signature = body["signature"] as? String ?: error("توقيع الموافقة غير صالح")
        val projectDigest = body["projectDigest"] as? String ?: error("بصمة المشروع غير صالحة")
        val relativePath = body["relativePath"] as? String ?: error("مسار الملف غير صالح")
        val mode = body["mode"] as? String ?: error("نوع الإصلاح غير صالح")
        val content = body["content"] as? String ?: error("محتوى الإصلاح غير صالح")
        val expectedDigest = body["expectedContentDigest"] as? String
        val approval = synchronized(pending) { pending[challengeId] }
            ?: error("الموافقة غير موجودة أو استُخدمت مسبقاً")
        require(approval.projectId == projectId &&
            constantTimeEquals(approval.signature, signature) &&
            approval.projectDigest == projectDigest) {
            "التوقيع أو بصمة المشروع لا يطابقان الموافقة"
        }
        val approvedChange = approval.changes[relativePath]
            ?: error("الملف غير مشمول في الموافقة")
        require(approvedChange.mode == mode && approvedChange.content == content &&
            approvedChange.expectedContentDigest == expectedDigest) {
            "محتوى الملف أو نوع التغيير يختلف عن النسخة التي وافق عليها المالك"
        }
        val receipt = adapter.applyRepairFile(
            projectId = projectId,
            expectedProjectDigest = projectDigest,
            relativePath = relativePath,
            mode = mode,
            content = content,
            expectedContentDigest = expectedDigest,
            ownerConfirmed = true
        )
        synchronized(pending) {
            val current = pending[challengeId]
            current?.changes?.remove(relativePath)
            if (current == null || current.changes.isEmpty()) pending.remove(challengeId)
        }
        return mapOf(
            "relativePath" to receipt.relativePath,
            "contentDigest" to receipt.contentDigest,
            "backupId" to receipt.backupId,
            "publicationMode" to receipt.publicationMode
        )
    }

    private fun validateProposal(proposal: Map<String, Any?>, projectDigest: String) {
        require(proposal.keys == setOf(
            "schemaVersion", "id", "diagnosticId", "projectDigest", "basis",
            "risk", "status", "changes", "tests", "application"
        )) { "مقترح الإصلاح يحتوي على حقول غير متوقعة" }
        val basis = proposal["basis"] as? String ?: error("أساس الإصلاح غير صالح")
        val diagnosticId = proposal["diagnosticId"] as? String ?: error("معرّف التشخيص غير صالح")
        val proposedChanges = proposal["changes"] as? List<*> ?: error("قائمة تغييرات المقترح غير صالحة")
        val tests = proposal["tests"] as? List<*> ?: error("قائمة الاختبارات غير صالحة")
        require(proposal["schemaVersion"] == "1.0.0" &&
            proposal["projectDigest"] == projectDigest &&
            proposal["status"] == "proposed" &&
            proposal["application"] == "not_applied" &&
            (proposal["risk"] as? String) in setOf("low", "medium", "high") &&
            basis.isNotBlank() && basis.length <= 4000 &&
            DIAGNOSTIC_ID.matches(diagnosticId) &&
            proposedChanges.isNotEmpty() && proposedChanges.size <= MAX_CHANGES &&
            tests.isNotEmpty() && tests.size <= MAX_CHANGES) {
            "مقترح الإصلاح غير صالح أو قديم"
        }
        proposedChanges.forEach { raw ->
            val item = raw as? Map<*, *> ?: error("تفاصيل تغيير المقترح غير صالحة")
            require(item.keys == setOf("filePath", "scope", "lineRange", "rationale") &&
                item["filePath"] is String &&
                (item["scope"] as? String)?.isNotBlank() == true &&
                (item["rationale"] as? String)?.isNotBlank() == true) {
                "تفاصيل تغيير المقترح غير مكتملة أو تحتوي على حقول غير متوقعة"
            }
        }
        tests.forEach { raw ->
            val item = raw as? Map<*, *> ?: error("تفاصيل اختبار المقترح غير صالحة")
            require(item.keys == setOf("name", "purpose") &&
                (item["name"] as? String)?.isNotBlank() == true &&
                (item["purpose"] as? String)?.isNotBlank() == true) {
                "تفاصيل اختبار المقترح غير مكتملة أو تحتوي على حقول غير متوقعة"
            }
        }
        val base = linkedMapOf<String, Any?>(
            "schemaVersion" to proposal["schemaVersion"],
            "diagnosticId" to diagnosticId,
            "projectDigest" to proposal["projectDigest"],
            "basis" to basis,
            "risk" to proposal["risk"],
            "status" to proposal["status"],
            "changes" to proposedChanges,
            "tests" to tests,
            "application" to proposal["application"]
        )
        val expectedId = "qxrepair:" + digest(canonicalJson(base)).removePrefix("sha256:")
        require(proposal["id"] == expectedId) { "بصمة مقترح الإصلاح لا تطابق محتواه" }
    }

    private fun validateProposalPaths(
        proposal: Map<String, Any?>,
        changes: List<AndroidWorkspaceRepairChange>
    ) {
        val proposed = proposal["changes"] as? List<*> ?: error("قائمة المقترح غير صالحة")
        val paths = proposed.map { (it as? Map<*, *>)?.get("filePath") as? String
            ?: error("مسار مقترح الإصلاح غير صالح") }
        require(paths == changes.map { it.relativePath }) {
            "مسارات الإصلاح وترتيبها لا يطابقان المقترح المعروض"
        }
    }

    private fun changeSetDigest(changes: List<AndroidWorkspaceRepairChange>): String {
        val normalized = changes.map { change ->
            linkedMapOf<String, Any?>(
                "relativePath" to change.relativePath,
                "mode" to change.mode,
                "expectedContentDigest" to change.expectedContentDigest,
                "contentDigest" to digest(change.content)
            )
        }
        return digest(canonicalJson(normalized))
    }

    private fun parseJsonObject(value: String): Map<String, Any?> =
        ChallengeJsonParser(value).parseStringObject()

    /** Tiny JSON parser for the six-string challenge object; independent of Android org.json stubs. */
    private class ChallengeJsonParser(private val source: String) {
        private var index = 0

        fun parseStringObject(): Map<String, Any?> {
            skipWhitespace()
            expect('{')
            skipWhitespace()
            val result = linkedMapOf<String, Any?>()
            if (peek() == '}') {
                index++
                skipWhitespace()
                require(index == source.length) { "تحدي الموافقة يحتوي على بيانات زائدة" }
                return result
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                skipWhitespace()
                val value = parseString()
                require(!result.containsKey(key)) { "تحدي الموافقة يحتوي على مفتاح مكرر" }
                result[key] = value
                skipWhitespace()
                when (peek()) {
                    ',' -> index++
                    '}' -> {
                        index++
                        break
                    }
                    else -> error("صيغة تحدي الموافقة غير صالحة")
                }
            }
            skipWhitespace()
            require(index == source.length) { "تحدي الموافقة يحتوي على بيانات زائدة" }
            return result
        }

        private fun parseString(): String {
            expect('"')
            val result = StringBuilder()
            while (index < source.length) {
                val ch = source[index++]
                when {
                    ch == '"' -> return result.toString()
                    ch == '\\' -> {
                        require(index < source.length) { "تسلسل هروب JSON غير مكتمل" }
                        when (val escaped = source[index++]) {
                            '"' -> result.append('"')
                            '\\' -> result.append('\\')
                            '/' -> result.append('/')
                            'b' -> result.append('\b')
                            'f' -> result.append('\u000c')
                            'n' -> result.append('\n')
                            'r' -> result.append('\r')
                            't' -> result.append('\t')
                            'u' -> {
                                require(index + 4 <= source.length) { "تسلسل Unicode غير مكتمل" }
                                val hex = source.substring(index, index + 4)
                                val code = hex.toIntOrNull(16)
                                    ?: error("تسلسل Unicode غير صالح")
                                result.append(code.toChar())
                                index += 4
                            }
                            else -> error("تسلسل هروب JSON غير صالح: $escaped")
                        }
                    }
                    ch < ' ' -> error("سلسلة JSON تحتوي على محرف تحكم غير مهروب")
                    else -> result.append(ch)
                }
            }
            error("سلسلة JSON غير مكتملة")
        }

        private fun skipWhitespace() {
            while (index < source.length && source[index] in charArrayOf(' ', '\n', '\r', '\t')) {
                index++
            }
        }

        private fun expect(expected: Char) {
            require(peek() == expected) { "صيغة تحدي الموافقة غير صالحة" }
            index++
        }

        private fun peek(): Char? = source.getOrNull(index)
    }

    private fun canonicalJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> quote(value)
        is Boolean -> value.toString()
        is Number -> value.toString()
        is Map<*, *> -> value.entries.map { (key, item) ->
            (key as? String ?: error("مفتاح JSON غير صالح")) to item
        }.sortedBy { it.first }.joinToString(",", "{", "}") { (key, item) ->
            quote(key) + ":" + canonicalJson(item)
        }
        is List<*> -> value.joinToString(",", "[", "]") { canonicalJson(it) }
        else -> error("نوع JSON غير مدعوم")
    }

    private fun quote(value: String): String = buildString {
        append('"')
        value.forEach { ch ->
            when (ch) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\b' -> append("\\b")
                '\u000c' -> append("\\f")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (ch < ' ') append("\\u").append(ch.code.toString(16).padStart(4, '0'))
                    else append(ch)
            }
        }
        append('"')
    }

    private fun isSafeRelativePath(value: String): Boolean {
        if (value.isBlank() || value.length > 255 || value.startsWith("/") ||
            value.contains('\\') || value.split('/').any { it.isBlank() || it == "." || it == ".." }) return false
        val parts = value.split('/').map { it.lowercase() }
        val blocked = setOf(".git", ".qx-workspace", ".ssh", ".aws", ".azure", ".kube",
            ".docker", "secrets", "secret", "credentials", "credential")
        if (parts.any { it in blocked }) return false
        val name = parts.last()
        return parts.none { SENSITIVE_NAME.containsMatchIn(it) } &&
            !name.startsWith(".env") && !name.endsWith(".keystore") &&
            !name.endsWith(".jks") && !name.endsWith(".pem") &&
            !name.endsWith(".key") && !name.endsWith(".properties")
    }

    private fun digest(value: String): String = digest(value.toByteArray(Charsets.UTF_8))

    private fun digest(bytes: ByteArray): String {
        val hash = MessageDigest.getInstance("SHA-256").digest(bytes)
        return "sha256:" + hash.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
    }

    private fun constantTimeEquals(expected: String, actual: String): Boolean =
        MessageDigest.isEqual(expected.toByteArray(Charsets.UTF_8), actual.toByteArray(Charsets.UTF_8))

    private fun response(status: Int, body: Map<String, Any?>) =
        AndroidWorkspaceBridgeResponse(status, body)

    private fun error(code: String, message: String): Map<String, Any?> =
        mapOf("error" to code, "message" to message)

    private fun safeMessage(error: Throwable): String =
        (error.message ?: "Workspace repair request failed").take(300)

    companion object {
        private const val MAX_CHANGES = 20
        private const val MAX_FILE_BYTES = 1024 * 1024
        private const val MAX_APPROVAL_BYTES = 96 * 1024
        private const val MAX_CHALLENGE_BYTES = 16 * 1024
        private val DIGEST = Regex("sha256:[0-9a-f]{64}")
        private val DIAGNOSTIC_ID = Regex("qxdiag:[0-9a-f]{64}")
        private val SIGNATURE = Regex("[A-Za-z0-9_-]{86}")
        private val SENSITIVE_NAME = Regex("(?i)(?:^|[-_.])(?:secret|token|password|credential|private[-_]key)(?:[-_.]|$)")
    }
}
