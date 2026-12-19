package com.ali.qx

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

class AndroidRepairApprovalSignerTest {
    private lateinit var root: File
    private lateinit var keyFile: File
    private lateinit var wrappingKeys: TestWrappingKeyProvider

    @Before
    fun setUp() {
        root = Files.createTempDirectory("qx-repair-signer").toFile()
        keyFile = File(root, "repair-approval/ed25519-v1.bin")
        wrappingKeys = TestWrappingKeyProvider()
    }

    @After
    fun tearDown() {
        root.deleteRecursively()
    }

    @Test
    fun signsCanonicalChallengeWithStablePersistedEd25519Identity() {
        val first = AndroidRepairApprovalSigner(keyFile, wrappingKeys)
        val publicPem = first.publicKeyPem()
        val challenge = """{"challengeId":"test-1","projectDigest":"sha256:abc"}"""
        val signature = first.sign(challenge)

        assertEquals(86, signature.length)
        assertTrue(first.verify(challenge, signature))
        assertFalse(first.verify(challenge + " ", signature))
        assertTrue(keyFile.isFile)
        assertFalse(String(keyFile.readBytes(), Charsets.ISO_8859_1).contains("PRIVATE KEY"))

        val second = AndroidRepairApprovalSigner(keyFile, wrappingKeys)
        assertEquals(publicPem, second.publicKeyPem())
        assertTrue(second.verify(challenge, signature))
    }

    @Test
    fun generatedSignatureVerifiesWithExportedPublicPem() {
        val signer = AndroidRepairApprovalSigner(keyFile, wrappingKeys)
        val pem = signer.publicKeyPem()
        val encoded = pem
            .removePrefix("-----BEGIN PUBLIC KEY-----")
            .removeSuffix("-----END PUBLIC KEY-----")
            .replace("\n", "")
            .trim()
        val publicKey = KeyFactory.getInstance("Ed25519").generatePublic(
            X509EncodedKeySpec(Base64.getDecoder().decode(encoded))
        )
        val challenge = "QX repair approval challenge"
        val signature = Base64.getUrlDecoder().decode(signer.sign(challenge))
        val valid = Signature.getInstance("Ed25519").run {
            initVerify(publicKey)
            update(challenge.toByteArray(Charsets.UTF_8))
            verify(signature)
        }
        assertTrue(valid)
    }

    @Test
    fun refusesToReplaceAnExistingEncryptedIdentityWhenWrappingKeyIsMissing() {
        val signer = AndroidRepairApprovalSigner(keyFile, wrappingKeys)
        signer.publicKeyPem()
        val before = keyFile.readBytes()
        val missingWrappingKey = TestWrappingKeyProvider(hasExistingKey = false)
        val reloaded = AndroidRepairApprovalSigner(keyFile, missingWrappingKey)

        val error = runCatching { reloaded.publicKeyPem() }.exceptionOrNull()
        assertTrue(error is IllegalStateException)
        assertTrue(before.contentEquals(keyFile.readBytes()))
    }

    @Test
    fun refusesCorruptedEncryptedKeyMaterialWithoutRegenerating() {
        AndroidRepairApprovalSigner(keyFile, wrappingKeys).publicKeyPem()
        val corrupted = keyFile.readBytes().also { it[it.lastIndex] = (it.last().toInt() xor 0x7f).toByte() }
        keyFile.writeBytes(corrupted)
        val error = runCatching {
            AndroidRepairApprovalSigner(keyFile, wrappingKeys).publicKeyPem()
        }.exceptionOrNull()
        assertTrue(error != null)
        assertTrue(corrupted.contentEquals(keyFile.readBytes()))
    }

    private class TestWrappingKeyProvider(
        private val hasExistingKey: Boolean = true
    ) : RepairKeyWrappingProvider {
        private val key: SecretKey = SecretKeySpec(ByteArray(32) { (it + 1).toByte() }, "AES")
        override fun hasKey(): Boolean = hasExistingKey
        override fun getOrCreateKey(): SecretKey = key
    }
}
