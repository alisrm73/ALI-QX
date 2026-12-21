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
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal fun interface ProviderCredentialAtomicMover {
    fun replace(source: Path, destination: Path)
}

internal interface ProviderCredentialKeyStore {
    fun getOrCreate(alias: String): SecretKey
    fun getExisting(alias: String): SecretKey?
    fun delete(alias: String)
}

internal class AndroidProviderCredentialKeyStore : ProviderCredentialKeyStore {
    override fun getOrCreate(alias: String): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }

        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        )
        generator.init(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    override fun getExisting(alias: String): SecretKey? {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        return keyStore.getKey(alias, null) as? SecretKey
    }

    override fun delete(alias: String) {
        KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }.deleteEntry(alias)
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
    }
}

/**
 * Stores provider credentials only as AES-256-GCM ciphertext in app-private storage.
 * The encryption key remains non-exportable in Android Keystore. This class does not
 * select a provider, perform network requests, or pass credentials to Termux/QX Core.
 */
internal class AndroidProviderCredentialStore private constructor(
    private val filesDirectory: File,
    private val keyStore: ProviderCredentialKeyStore,
    private val random: SecureRandom,
    private val atomicMover: ProviderCredentialAtomicMover
) {
    constructor(context: Context) : this(
        context.filesDir,
        AndroidProviderCredentialKeyStore(),
        SecureRandom(),
        DEFAULT_ATOMIC_MOVER
    )

    internal constructor(
        filesDirectory: File,
        keyStore: ProviderCredentialKeyStore
    ) : this(filesDirectory, keyStore, SecureRandom(), DEFAULT_ATOMIC_MOVER)

    internal constructor(
        filesDirectory: File,
        keyStore: ProviderCredentialKeyStore,
        atomicMover: ProviderCredentialAtomicMover
    ) : this(filesDirectory, keyStore, SecureRandom(), atomicMover)

    private val directory = File(filesDirectory, DIRECTORY_NAME)

    /**
     * Consumes the supplied character buffer: it is cleared on every exit path.
     * Production UI must pass a mutable buffer and clear its EditText immediately.
     */
    @Synchronized
    fun save(providerId: String, credential: CharArray) {
        try {
            validateProviderId(providerId)
            require(credential.isNotEmpty()) { "بيانات اعتماد المزوّد فارغة" }
            require(credential.none { it == '\u0000' || it == '\n' || it == '\r' }) {
                "بيانات الاعتماد تحتوي محارف تحكم غير مسموحة"
            }

            val encoded = StandardCharsets.UTF_8.newEncoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .encode(CharBuffer.wrap(credential))
            val plaintext = ByteArray(encoded.remaining())
            encoded.get(plaintext)
            if (encoded.hasArray()) encoded.array().fill(0)
            try {
                require(plaintext.size <= MAX_CREDENTIAL_BYTES) {
                    "بيانات الاعتماد تتجاوز الحد المحلي المسموح"
                }
                val key = keyStore.getOrCreate(keyAlias(providerId))
                val nonce = ByteArray(NONCE_BYTES).also(random::nextBytes)
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, nonce))
                cipher.updateAAD(associatedData(providerId))
                val ciphertext = cipher.doFinal(plaintext)
                val envelope = encodeEnvelope(nonce, ciphertext)
                persist(providerId, envelope)
            } finally {
                plaintext.fill(0)
            }
        } finally {
            credential.fill('\u0000')
        }
    }

    /** Compatibility helper for tests and internal callers; UI must use CharArray. */
    @Synchronized
    fun save(providerId: String, credential: String) {
        save(providerId, credential.toCharArray())
    }

    @Synchronized
    fun load(providerId: String): String? {
        val characters = loadChars(providerId) ?: return null
        return try {
            String(characters)
        } finally {
            characters.fill('\u0000')
        }
    }

    /** Returns mutable plaintext characters; the broker consumes and clears this array. */
    @Synchronized
    fun loadChars(providerId: String): CharArray? {
        validateProviderId(providerId)
        requireSafeDirectory(create = false)
        val file = credentialFile(providerId)
        if (!file.exists()) return null
        require(!Files.isSymbolicLink(file.toPath()) && file.isFile) {
            "ملف بيانات اعتماد المزوّد غير صالح"
        }
        check(file.length() in MIN_ENVELOPE_BYTES.toLong()..MAX_ENVELOPE_BYTES.toLong()) {
            "ملف بيانات اعتماد المزوّد تالف أو يتجاوز الحدود؛ احتُفظ به دون تغيير"
        }

        val (nonce, ciphertext) = decodeEnvelope(file.readBytes())
        return try {
            val key = keyStore.getExisting(keyAlias(providerId))
                ?: throw IllegalStateException("مفتاح تشفير بيانات الاعتماد غير موجود")
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, nonce))
            cipher.updateAAD(associatedData(providerId))
            val plaintext = cipher.doFinal(ciphertext)
            try {
                val decoded = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(plaintext))
                try {
                    val characters = CharArray(decoded.remaining())
                    decoded.get(characters)
                    characters
                } finally {
                    if (decoded.hasArray()) decoded.array().fill('\u0000')
                }
            } finally {
                plaintext.fill(0)
            }
        } catch (error: Exception) {
            throw IllegalStateException(
                "تعذر فك تشفير بيانات اعتماد المزوّد؛ احتُفظ بالملف دون تغييره",
                error
            )
        }
    }

    /** Checks for a bounded encrypted file without decrypting or exposing its contents. */
    @Synchronized
    fun hasCredential(providerId: String): Boolean {
        validateProviderId(providerId)
        requireSafeDirectory(create = false)
        val file = credentialFile(providerId)
        if (!file.exists()) return false
        require(!Files.isSymbolicLink(file.toPath()) && file.isFile) {
            "ملف بيانات اعتماد المزوّد غير صالح"
        }
        check(file.length() in MIN_ENVELOPE_BYTES.toLong()..MAX_ENVELOPE_BYTES.toLong()) {
            "ملف بيانات اعتماد المزوّد تالف أو يتجاوز الحدود؛ احتُفظ به دون تغيير"
        }
        return true
    }

    @Synchronized
    fun delete(providerId: String) {
        validateProviderId(providerId)
        requireSafeDirectory(create = false)
        val file = credentialFile(providerId)
        if (file.exists()) {
            require(!Files.isSymbolicLink(file.toPath()) && file.isFile) {
                "ملف بيانات اعتماد المزوّد غير صالح؛ لم يتم حذفه"
            }
            check(file.delete()) { "تعذر حذف ملف بيانات اعتماد المزوّد" }
        }
        keyStore.delete(keyAlias(providerId))
    }

    private fun persist(providerId: String, bytes: ByteArray) {
        requireSafeDirectory(create = true)
        val destination = credentialFile(providerId)
        if (destination.exists()) {
            require(!Files.isSymbolicLink(destination.toPath()) && destination.isFile) {
                "ملف بيانات اعتماد المزوّد غير صالح؛ لم يتم استبداله"
            }
        }
        val temporary = File(directory, ".credential-${UUID.randomUUID()}.tmp")
        check(temporary.createNewFile()) { "تعذر إنشاء ملف مؤقت لبيانات الاعتماد" }
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
                output.fd.sync()
            }
            // Credential replacement must remain atomic. If the filesystem cannot
            // guarantee it, fail closed and preserve the previous credential file.
            atomicMover.replace(temporary.toPath(), destination.toPath())
        } finally {
            if (temporary.exists()) temporary.delete()
        }
    }

    private fun requireSafeDirectory(create: Boolean) {
        if (create && !directory.exists()) {
            check(directory.mkdir()) { "تعذر إنشاء مساحة بيانات اعتماد المزوّد" }
        }
        if (!directory.exists()) return
        require(directory.isDirectory && !Files.isSymbolicLink(directory.toPath()) &&
            directory.canonicalFile.parentFile == filesDirectory.canonicalFile) {
            "مساحة بيانات اعتماد المزوّد غير صالحة"
        }
    }

    private fun credentialFile(providerId: String): File =
        File(directory, digest(providerId) + ".bin")

    private fun keyAlias(providerId: String): String = KEY_ALIAS_PREFIX + digest(providerId)

    private fun associatedData(providerId: String): ByteArray =
        (FORMAT_LABEL + providerId).toByteArray(Charsets.UTF_8)

    private fun encodeEnvelope(nonce: ByteArray, ciphertext: ByteArray): ByteArray {
        val buffer = ByteArrayOutputStream()
        DataOutputStream(buffer).use { output ->
            output.writeInt(FILE_MAGIC)
            output.writeInt(FORMAT_VERSION)
            output.writeByte(nonce.size)
            output.write(nonce)
            output.writeInt(ciphertext.size)
            output.write(ciphertext)
        }
        return buffer.toByteArray().also {
            require(it.size <= MAX_ENVELOPE_BYTES) { "ملف بيانات الاعتماد يتجاوز الحد المحلي" }
        }
    }

    private fun decodeEnvelope(bytes: ByteArray): Pair<ByteArray, ByteArray> {
        try {
            DataInputStream(ByteArrayInputStream(bytes)).use { input ->
                require(input.readInt() == FILE_MAGIC) { "تنسيق بيانات الاعتماد غير صالح" }
                require(input.readInt() == FORMAT_VERSION) { "إصدار بيانات الاعتماد غير مدعوم" }
                val nonceLength = input.readUnsignedByte()
                require(nonceLength == NONCE_BYTES) { "طول nonce غير صالح" }
                val nonce = ByteArray(nonceLength).also(input::readFully)
                val ciphertextLength = input.readInt()
                require(ciphertextLength in (TAG_BYTES + 1)..(MAX_CREDENTIAL_BYTES + TAG_BYTES)) {
                    "طول النص المشفّر غير صالح"
                }
                val ciphertext = ByteArray(ciphertextLength).also(input::readFully)
                require(input.read() == -1) { "ملف بيانات الاعتماد يحتوي بيانات زائدة" }
                return nonce to ciphertext
            }
        } catch (error: Exception) {
            throw IllegalStateException(
                "ملف بيانات اعتماد المزوّد تالف؛ احتُفظ به دون تغيير",
                error
            )
        }
    }

    private fun validateProviderId(providerId: String) {
        require(providerId.matches(PROVIDER_ID_PATTERN)) {
            "معرّف المزوّد غير صالح"
        }
    }

    private fun digest(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 0xff) }

    companion object {
        private val DEFAULT_ATOMIC_MOVER = ProviderCredentialAtomicMover { source, destination ->
            Files.move(
                source,
                destination,
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE
            )
        }
        private const val DIRECTORY_NAME = "ai-provider-credentials"
        private const val KEY_ALIAS_PREFIX = "ali_qx_provider_credential_"
        private const val FORMAT_LABEL = "ALI-QX provider credential v1:"
        private const val FILE_MAGIC = 0x51584352
        private const val FORMAT_VERSION = 1
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val TAG_BITS = 128
        private const val TAG_BYTES = 16
        private const val NONCE_BYTES = 12
        private const val MAX_CREDENTIAL_BYTES = 8 * 1024
        private const val MIN_ENVELOPE_BYTES = 4 + 4 + 1 + NONCE_BYTES + 4 + TAG_BYTES + 1
        private const val MAX_ENVELOPE_BYTES = 4 + 4 + 1 + NONCE_BYTES + 4 +
            MAX_CREDENTIAL_BYTES + TAG_BYTES
        private val PROVIDER_ID_PATTERN = Regex("[a-z0-9][a-z0-9._-]{0,63}")
    }
}
