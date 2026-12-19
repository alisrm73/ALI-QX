package com.ali.qx

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Ed25519 approval signer. Android 13 devices do not consistently expose an
 * AndroidKeyStore Ed25519 key generator, so the Ed25519 private key is encrypted
 * at rest with a non-exportable AndroidKeyStore AES-256-GCM wrapping key.
 * The plaintext Ed25519 key exists only in process memory while signing.
 */
internal interface RepairApprovalSigning {
    fun publicKeyPem(): String
    fun sign(serializedChallenge: String): String
    fun verify(serializedChallenge: String, encodedSignature: String): Boolean
}

internal class AndroidRepairApprovalSigner(
    private val keyFile: File,
    private val wrappingKeys: RepairKeyWrappingProvider
) : RepairApprovalSigning {
    @Volatile private var cached: KeyPair? = null

    constructor(context: Context) : this(
        File(File(context.noBackupFilesDir, "repair-approval"), "ed25519-v1.bin"),
        AndroidKeyStoreAesWrappingKeyProvider()
    )

    @Synchronized
    override fun publicKeyPem(): String {
        val publicKey = loadOrCreate().public.encoded
        return "-----BEGIN PUBLIC KEY-----\n" +
            Base64.getEncoder().encodeToString(publicKey) +
            "\n-----END PUBLIC KEY-----"
    }

    @Synchronized
    override fun sign(serializedChallenge: String): String {
        require(serializedChallenge.isNotBlank() && serializedChallenge.length <= MAX_CHALLENGE_CHARS) {
            "Repair approval challenge is empty or exceeds its limit"
        }
        val signature = Signature.getInstance("Ed25519").run {
            initSign(loadOrCreate().private)
            update(serializedChallenge.toByteArray(StandardCharsets.UTF_8))
            sign()
        }
        require(signature.size == ED25519_SIGNATURE_BYTES) {
            "Ed25519 provider returned an invalid signature length"
        }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(signature)
    }

    @Synchronized
    override fun verify(serializedChallenge: String, encodedSignature: String): Boolean {
        if (serializedChallenge.isBlank() || serializedChallenge.length > MAX_CHALLENGE_CHARS ||
            !SIGNATURE_PATTERN.matches(encodedSignature)) return false
        return runCatching {
            val signatureBytes = Base64.getUrlDecoder().decode(encodedSignature)
            if (signatureBytes.size != ED25519_SIGNATURE_BYTES ||
                Base64.getUrlEncoder().withoutPadding().encodeToString(signatureBytes) != encodedSignature) {
                return false
            }
            Signature.getInstance("Ed25519").run {
                initVerify(loadOrCreate().public)
                update(serializedChallenge.toByteArray(StandardCharsets.UTF_8))
                verify(signatureBytes)
            }
        }.getOrDefault(false)
    }

    private fun loadOrCreate(): KeyPair = synchronized(GLOBAL_LOCK) {
        cached?.let { return@synchronized it }
        val parent = keyFile.parentFile
            ?: throw IllegalStateException("Repair approval key directory is unavailable")
        if (!parent.exists() && !parent.mkdirs()) {
            throw IllegalStateException("Repair approval key directory could not be created")
        }
        val temporary = File(parent, keyFile.name + ".tmp")
        if (temporary.exists() && !temporary.delete()) {
            throw IllegalStateException("Stale repair approval temporary file could not be cleared")
        }
        if (keyFile.exists()) {
            if (!wrappingKeys.hasKey()) {
                throw IllegalStateException(
                    "Repair approval wrapping key is missing; refusing to replace the existing identity"
                )
            }
            cached = decryptKeyPair(wrappingKeys.getOrCreateKey(), keyFile.readBytes())
            return@synchronized cached!!
        }

        val keyPair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val encrypted = encryptKeyPair(wrappingKeys.getOrCreateKey(), keyPair)
        try {
            FileOutputStream(temporary).use { output ->
                output.write(encrypted)
                output.fd.sync()
            }
            if (!temporary.renameTo(keyFile)) {
                throw IllegalStateException("Repair approval key could not be stored atomically")
            }
        } finally {
            if (temporary.exists()) temporary.delete()
        }
        cached = keyPair
        keyPair
    }

    private fun encryptKeyPair(wrappingKey: SecretKey, keyPair: KeyPair): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
        cipher.updateAAD(KEY_FILE_AAD)
        val encryptedPrivate = cipher.doFinal(keyPair.private.encoded)
        val iv = cipher.iv
        require(iv.size == GCM_IV_BYTES) { "AES-GCM returned an invalid IV length" }
        val publicKey = keyPair.public.encoded
        require(publicKey.size in 1..MAX_PUBLIC_KEY_BYTES) { "Ed25519 public key encoding is invalid" }
        val output = ByteArrayOutputStream()
        DataOutputStream(output).use { data ->
            data.write(MAGIC)
            data.writeByte(iv.size)
            data.write(iv)
            data.writeShort(publicKey.size)
            data.write(publicKey)
            data.writeInt(encryptedPrivate.size)
            data.write(encryptedPrivate)
        }
        return output.toByteArray()
    }

    private fun decryptKeyPair(wrappingKey: SecretKey, bytes: ByteArray): KeyPair {
        require(bytes.size in MIN_FILE_BYTES..MAX_FILE_BYTES) {
            "Stored repair approval key has an invalid size"
        }
        val input = DataInputStream(ByteArrayInputStream(bytes))
        val magic = ByteArray(MAGIC.size)
        input.readFully(magic)
        require(magic.contentEquals(MAGIC)) { "Stored repair approval key has an unknown format" }
        val ivLength = input.readUnsignedByte()
        require(ivLength == GCM_IV_BYTES) { "Stored repair approval key IV is invalid" }
        val iv = ByteArray(ivLength)
        input.readFully(iv)
        val publicLength = input.readUnsignedShort()
        require(publicLength in 1..MAX_PUBLIC_KEY_BYTES) { "Stored repair approval public key is invalid" }
        val publicBytes = ByteArray(publicLength)
        input.readFully(publicBytes)
        val encryptedLength = input.readInt()
        require(encryptedLength in 1..MAX_ENCRYPTED_PRIVATE_BYTES &&
            encryptedLength == input.available()) {
            "Stored repair approval private key is truncated or oversized"
        }
        val encryptedPrivate = ByteArray(encryptedLength)
        input.readFully(encryptedPrivate)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, wrappingKey, GCMParameterSpec(GCM_TAG_BITS, iv))
        cipher.updateAAD(KEY_FILE_AAD)
        val privateBytes = cipher.doFinal(encryptedPrivate)
        val privateKey = KeyFactory.getInstance("Ed25519")
            .generatePrivate(PKCS8EncodedKeySpec(privateBytes))
        val publicKey = KeyFactory.getInstance("Ed25519")
            .generatePublic(X509EncodedKeySpec(publicBytes))
        require(privateKey.algorithm.equals("Ed25519", ignoreCase = true) &&
            publicKey.algorithm.equals("Ed25519", ignoreCase = true)) {
            "Stored repair approval key algorithm is invalid"
        }
        return KeyPair(publicKey, privateKey)
    }

    companion object {
        private val GLOBAL_LOCK = Any()
        private val MAGIC = byteArrayOf(0x51, 0x58, 0x45, 0x44, 0x31)
        private val KEY_FILE_AAD = "ALI-QX-Repair-Approval-v1".toByteArray(StandardCharsets.UTF_8)
        private const val GCM_IV_BYTES = 12
        private const val GCM_TAG_BITS = 128
        private const val ED25519_SIGNATURE_BYTES = 64
        private const val MAX_CHALLENGE_CHARS = 16 * 1024
        private const val MAX_PUBLIC_KEY_BYTES = 1024
        private const val MAX_ENCRYPTED_PRIVATE_BYTES = 4096
        private const val MIN_FILE_BYTES = 32
        private const val MAX_FILE_BYTES = 8192
        private val SIGNATURE_PATTERN = Regex("^[A-Za-z0-9_-]{86}$")
    }
}

internal interface RepairKeyWrappingProvider {
    fun hasKey(): Boolean
    fun getOrCreateKey(): SecretKey
}

/** AES wrapping key is non-exportable and stored in Android Keystore. */
internal class AndroidKeyStoreAesWrappingKeyProvider : RepairKeyWrappingProvider {
    override fun hasKey(): Boolean = keyStore().containsAlias(KEY_ALIAS)

    override fun getOrCreateKey(): SecretKey {
        val store = keyStore()
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore"
        )
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private fun keyStore() = java.security.KeyStore.getInstance("AndroidKeyStore").apply {
        load(null)
    }

    companion object {
        private const val KEY_ALIAS = "ali-qx-repair-wrap-v1"
    }
}
