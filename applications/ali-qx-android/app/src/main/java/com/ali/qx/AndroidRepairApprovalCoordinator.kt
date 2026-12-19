package com.ali.qx

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

internal data class RepairApprovalChangePrompt(
    val relativePath: String,
    val mode: String,
    val rationale: String,
    val expectedContentDigest: String?,
    val currentContent: String?,
    val proposedContent: String,
    val proposedContentDigest: String
)

internal data class RepairApprovalTestPrompt(
    val name: String,
    val purpose: String
)

internal data class RepairApprovalPrompt(
    val projectId: String,
    val projectTitle: String,
    val projectDigest: String,
    val proposalId: String,
    val basis: String,
    val risk: String,
    val tests: List<RepairApprovalTestPrompt>,
    val changes: List<RepairApprovalChangePrompt>
)

internal class AndroidRepairApprovalCoordinator(
    private val store: ProjectStore,
    private val signer: RepairApprovalSigning,
    private val approvalHandler: (RepairApprovalPrompt) -> Boolean,
    private val clockMillis: () -> Long = { System.nanoTime() / 1_000_000L }
) {
    private val workspaceAdapter = AndroidProjectWorkspaceAdapter(store)
    private val pending = ConcurrentHashMap<String, PendingApproval>()

    @Synchronized
    fun publicKey(): Map<String, Any?> = mapOf("publicKey" to signer.publicKeyPem())

    @Synchronized
    fun requestApproval(body: Map<String, Any?>): Map<String, Any?> {
        cleanupExpired()
        if (pending.size >= MAX_PENDING_APPROVALS) {
            fail(429, "repair_approval_busy", "Another repair approval is already pending")
        }
        val project = objectMap(body["project"], "project")
        val proposal = objectMap(body["proposal"], "proposal")
        val challenge = objectMap(body["challenge"], "challenge")
        val serializedChallenge = string(body, "serializedChallenge")
        val projectId = string(project, "projectId")
        val projectDigest = string(project, "digest")
        val projectTitle = string(project, "title")
        val proposalId = string(proposal, "id")
        if (!PROPOSAL_ID.matches(proposalId) ||
            proposal["schemaVersion"] != "1.0.0" ||
            proposal["projectDigest"] != projectDigest ||
            proposal["status"] != "proposed" ||
            proposal["application"] != "not_applied" ||
            proposal["risk"] !in setOf("low", "medium", "high") ||
            (proposal["basis"] as? String).isNullOrBlank() ||
            !DIAGNOSTIC_ID.matches(proposal["diagnosticId"] as? String ?: "")) {
            fail(400, "repair_proposal_invalid", "Repair proposal is malformed, stale, or already applied")
        }
        val proposalBase = mapOf(
            "schemaVersion" to proposal["schemaVersion"],
            "diagnosticId" to proposal["diagnosticId"],
            "projectDigest" to proposal["projectDigest"],
            "basis" to proposal["basis"],
            "risk" to proposal["risk"],
            "status" to proposal["status"],
            "changes" to proposal["changes"],
            "tests" to proposal["tests"],
            "application" to proposal["application"]
        )
        val expectedProposalId = "qxrepair:" + digestRaw(canonicalJson(proposalBase)).removePrefix("sha256:")
        if (proposalId != expectedProposalId) {
            fail(400, "repair_proposal_digest_invalid", "Repair proposal content does not match its identifier")
        }

        val approved = store.readApprovedProjectModel(projectId)
            ?: fail(403, "workspace_project_not_approved", "Project is not currently approved")
        if (approved.digest != projectDigest || approved.title != projectTitle) {
            fail(409, "repair_project_stale", "Project approval or digest changed before repair review")
        }

        validateChallenge(challenge, serializedChallenge, projectId, projectDigest, proposalId)
        val changes = normalizeChanges(body["changes"])
        val proposalChanges = listValue(proposal["changes"], "proposal.changes")
        if (proposalChanges.size != changes.size ||
            proposalChanges.indices.any { index ->
                string(objectMap(proposalChanges[index], "proposal change"), "filePath") != changes[index].relativePath
            }) {
            fail(400, "repair_changes_mismatch", "Repair change paths do not match the proposal")
        }

        val changesDigest = changeSetDigest(changes)
        if (challenge["changesDigest"] != changesDigest) {
            fail(400, "repair_challenge_mismatch", "Approval challenge does not match the exact proposed file contents")
        }

        val promptChanges = changes.mapIndexed { index, change ->
            val proposalChange = objectMap(proposalChanges[index], "proposal change")
            val currentContent = when (change.mode) {
                "create" -> {
                    if (store.listProjectEntries(projectId).any { it.name == change.relativePath }) {
                        fail(409, "repair_target_exists", "A create target already exists: " + change.relativePath)
                    }
                    null
                }
                "replace" -> {
                    val current = try {
                        workspaceAdapter.readFile(projectId, projectDigest, change.relativePath)
                    } catch (error: Exception) {
                        fail(409, "repair_target_unreadable", "Cannot verify the current file before approval")
                    }
                    if (current.contentDigest != change.expectedContentDigest) {
                        fail(409, "repair_target_stale", "A file changed since the repair preview: " + change.relativePath)
                    }
                    current.content
                }
                else -> fail(400, "repair_change_mode_invalid", "Repair change mode is not supported")
            }
            RepairApprovalChangePrompt(
                relativePath = change.relativePath,
                mode = change.mode,
                rationale = (proposalChange["rationale"] as? String ?: "").take(1000),
                expectedContentDigest = change.expectedContentDigest,
                currentContent = currentContent,
                proposedContent = change.content,
                proposedContentDigest = change.contentDigest
            )
        }

        val tests = listValue(proposal["tests"], "proposal.tests").map { item ->
            val test = objectMap(item, "proposal test")
            RepairApprovalTestPrompt(
                name = string(test, "name").take(160),
                purpose = string(test, "purpose").take(1000)
            )
        }
        if (tests.isEmpty() || tests.size > 30) {
            fail(400, "repair_tests_invalid", "Repair proposal must include 1 to 30 test descriptions")
        }
        val prompt = RepairApprovalPrompt(
            projectId = projectId,
            projectTitle = projectTitle,
            projectDigest = projectDigest,
            proposalId = proposalId,
            basis = (proposal["basis"] as? String ?: "").take(2000),
            risk = (proposal["risk"] as? String ?: "").take(2000),
            tests = tests,
            changes = promptChanges
        )
        val approvedByOwner = try {
            approvalHandler(prompt)
        } catch (_: Exception) {
            false
        }
        if (!approvedByOwner) return mapOf("approved" to false)

        val signature = signer.sign(serializedChallenge)
        if (!signer.verify(serializedChallenge, signature)) {
            fail(500, "repair_signer_invalid", "Repair approval signer failed its self-verification")
        }
        val challengeId = string(challenge, "challengeId")
        val state = PendingApproval(
            projectId = projectId,
            projectDigest = projectDigest,
            serializedChallenge = serializedChallenge,
            signature = signature,
            changes = changes.associateBy { it.relativePath },
            expiresAt = clockMillis() + APPROVAL_LIFETIME_MS
        )
        if (pending.putIfAbsent(challengeId, state) != null) {
            fail(409, "repair_challenge_replayed", "Repair approval challenge was already used")
        }
        return mapOf("approved" to true, "signature" to signature)
    }

    @Synchronized
    fun applyRepairFile(projectId: String, body: Map<String, Any?>): Map<String, Any?> {
        val challengeId = string(body, "challengeId")
        val state = pending[challengeId]
            ?: fail(403, "repair_approval_missing", "No matching approved repair challenge is active")
        if (clockMillis() >= state.expiresAt) {
            pending.remove(challengeId)
            fail(410, "repair_approval_expired", "Repair approval expired; request a new confirmation")
        }
        if (projectId != state.projectId ||
            string(body, "projectDigest") != state.projectDigest) {
            fail(403, "repair_approval_mismatch", "Repair request does not match the approved project")
        }
        val signature = string(body, "signature")
        if (!constantTimeEquals(signature, state.signature) ||
            !signer.verify(state.serializedChallenge, signature)) {
            fail(403, "repair_signature_invalid", "Repair approval signature is invalid")
        }
        val relativePath = string(body, "relativePath")
        val change = state.changes[relativePath]
            ?: fail(403, "repair_change_not_approved", "This file was not included in the approved change set")
        if (relativePath in state.appliedPaths) {
            fail(409, "repair_change_replayed", "This approved file change was already applied")
        }
        val mode = string(body, "mode")
        val content = string(body, "content")
        val expectedContentDigest = body["expectedContentDigest"] as? String
        if (mode != change.mode || content != change.content ||
            expectedContentDigest != change.expectedContentDigest ||
            digestRaw(content) != change.contentDigest) {
            fail(403, "repair_change_mismatch", "Repair file content differs from the exact approved preview")
        }
        val approved = store.readApprovedProjectModel(projectId)
            ?: fail(403, "workspace_project_not_approved", "Project approval is no longer valid")
        if (approved.digest != state.projectDigest) {
            pending.remove(challengeId)
            fail(409, "repair_project_stale", "Project changed after repair approval")
        }

        val receipt = try {
            workspaceAdapter.applyApprovedChange(
                projectId = projectId,
                expectedProjectDigest = state.projectDigest,
                relativePath = relativePath,
                content = content,
                mode = mode,
                expectedContentDigest = expectedContentDigest,
                ownerConfirmed = true
            )
        } catch (error: Exception) {
            pending.remove(challengeId)
            fail(409, "repair_write_rejected", (error.message ?: "Approved repair write was rejected").take(300))
        }
        state.appliedPaths.add(relativePath)
        if (state.appliedPaths.size == state.changes.size) pending.remove(challengeId)
        return mapOf(
            "relativePath" to receipt.relativePath,
            "contentDigest" to receipt.contentDigest,
            "backupId" to receipt.backupId,
            "publicationMode" to receipt.publicationMode
        )
    }

    @Synchronized
    fun close() {
        pending.clear()
    }

    private fun validateChallenge(
        challenge: Map<String, Any?>,
        serialized: String,
        projectId: String,
        projectDigest: String,
        proposalId: String
    ) {
        val expectedKeys = setOf(
            "schemaVersion", "challengeId", "projectId",
            "projectDigest", "proposalId", "changesDigest"
        )
        if (challenge.keys != expectedKeys ||
            challenge["schemaVersion"] != "1.0.0" ||
            challenge["projectId"] != projectId ||
            challenge["projectDigest"] != projectDigest ||
            challenge["proposalId"] != proposalId) {
            fail(400, "repair_challenge_invalid", "Repair approval challenge fields are invalid")
        }
        val challengeId = string(challenge, "challengeId")
        if (!UUID_PATTERN.matches(challengeId) ||
            !DIGEST_PATTERN.matches(string(challenge, "changesDigest"))) {
            fail(400, "repair_challenge_invalid", "Repair approval challenge identifiers are invalid")
        }
        if (canonicalJson(challenge) != serialized) {
            fail(400, "repair_challenge_noncanonical", "Repair approval challenge is not canonical JSON")
        }
    }

    private fun normalizeChanges(value: Any?): List<ApprovedChange> {
        val raw = listValue(value, "changes")
        if (raw.isEmpty() || raw.size > MAX_CHANGES) {
            fail(400, "repair_changes_invalid", "Repair must contain between 1 and $MAX_CHANGES files")
        }
        var totalBytes = 0
        val seen = HashSet<String>()
        return raw.map { item ->
            val change = objectMap(item, "change")
            val expectedKeys = setOf(
                "relativePath", "mode", "content",
                "expectedContentDigest", "contentDigest"
            )
            if (change.keys != expectedKeys) {
                fail(400, "repair_change_invalid", "Repair change fields are invalid")
            }
            val relativePath = string(change, "relativePath")
            if (!isSafeRelativePath(relativePath) || !seen.add(relativePath)) {
                fail(403, "repair_sensitive_path_blocked", "Repair path is unsafe or duplicated")
            }
            val mode = string(change, "mode")
            if (mode != "create" && mode != "replace") {
                fail(400, "repair_change_mode_invalid", "Repair mode must be create or replace")
            }
            val content = string(change, "content")
            val size = content.toByteArray(StandardCharsets.UTF_8).size
            if (size > MAX_FILE_BYTES) {
                fail(413, "repair_file_too_large", "Each mobile repair file is limited to $MAX_FILE_BYTES bytes")
            }
            totalBytes += size
            if (totalBytes > MAX_TOTAL_CHANGE_BYTES) {
                fail(413, "repair_change_set_too_large", "Mobile repair changes are limited to $MAX_TOTAL_CHANGE_BYTES bytes total")
            }
            val expected = change["expectedContentDigest"] as? String
            if ((mode == "create" && expected != null) ||
                (mode == "replace" && (expected == null || !DIGEST_PATTERN.matches(expected)))) {
                fail(400, "repair_expected_digest_invalid", "Repair expected-content digest does not match its mode")
            }
            val contentDigest = string(change, "contentDigest")
            if (contentDigest != digestRaw(content)) {
                fail(400, "repair_content_digest_invalid", "Repair content digest does not match the supplied content")
            }
            ApprovedChange(relativePath, mode, content, expected, contentDigest)
        }
    }

    private fun changeSetDigest(changes: List<ApprovedChange>): String {
        val digestInput = changes.map { change ->
            mapOf(
                "relativePath" to change.relativePath,
                "mode" to change.mode,
                "expectedContentDigest" to change.expectedContentDigest,
                "contentDigest" to change.contentDigest
            )
        }
        return digestCanonical(digestInput)
    }

    private fun objectMap(value: Any?, field: String): Map<String, Any?> {
        val map = value as? Map<*, *> ?: fail(400, "repair_payload_invalid", "$field must be an object")
        if (map.keys.any { it !is String }) fail(400, "repair_payload_invalid", "$field has invalid keys")
        @Suppress("UNCHECKED_CAST")
        return map as Map<String, Any?>
    }

    private fun listValue(value: Any?, field: String): List<Any?> =
        value as? List<*> ?: fail(400, "repair_payload_invalid", "$field must be an array")

    private fun string(map: Map<String, Any?>, key: String): String =
        map[key] as? String ?: fail(400, "repair_payload_invalid", "$key must be a string")

    private fun isSafeRelativePath(value: String): Boolean {
        if (value.isBlank() || value.length > 255 || value != value.trim() ||
            value.startsWith("/") || value.startsWith("\\\\") ||
            Regex("^[A-Za-z]:").containsMatchIn(value) || value.contains('\\\\')) return false
        val segments = value.split('/')
        if (segments.any { it.isBlank() || it == "." || it == ".." }) return false
        val lower = segments.map { it.lowercase() }
        val blocked = setOf(
            ".git", ".qx-workspace", ".qx-project.json", ".ssh", ".aws", ".azure",
            ".kube", ".docker", "secrets", "secret", "credentials", "credential"
        )
        if (lower.any { it in blocked }) return false
        val name = lower.last()
        if (name.matches(Regex("^\\.env(?:\\..*)?$")) ||
            name in setOf(".npmrc", ".pypirc", ".netrc", ".git-credentials",
                "id_rsa", "id_ed25519", "authorized_keys", "known_hosts") ||
            name.matches(Regex("^(?:credentials|service-account)(?:[-_.].*)?\\.json$")) ||
            name.matches(Regex("^(?:key|keystore|signing)(?:[-_].*)?\\.properties$")) ||
            name == "gradle.properties" ||
            name.matches(Regex(".*\\.(?:pem|key|p12|pfx|jks|keystore|p8|p7b|p7c|der)$"))) {
            return false
        }
        val sensitive = Regex("(?i)(?:^|[-_.])(?:secret|token|password|credential|private[-_]key)(?:[-_.]|$)")
        return segments.none { sensitive.containsMatchIn(it) }
    }

    private fun cleanupExpired() {
        val now = clockMillis()
        pending.entries.removeIf { now >= it.value.expiresAt }
    }

    private fun digestRaw(value: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
        return "sha256:" + bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
    }

    private fun digestCanonical(value: Any?): String = digestRaw(canonicalJson(value))

    private fun canonicalJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> quote(value)
        is Boolean -> if (value) "true" else "false"
        is Number -> value.toString()
        is List<*> -> value.joinToString(prefix = "[", postfix = "]") { canonicalJson(it) }
        is Map<*, *> -> value.entries
            .sortedBy { it.key as String }
            .joinToString(prefix = "{", postfix = "}") { (key, item) ->
                quote(key as String) + ":" + canonicalJson(item)
            }
        else -> fail(400, "repair_payload_invalid", "Unsupported canonical JSON value")
    }

    private fun quote(value: String): String = buildString {
        append('"')
        value.forEach { char ->
            when (char) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\b' -> append("\\b")
                '\u000c' -> append("\\f")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (char.code < 0x20) {
                    append("\\u").append(char.code.toString(16).padStart(4, '0'))
                } else append(char)
            }
        }
        append('"')
    }

    private fun constantTimeEquals(left: String, right: String): Boolean =
        MessageDigest.isEqual(left.toByteArray(StandardCharsets.UTF_8), right.toByteArray(StandardCharsets.UTF_8))

    private data class ApprovedChange(
        val relativePath: String,
        val mode: String,
        val content: String,
        val expectedContentDigest: String?,
        val contentDigest: String
    )

    private data class PendingApproval(
        val projectId: String,
        val projectDigest: String,
        val serializedChallenge: String,
        val signature: String,
        val changes: Map<String, ApprovedChange>,
        val expiresAt: Long,
        val appliedPaths: MutableSet<String> = mutableSetOf()
    )

    private fun fail(status: Int, code: String, message: String): Nothing =
        throw AndroidWorkspaceBridgeException(status, code, message)

    companion object {
        private const val MAX_PENDING_APPROVALS = 1
        private const val APPROVAL_LIFETIME_MS = 120_000L
        private const val MAX_CHANGES = 10
        private const val MAX_FILE_BYTES = 16 * 1024
        private const val MAX_TOTAL_CHANGE_BYTES = 32 * 1024
        private val UUID_PATTERN = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
        private val PROPOSAL_ID = Regex("^qxrepair:[a-f0-9]{64}$")
        private val DIAGNOSTIC_ID = Regex("^qxdiag:[a-f0-9]{64}$")
        private val DIGEST_PATTERN = Regex("^sha256:[a-f0-9]{64}$")
    }
}


internal class AndroidWorkspaceBridgeException(
    val status: Int,
    val code: String,
    message: String
) : RuntimeException(message)
