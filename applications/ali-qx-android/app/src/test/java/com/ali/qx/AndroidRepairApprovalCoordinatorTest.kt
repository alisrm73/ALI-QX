package com.ali.qx

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.SecretKey

class AndroidRepairApprovalCoordinatorTest {
    private lateinit var root: File
    private lateinit var store: ProjectStore
    private lateinit var project: LocalProject
    private lateinit var approvedDigest: String
    private lateinit var oldContent: String
    private lateinit var oldContentDigest: String
    private lateinit var signer: TestSigner
    private var now = 10_000L

    @Before
    fun setUp() {
        root = Files.createTempDirectory("qx-repair-approval").toFile()
        store = ProjectStore(root)
        project = store.createProject("Repair approval test")
        approvedDigest = ProjectStoreTest.projectModelDigest(
            project.id, 1L, "Repair approval test", "android"
        )
        store.saveProjectModel(
            project.id,
            ProjectStoreTest.projectModelJson(
                project.id, approvedDigest.substring(7), 1L, "approved",
                approvedDigest.substring(7), "Repair approval test", "android"
            ),
            null
        )
        val current = AndroidProjectWorkspaceAdapter(store).readFile(
            project.id, approvedDigest, "main.qx"
        )
        oldContent = current.content
        oldContentDigest = current.contentDigest
        signer = TestSigner()
    }

    @After
    fun tearDown() {
        root.deleteRecursively()
    }

    @Test
    fun writesOnlyTheExactChangeAfterExplicitApprovalAndReturnsBackupReceipt() {
        var displayed: RepairApprovalPrompt? = null
        val coordinator = coordinator { prompt -> displayed = prompt; true }
        val request = repairRequest("main.qx", "print('approved repair')", "replace")
        val decision = coordinator.requestApproval(request.body)

        assertEquals(true, decision["approved"])
        assertNotNull(decision["signature"])
        assertEquals(oldContent, displayed?.changes?.single()?.currentContent)
        assertEquals("print('approved repair')", displayed?.changes?.single()?.proposedContent)

        val receipt = coordinator.applyRepairFile(project.id, applyBody(request, decision))
        assertEquals("main.qx", receipt["relativePath"])
        assertNotNull(receipt["backupId"])
        assertNotNull(receipt["contentDigest"])
        assertEquals(
            "print('approved repair')",
            AndroidProjectWorkspaceAdapter(store).readFile(
                project.id, approvedDigest, "main.qx"
            ).content
        )
    }

    @Test
    fun createsNewFilesExclusivelyOnlyAfterApproval() {
        val coordinator = coordinator { true }
        val request = repairRequest("repair.qx", "print('new file')", "create")
        val decision = coordinator.requestApproval(request.body)
        val receipt = coordinator.applyRepairFile(project.id, applyBody(request, decision))

        assertEquals(null, receipt["backupId"])
        assertEquals("exclusive-create", receipt["publicationMode"])
        assertEquals(
            "print('new file')",
            AndroidProjectWorkspaceAdapter(store).readFile(
                project.id, approvedDigest, "repair.qx"
            ).content
        )
        val replay = runCatching {
            coordinator.applyRepairFile(project.id, applyBody(request, decision))
        }.exceptionOrNull()
        assertTrue(replay is AndroidWorkspaceBridgeException)
    }

    @Test
    fun refusesChangedContentAndLeavesTheOriginalFileUntouched() {
        val coordinator = coordinator { true }
        val request = repairRequest("main.qx", "print('approved repair')", "replace")
        val decision = coordinator.requestApproval(request.body)
        val altered = applyBody(request, decision).toMutableMap()
        altered["content"] = "print('different content')"

        val error = runCatching {
            coordinator.applyRepairFile(project.id, altered)
        }.exceptionOrNull()
        assertTrue(error is AndroidWorkspaceBridgeException)
        assertEquals(
            oldContent,
            AndroidProjectWorkspaceAdapter(store).readFile(
                project.id, approvedDigest, "main.qx"
            ).content
        )
    }

    @Test
    fun denialDoesNotCreateAnApplyCapability() {
        val coordinator = coordinator { false }
        val request = repairRequest("main.qx", "print('not approved')", "replace")
        val decision = coordinator.requestApproval(request.body)
        assertEquals(false, decision["approved"])
        assertFalse(decision.containsKey("signature"))

        val apply = applyBody(request, mapOf("signature" to "A".repeat(86)))
        val error = runCatching {
            coordinator.applyRepairFile(project.id, apply)
        }.exceptionOrNull()
        assertTrue(error is AndroidWorkspaceBridgeException)
        assertEquals(
            oldContent,
            AndroidProjectWorkspaceAdapter(store).readFile(
                project.id, approvedDigest, "main.qx"
            ).content
        )
    }

    @Test
    fun rejectsExpiredApprovalsAndSensitivePaths() {
        val coordinator = coordinator { true }
        val request = repairRequest("main.qx", "print('expires')", "replace")
        val decision = coordinator.requestApproval(request.body)
        now += 120_001L
        val expired = runCatching {
            coordinator.applyRepairFile(project.id, applyBody(request, decision))
        }.exceptionOrNull()
        assertTrue(expired is AndroidWorkspaceBridgeException)

        val sensitive = repairRequest("secrets/token.qx", "secret", "create")
        val blocked = runCatching { coordinator.requestApproval(sensitive.body) }.exceptionOrNull()
        assertTrue(blocked is AndroidWorkspaceBridgeException)
        val manifest = repairRequest(".qx-project.json", "{}", "create")
        val manifestBlocked = runCatching {
            coordinator.requestApproval(manifest.body)
        }.exceptionOrNull()
        assertTrue(manifestBlocked is AndroidWorkspaceBridgeException)
    }

    @Test
    fun rejectsChallengeTamperingBeforeShowingApprovalDialog() {
        var promptCount = 0
        val coordinator = coordinator { promptCount++; true }
        val request = repairRequest("main.qx", "print('tamper')", "replace")
        val tampered = request.body.toMutableMap()
        tampered["serializedChallenge"] = request.body.getValue("serializedChallenge").toString() + " "

        val error = runCatching { coordinator.requestApproval(tampered) }.exceptionOrNull()
        assertTrue(error is AndroidWorkspaceBridgeException)
        assertEquals(0, promptCount)
    }

    private fun coordinator(handler: (RepairApprovalPrompt) -> Boolean) =
        AndroidRepairApprovalCoordinator(store, signer, handler) { now }

    private data class RepairRequest(
        val body: Map<String, Any?>,
        val challengeId: String,
        val relativePath: String,
        val mode: String,
        val content: String,
        val expectedContentDigest: String?
    )

    private fun repairRequest(path: String, content: String, mode: String): RepairRequest {
        val expected = if (mode == "replace") oldContentDigest else null
        val contentDigest = digestRaw(content)
        val challengeId = "11111111-2222-3333-4444-555555555555"
        val normalizedChange = mapOf(
            "relativePath" to path,
            "mode" to mode,
            "content" to content,
            "expectedContentDigest" to expected,
            "contentDigest" to contentDigest
        )
        val digestChange = mapOf(
            "relativePath" to path,
            "mode" to mode,
            "expectedContentDigest" to expected,
            "contentDigest" to contentDigest
        )
        val changesDigest = digestRaw(canonicalJson(listOf(digestChange)))
        val proposalBase = mapOf(
            "schemaVersion" to "1.0.0",
            "diagnosticId" to "qxdiag:" + "b".repeat(64),
            "projectDigest" to approvedDigest,
            "basis" to "Test repair basis",
            "risk" to "low",
            "status" to "proposed",
            "changes" to listOf(mapOf(
                "filePath" to path,
                "scope" to "one file",
                "rationale" to "test rationale"
            )),
            "tests" to listOf(mapOf("name" to "unit", "purpose" to "verify repair")),
            "application" to "not_applied"
        )
        val proposalId = "qxrepair:" + digestRaw(canonicalJson(proposalBase)).removePrefix("sha256:")
        val proposal = proposalBase + ("id" to proposalId)
        val challenge = mapOf(
            "schemaVersion" to "1.0.0",
            "challengeId" to challengeId,
            "projectId" to project.id,
            "projectDigest" to approvedDigest,
            "proposalId" to proposalId,
            "changesDigest" to changesDigest
        )
        val body = mapOf(
            "project" to mapOf(
                "projectId" to project.id,
                "title" to "Repair approval test",
                "digest" to approvedDigest
            ),
            "proposal" to proposal,
            "changes" to listOf(normalizedChange),
            "challenge" to challenge,
            "serializedChallenge" to canonicalJson(challenge)
        )
        return RepairRequest(body, challengeId, path, mode, content, expected)
    }

    private fun applyBody(
        request: RepairRequest,
        decision: Map<String, Any?>
    ): Map<String, Any?> = mapOf(
        "challengeId" to request.challengeId,
        "signature" to (decision["signature"] as? String ?: "A".repeat(86)),
        "projectDigest" to approvedDigest,
        "relativePath" to request.relativePath,
        "mode" to request.mode,
        "content" to request.content,
        "expectedContentDigest" to request.expectedContentDigest
    )

    private fun digestRaw(value: String): String {
        val bytes = java.security.MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(StandardCharsets.UTF_8))
        return "sha256:" + bytes.joinToString("") {
            (it.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    private fun canonicalJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> quote(value)
        is Boolean -> if (value) "true" else "false"
        is Number -> value.toString()
        is List<*> -> value.joinToString(prefix = "[", postfix = "]") { canonicalJson(it) }
        is Map<*, *> -> value.entries.sortedBy { it.key as String }
            .joinToString(prefix = "{", postfix = "}") { (key, item) ->
                quote(key as String) + ":" + canonicalJson(item)
            }
        else -> error("Unsupported canonical JSON value")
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

    private class TestSigner : RepairApprovalSigning {
        private val pair: KeyPair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()

        override fun publicKeyPem(): String =
            "-----BEGIN PUBLIC KEY-----\n" +
                Base64.getEncoder().encodeToString(pair.public.encoded) +
                "\n-----END PUBLIC KEY-----"

        override fun sign(serializedChallenge: String): String {
            val bytes = Signature.getInstance("Ed25519").run {
                initSign(pair.private)
                update(serializedChallenge.toByteArray(StandardCharsets.UTF_8))
                sign()
            }
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        }

        override fun verify(serializedChallenge: String, encodedSignature: String): Boolean {
            val publicKey = KeyFactory.getInstance("Ed25519").generatePublic(
                X509EncodedKeySpec(pair.public.encoded)
            )
            return Signature.getInstance("Ed25519").run {
                initVerify(publicKey)
                update(serializedChallenge.toByteArray(StandardCharsets.UTF_8))
                verify(Base64.getUrlDecoder().decode(encodedSignature))
            }
        }
    }
}
