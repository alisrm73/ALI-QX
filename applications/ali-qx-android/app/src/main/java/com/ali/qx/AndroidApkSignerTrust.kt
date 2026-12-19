package com.ali.qx

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.io.File
import java.security.MessageDigest

internal data class AndroidApkSignerInfo(val sha256: String)

internal class AndroidApkSignerTrust(context: Context) {
    private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    enum class Status { Trusted, Unpinned, Changed }

    fun inspect(apk: File): AndroidApkSignerInfo {
        require(apk.isFile && apk.length() > 0L) { "ملف APK غير موجود أو فارغ" }
        val packageInfo = if (Build.VERSION.SDK_INT >= 33) {
            contextPackageManager.getPackageArchiveInfo(
                apk.absolutePath,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
            )
        } else {
            @Suppress("DEPRECATION")
            contextPackageManager.getPackageArchiveInfo(
                apk.absolutePath,
                if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES
                else PackageManager.GET_SIGNATURES
            )
        } ?: throw IllegalArgumentException("تعذر قراءة بيانات توقيع APK")

        val certificates = if (Build.VERSION.SDK_INT >= 28) {
            val signing = packageInfo.signingInfo
                ?: throw IllegalArgumentException("شهادة توقيع APK غير متاحة")
            require(!signing.hasMultipleSigners()) { "توقيع APK متعدد الشهادات غير مدعوم حالياً" }
            signing.apkContentsSigners
        } else {
            @Suppress("DEPRECATION")
            packageInfo.signatures
        }
        require(certificates != null && certificates.size == 1) {
            "يجب أن يحتوي APK على شهادة توقيع واحدة فقط"
        }
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(certificates[0].toByteArray())
            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
        return AndroidApkSignerInfo(digest)
    }

    fun status(fingerprint: String): Status {
        require(FINGERPRINT.matches(fingerprint)) { "بصمة شهادة غير صالحة" }
        val pinned = preferences.getString(KEY_FINGERPRINT, null)
        return when {
            pinned == null -> Status.Unpinned
            pinned == fingerprint -> Status.Trusted
            else -> Status.Changed
        }
    }

    fun trust(fingerprint: String) {
        require(FINGERPRINT.matches(fingerprint)) { "بصمة شهادة غير صالحة" }
        val existing = preferences.getString(KEY_FINGERPRINT, null)
        require(existing == null || existing == fingerprint) {
            "لا يمكن استبدال شهادة معتمدة دون مسار مراجعة مستقل"
        }
        check(preferences.edit().putString(KEY_FINGERPRINT, fingerprint).commit()) {
            "تعذر حفظ بصمة شهادة APK"
        }
    }

    private val contextPackageManager get() = appContext.packageManager

    companion object {
        private const val PREFERENCES = "qx_apk_signer_trust"
        private const val KEY_FINGERPRINT = "trusted_certificate_sha256"
        private val FINGERPRINT = Regex("^[a-f0-9]{64}$")
    }

    private val appContext = context.applicationContext
}
