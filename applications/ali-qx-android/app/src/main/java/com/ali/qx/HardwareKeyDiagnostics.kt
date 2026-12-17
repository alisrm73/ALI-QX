package com.ali.qx

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.UUID
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory

/**
 * Read-only hardware-security diagnostic for W2 planning.
 *
 * Generates short-lived AES test keys in Android Keystore, reads their
 * KeyInfo security level, and deletes each alias immediately. It does not
 * create a persistent application key or configure a rollback anchor.
 */
internal object HardwareKeyDiagnostics {
    fun run(): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return "يتطلب تحديد مستوى الحماية الدقيق Android 12 أو أحدث.\n" +
                "إصدار الجهاز الحالي: API " + Build.VERSION.SDK_INT
        }

        val standard = inspectKey(strongBox = false)
        val strongBox = inspectKey(strongBox = true)

        return buildString {
            append("إصدار Android: ")
            append(Build.VERSION.RELEASE)
            append(" (API ")
            append(Build.VERSION.SDK_INT)
            append(")\n\n")
            append("مفتاح Android Keystore العادي: ")
            append(standard)
            append("\n\n")
            append("نتيجة اختبار StrongBox: ")
            append(strongBox)
            append("\n\n")
            append("هذا فحص لمستوى حماية المفاتيح فقط؛ لا يثبت وجود عدّاد رتيب " +
                "ولا يفعّل حماية منع استرجاع سجل قديم.")
        }
    }

    private fun inspectKey(strongBox: Boolean): String {
        val alias = "ali_qx_w2_diag_" +
            (if (strongBox) "strongbox_" else "standard_") +
            UUID.randomUUID().toString().replace("-", "")
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

        try {
            val builder = KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)

            if (strongBox) builder.setIsStrongBoxBacked(true)

            val generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore"
            )
            generator.init(builder.build())
            val key: SecretKey = generator.generateKey()
            val factory = SecretKeyFactory.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore"
            )
            // getKeySpec is generic at the Java boundary; cast its KeySpec result
            // to KeyInfo so Kotlin exposes the API 31 getSecurityLevel() method.
            val info = factory.getKeySpec(key, KeyInfo::class.java) as KeyInfo

            return when (info.getSecurityLevel()) {
                KeyProperties.SECURITY_LEVEL_STRONGBOX -> "نجح — المفتاح محمي داخل StrongBox (عتاد أمني مخصص)"
                KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE — بيئة تنفيذ موثوقة"
                KeyProperties.SECURITY_LEVEL_SOFTWARE -> "برمجي — دون إثبات حماية عتادية"
                else -> "مستوى غير معروف: " + info.getSecurityLevel()
            }
        } catch (error: Exception) {
            val reason = error.javaClass.simpleName.ifBlank { "خطأ غير محدد" }
            return if (strongBox) {
                "تعذّر إنشاء مفتاح StrongBox ($reason). هذا وحده لا يثبت غياب العتاد."
            } else {
                "تعذّر فحص المفتاح العادي ($reason)."
            }
        } finally {
            runCatching { keyStore.deleteEntry(alias) }
        }
    }
}
