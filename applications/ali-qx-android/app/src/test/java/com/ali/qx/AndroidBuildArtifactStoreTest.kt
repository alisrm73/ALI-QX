package com.ali.qx

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class AndroidBuildArtifactStoreTest {
    private lateinit var root: File
    private lateinit var store: AndroidBuildArtifactStore
    private val jobId = "12345678-1234-4234-8234-123456789012"
    private val projectId = "project-android"
    private val projectDigest = "sha256:" + "a".repeat(64)

    @Before fun setUp() {
        root = kotlin.io.path.createTempDirectory("qx-apk-artifact-test").toFile()
        store = AndroidBuildArtifactStore(root) { id, digest ->
            require(id == projectId && digest == projectDigest)
        }
    }

    @After fun tearDown() {
        root.deleteRecursively()
    }

    @Test fun receivesBoundedApkIntoPrivateCreateOnlyStorage() {
        val bytes = apkBytes()
        val receipt = store.receive(ByteArrayInputStream(bytes), request(bytes))

        assertEquals(jobId, receipt.jobId)
        assertEquals(projectId, receipt.projectId)
        assertEquals(bytes.size.toLong(), receipt.sizeBytes)
        assertEquals(sha256(bytes), receipt.sha256)
        assertTrue(receipt.signatureVerified)
        assertTrue(receipt.zipalignVerified)
        val saved = File(root, "android-build-artifacts/$jobId.apk")
        assertTrue(saved.isFile)
        assertTrue(saved.readBytes().contentEquals(bytes))
    }

    @Test fun listsAndInspectsOnlyTheLocallyVerifiedArtifact() {
        val bytes = apkBytes()
        store.receive(ByteArrayInputStream(bytes), request(bytes))

        val inspected = store.inspect(jobId)
        assertEquals(jobId, inspected.jobId)
        assertEquals(bytes.size.toLong(), inspected.sizeBytes)
        assertEquals(sha256(bytes), inspected.sha256)
        assertEquals(listOf(inspected), store.listVerifiedArtifacts())
    }

    @Test fun inspectionRejectsArtifactBytesChangedAfterReceipt() {
        val bytes = apkBytes()
        store.receive(ByteArrayInputStream(bytes), request(bytes))
        val saved = File(root, "android-build-artifacts/$jobId.apk")
        saved.writeBytes(bytes.copyOf().also { it[it.lastIndex - 4] = (it[it.lastIndex - 4].toInt() xor 1).toByte() })

        assertThrows(Exception::class.java) { store.inspect(jobId) }
        assertTrue(store.listVerifiedArtifacts().isEmpty())
    }

    @Test fun inspectionRejectsDifferentButStructurallyValidApkBytes() {
        val original = apkBytes()
        store.receive(ByteArrayInputStream(original), request(original))
        val differentValidZip = zipBytes("AndroidManifest.xml", byteArrayOf(0x04, 0x00, 0x08, 0x00))
        assertTrue(differentValidZip.isNotEmpty())
        File(root, "android-build-artifacts/$jobId.apk").writeBytes(differentValidZip)

        assertThrows(IllegalArgumentException::class.java) { store.inspect(jobId) }
        assertTrue(store.listVerifiedArtifacts().isEmpty())
    }

    @Test fun inspectionRejectsUnknownJobIdsAndUnsafeNames() {
        assertThrows(IllegalArgumentException::class.java) { store.inspect("../outside") }
        assertThrows(IllegalArgumentException::class.java) { store.inspect("not-a-job-id") }
    }

    @Test fun rejectsDigestMismatchWithoutPublishingFile() {
        val bytes = apkBytes()
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(bytes), request(bytes).copy(sha256 = "0".repeat(64)))
        }
        assertFalse(File(root, "android-build-artifacts/$jobId.apk").exists())
    }

    @Test fun rejectsUnverifiedBuildMetadata() {
        val bytes = apkBytes()
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(bytes), request(bytes).copy(signatureVerified = false))
        }
        assertFalse(File(root, "android-build-artifacts/$jobId.apk").exists())
    }

    @Test fun returnsTheSameReceiptForAnExactAlreadyReceivedArtifact() {
        val bytes = apkBytes()
        val first = store.receive(ByteArrayInputStream(bytes), request(bytes))
        val second = store.receive(ByteArrayInputStream(bytes), request(bytes))
        assertEquals(first, second)
        assertTrue(File(root, "android-build-artifacts/$jobId.apk").readBytes().contentEquals(bytes))
    }

    @Test fun refusesToReplaceAnExistingArtifactWithDifferentBytes() {
        val bytes = apkBytes()
        store.receive(ByteArrayInputStream(bytes), request(bytes))
        val different = bytes.copyOf().also { it[it.lastIndex - 4] = (it[it.lastIndex - 4].toInt() xor 1).toByte() }
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(different), request(different))
        }
        assertTrue(File(root, "android-build-artifacts/$jobId.apk").readBytes().contentEquals(bytes))
    }

    @Test fun rejectsTruncatedAndTrailingStreams() {
        val bytes = apkBytes()
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(bytes.copyOf(bytes.size - 1)), request(bytes))
        }
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(bytes + byteArrayOf(1)), request(bytes))
        }
    }

    @Test fun rejectsZipEntryCrcMismatch() {
        val bytes = apkBytes()
        val corrupted = bytes.copyOf()
        val centralHeader = byteArrayOf(0x50, 0x4b, 0x01, 0x02)
        val index = corrupted.indices.firstOrNull { offset ->
            offset + centralHeader.size <= corrupted.size &&
                corrupted.copyOfRange(offset, offset + centralHeader.size).contentEquals(centralHeader)
        } ?: error("ZIP central directory was not found")
        corrupted[index + 16] = (corrupted[index + 16].toInt() xor 1).toByte()
        assertThrows(Exception::class.java) {
            store.receive(ByteArrayInputStream(corrupted), request(corrupted))
        }
        assertFalse(File(root, "android-build-artifacts/$jobId.apk").exists())
    }

    @Test fun rejectsNonApkZipPayload() {
        val bytes = zipBytes("not-an-apk.txt", byteArrayOf(1, 2, 3))
        assertThrows(IllegalArgumentException::class.java) {
            store.receive(ByteArrayInputStream(bytes), request(bytes))
        }
        assertFalse(File(root, "android-build-artifacts/$jobId.apk").exists())
    }

    private fun request(bytes: ByteArray) = AndroidBuildArtifactTransferRequest(
        jobId = jobId,
        projectId = projectId,
        projectDigest = projectDigest,
        sizeBytes = bytes.size.toLong(),
        sha256 = sha256(bytes),
        signatureVerified = true,
        zipalignVerified = true
    )

    private fun apkBytes(): ByteArray = zipBytes("AndroidManifest.xml", byteArrayOf(0x03, 0x00, 0x08, 0x00))

    private fun zipBytes(name: String, content: ByteArray): ByteArray {
        val output = ByteArrayOutputStream()
        ZipOutputStream(output).use { zip ->
            zip.putNextEntry(ZipEntry(name))
            zip.write(content)
            zip.closeEntry()
        }
        return output.toByteArray()
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { byte ->
            (byte.toInt() and 0xff).toString(16).padStart(2, '0')
        }
}
