package com.ali.qx

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.Closeable
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.UUID

/** Per-invocation Ed25519 signer. The private key never leaves Android Keystore. */
internal class AndroidRepairApprovalSigner : Closeable, AndroidWorkspaceRepairSigner {
    private val alias = "ali_qx_repair_" + UUID.randomUUID().toString().replace("-", "")
    private val keyPair: KeyPair
    private var closed = false

    init {
        check(Build.VERSION.SDK_INT >= 33) {
            "توقيع الإصلاح يتطلب Android 13 أو أحدث لدعم Ed25519 في Android Keystore"
        }
        val generator = KeyPairGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_EC,
            ANDROID_KEYSTORE
        )
        generator.initialize(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
            )
                .setAlgorithmParameterSpec(ECGenParameterSpec("ed25519"))
                .setDigests(KeyProperties.DIGEST_NONE)
                .build()
        )
        keyPair = generator.generateKeyPair()
    }

    override fun publicKeyPem(): String {
        check(!closed) { "مفتاح موافقة الإصلاح مغلق" }
        val encoded = Base64.encodeToString(keyPair.public.encoded, Base64.NO_WRAP)
        val wrapped = encoded.chunked(64).joinToString("\n")
        return "-----BEGIN PUBLIC KEY-----\n$wrapped\n-----END PUBLIC KEY-----\n"
    }

    override fun sign(serializedChallenge: String): String {
        check(!closed) { "مفتاح موافقة الإصلاح مغلق" }
        require(serializedChallenge.toByteArray(Charsets.UTF_8).size <= 16 * 1024) {
            "تحدي الموافقة يتجاوز الحد المحلي"
        }
        val signer = Signature.getInstance("Ed25519")
        signer.initSign(keyPair.private)
        signer.update(serializedChallenge.toByteArray(Charsets.UTF_8))
        val signature = signer.sign()
        check(signature.size == 64) { "نتج توقيع Ed25519 بطول غير صالح" }
        return Base64.encodeToString(
            signature,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
    }

    override fun close() {
        if (closed) return
        closed = true
        runCatching {
            KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }.deleteEntry(alias)
        }
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
    }
}
