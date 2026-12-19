package com.ali.qx

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.nio.file.Files
import java.security.MessageDigest
import java.util.UUID

class AndroidWorkspaceRepairDispatcherTest {
    private lateinit var root: java.io.File
    private lateinit var store: ProjectStore
    private lateinit var project: LocalProject
    private lateinit var projectDigest: String
    private lateinit var dispatcher: AndroidWorkspaceRepairDispatcher
    private var lastApprovalRequest: AndroidWorkspaceRepairApprovalRequest? = null
    private val token = "t".repeat(43)
    private val signature = "A".repeat(86)
    private var signCount = 0

    private val signer = object : AndroidWorkspaceRepairSigner {
        override fun publicKeyPem() = "test-public-key"
        override fun sign(serializedChallenge: String): String {
            signCount++
            return signature
        }
    }

    @Before
    fun setUp() {
        root = Files.createTempDirectory("qx-repair-bridge").toFile()
        store = ProjectStore(root)
        project = store.createProject("Repair approval test")
        projectDigest = ProjectStoreTest.projectModelDigest(
            project.id, 1L, "Repair approval test", "android"
        )
        store.saveProjectModel(
            project.id,
            ProjectStoreTest.projectModelJson(
                project.id, projectDigest.substring(7), 1L, "approved", projectDigest.substring(7),
                "Repair approval test", "android"
            ),
            null
        )
        dispatcher = AndroidWorkspaceRepairDispatcher(store, signer) { request ->
            lastApprovalRequest = request
            true
        }
    }

    @After
    fun tearDown() {
        root.deleteRecursively()
    }

    @Test
    fun signsOnlyAfterApprovalAndAppliesTheExactReplacementOnce() {
        store.createProjectFile(project.id, "source.qx")
        store.saveProjectFile(project.id, "source.qx", "original")
        val change = repairChange("source.qx", "replace", "repaired", sha256("original"))
        val packet = approvalPacket(listOf(change))
        val approval = dispatcher.dispatch(request("/v1/approval/request", packet.body))
        assertEquals(200, approval?.status)
        assertEquals(true, approval?.body?.get("approved"))
        assertEquals(signature, approval?.body?.get("signature"))
        assertEquals("original", lastApprovalRequest?.changes?.single()?.originalContent)

        val apply = dispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "source.qx",
                "mode" to "replace",
                "content" to "repaired",
                "expectedContentDigest" to sha256("original")
            )
        ))
        assertEquals(200, apply?.status)
        assertEquals("repaired", store.readProjectFile(project.id, "source.qx"))
        assertTrue(apply?.body?.get("publicationMode") == "atomic-rename")
        assertTrue(UUID.fromString(apply?.body?.get("backupId") as String).toString().isNotBlank())
        assertEquals(2, store.listRevisions(project.id, "source.qx").size)

        val replay = dispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "source.qx",
                "mode" to "replace",
                "content" to "repaired",
                "expectedContentDigest" to sha256("original")
            )
        ))
        assertEquals(403, replay?.status)
    }

    @Test
    fun approvesAndAppliesMultipleFilesAsOneExactChangeSet() {
        store.createProjectFile(project.id, "first.qx")
        store.saveProjectFile(project.id, "first.qx", "first original")
        store.createProjectFile(project.id, "second.qx")
        store.saveProjectFile(project.id, "second.qx", "second original")
        val changes = listOf(
            repairChange("first.qx", "replace", "first repaired", sha256("first original")),
            repairChange("second.qx", "replace", "second repaired", sha256("second original"))
        )
        val packet = approvalPacket(changes)
        val approval = dispatcher.dispatch(request("/v1/approval/request", packet.body))
        assertEquals(200, approval?.status)
        assertEquals(true, approval?.body?.get("approved"))
        assertEquals(2, lastApprovalRequest?.changes?.size)

        for ((path, content, original) in listOf(
            Triple("first.qx", "first repaired", "first original"),
            Triple("second.qx", "second repaired", "second original")
        )) {
            val applied = dispatcher.dispatch(request(
                "/v1/projects/${project.id}/repair-file",
                mapOf(
                    "challengeId" to packet.challengeId,
                    "signature" to signature,
                    "projectDigest" to projectDigest,
                    "relativePath" to path,
                    "mode" to "replace",
                    "content" to content,
                    "expectedContentDigest" to sha256(original)
                )
            ))
            assertEquals(200, applied?.status)
        }

        assertEquals("first repaired", store.readProjectFile(project.id, "first.qx"))
        assertEquals("second repaired", store.readProjectFile(project.id, "second.qx"))
        assertEquals(2, store.listRevisions(project.id, "first.qx").size)
        assertEquals(2, store.listRevisions(project.id, "second.qx").size)
        val replay = dispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "first.qx",
                "mode" to "replace",
                "content" to "first repaired",
                "expectedContentDigest" to sha256("first original")
            )
        ))
        assertEquals(403, replay?.status)
    }

    @Test
    fun refusesContentDifferentFromTheApprovedChange() {
        store.createProjectFile(project.id, "source.qx")
        store.saveProjectFile(project.id, "source.qx", "original")
        val packet = approvalPacket(listOf(
            repairChange("source.qx", "replace", "approved content", sha256("original"))
        ))
        val approval = dispatcher.dispatch(request("/v1/approval/request", packet.body))
        assertEquals(true, approval?.body?.get("approved"))

        val apply = dispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "source.qx",
                "mode" to "replace",
                "content" to "different content",
                "expectedContentDigest" to sha256("original")
            )
        ))
        assertEquals(403, apply?.status)
        assertEquals("original", store.readProjectFile(project.id, "source.qx"))
    }

    @Test
    fun refusesStaleFileDigestBeforeShowingApproval() {
        store.createProjectFile(project.id, "source.qx")
        store.saveProjectFile(project.id, "source.qx", "current")
        val packet = approvalPacket(listOf(
            repairChange("source.qx", "replace", "new", sha256("stale"))
        ))
        val response = dispatcher.dispatch(request("/v1/approval/request", packet.body))
        assertEquals(400, response?.status)
        assertEquals("current", store.readProjectFile(project.id, "source.qx"))
    }

    @Test
    fun decliningNativeApprovalNeverSignsOrCreatesAWriteTicket() {
        store.createProjectFile(project.id, "source.qx")
        store.saveProjectFile(project.id, "source.qx", "original")
        val packet = approvalPacket(listOf(
            repairChange("source.qx", "replace", "new content", sha256("original"))
        ))
        val rejectingDispatcher = AndroidWorkspaceRepairDispatcher(store, signer) { false }
        val approval = rejectingDispatcher.dispatch(
            request("/v1/approval/request", packet.body)
        )
        assertEquals(200, approval?.status)
        assertEquals(false, approval?.body?.get("approved"))
        assertFalse(approval?.body?.containsKey("signature") == true)
        assertEquals(0, signCount)

        val apply = rejectingDispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "source.qx",
                "mode" to "replace",
                "content" to "new content",
                "expectedContentDigest" to sha256("original")
            )
        ))
        assertEquals(403, apply?.status)
        assertEquals("original", store.readProjectFile(project.id, "source.qx"))
    }

    @Test
    fun createsOnlyAnAbsentFileAndDoesNotInventABackup() {
        val packet = approvalPacket(listOf(
            repairChange("new.qx", "create", "new source", null)
        ))
        val approval = dispatcher.dispatch(request("/v1/approval/request", packet.body))
        assertEquals(true, approval?.body?.get("approved"))
        val apply = dispatcher.dispatch(request(
            "/v1/projects/${project.id}/repair-file",
            mapOf(
                "challengeId" to packet.challengeId,
                "signature" to signature,
                "projectDigest" to projectDigest,
                "relativePath" to "new.qx",
                "mode" to "create",
                "content" to "new source",
                "expectedContentDigest" to null
            )
        ))
        assertEquals(200, apply?.status)
        assertEquals("new source", store.readProjectFile(project.id, "new.qx"))
        assertEquals(null, apply?.body?.get("backupId"))
        assertEquals("exclusive-create", apply?.body?.get("publicationMode"))
    }

    private data class ApprovalPacket(
        val challengeId: String,
        val body: Map<String, Any?>
    )

    private fun approvalPacket(changes: List<Map<String, Any?>>): ApprovalPacket {
        val proposalChange = changes.map { change ->
            mapOf(
                "filePath" to change["relativePath"],
                "scope" to "Replace the identified QX source file",
                "lineRange" to null,
                "rationale" to "Owner-reviewed repair test"
            )
        }
        val tests = listOf(mapOf("name" to "repair smoke", "purpose" to "Verify exact repaired file"))
        val proposalBase = linkedMapOf<String, Any?>(
            "schemaVersion" to "1.0.0",
            "diagnosticId" to "qxdiag:" + "b".repeat(64),
            "projectDigest" to projectDigest,
            "basis" to "Test a digest-bound native approval",
            "risk" to "low",
            "status" to "proposed",
            "changes" to proposalChange,
            "tests" to tests,
            "application" to "not_applied"
        )
        val proposal = LinkedHashMap(proposalBase)
        proposal["id"] = "qxrepair:" + sha256(canonicalJson(proposalBase)).substring(7)
        val changeDigestEntries = changes.map { change ->
            linkedMapOf<String, Any?>(
                "relativePath" to change["relativePath"],
                "mode" to change["mode"],
                "expectedContentDigest" to change["expectedContentDigest"],
                "contentDigest" to sha256(change["content"] as String)
            )
        }
        val challengeId = UUID.randomUUID().toString()
        val challenge = linkedMapOf<String, Any?>(
            "schemaVersion" to "1.0.0",
            "challengeId" to challengeId,
            "projectId" to project.id,
            "projectDigest" to projectDigest,
            "proposalId" to proposal["id"],
            "changesDigest" to sha256(canonicalJson(changeDigestEntries))
        )
        return ApprovalPacket(challengeId, mapOf(
            "project" to mapOf(
                "projectId" to project.id,
                "title" to project.title,
                "digest" to projectDigest
            ),
            "proposal" to proposal,
            "changes" to changes,
            "serializedChallenge" to canonicalJson(challenge)
        ))
    }

    private fun repairChange(
        path: String,
        mode: String,
        content: String,
        expectedDigest: String?
    ) = mapOf<String, Any?>(
        "relativePath" to path,
        "mode" to mode,
        "content" to content,
        "expectedContentDigest" to expectedDigest
    )

    private fun request(path: String, body: Map<String, Any?>) =
        AndroidWorkspaceBridgeRequest(token, "POST", path, true, body)

    private fun canonicalJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> JSONObjectQuote.quote(value)
        is Boolean -> value.toString()
        is Number -> value.toString()
        is Map<*, *> -> value.entries.map { (key, item) -> (key as String) to item }
            .sortedBy { it.first }.joinToString(",", "{", "}") { (key, item) ->
                JSONObjectQuote.quote(key) + ":" + canonicalJson(item)
            }
        is List<*> -> value.joinToString(",", "[", "]") { canonicalJson(it) }
        else -> error("Unsupported test JSON type")
    }

    private fun sha256(value: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        return "sha256:" + bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
    }

    private object JSONObjectQuote {
        fun quote(value: String): String = buildString {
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
    }
}
