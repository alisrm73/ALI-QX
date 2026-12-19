package com.ali.qx

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File

/**
 * Read-only, URI-grant-only access to APKs that pass a fresh local integrity
 * inspection. Arbitrary paths and write modes are never accepted.
 */
class AndroidBuildArtifactProvider : ContentProvider() {
    private lateinit var artifactStore: AndroidBuildArtifactStore

    override fun onCreate(): Boolean {
        val appContext = context ?: return false
        artifactStore = AndroidBuildArtifactStore(appContext, ProjectStore(appContext))
        return true
    }

    override fun getType(uri: Uri): String {
        artifactStore.inspect(jobIdFrom(uri))
        return APK_MIME_TYPE
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?
    ): Cursor {
        require(selection == null && selectionArgs == null && sortOrder == null) {
            "استعلام APK غير مدعوم"
        }
        val info = artifactStore.inspect(jobIdFrom(uri))
        val columns = projection?.map { column ->
            require(column == OpenableColumns.DISPLAY_NAME || column == OpenableColumns.SIZE) {
                "عمود بيانات APK غير مدعوم"
            }
            column
        }?.toTypedArray() ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return MatrixCursor(columns, 1).apply {
            addRow(columns.map { column ->
                when (column) {
                    OpenableColumns.DISPLAY_NAME -> info.fileName
                    OpenableColumns.SIZE -> info.sizeBytes
                    else -> error("عمود بيانات APK غير مدعوم")
                }
            })
        }
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        require(mode == "r") { "ملفات APK متاحة للقراءة فقط" }
        val info = artifactStore.inspect(jobIdFrom(uri))
        val appContext = context ?: error("سياق التطبيق غير متاح")
        val file = File(appContext.filesDir, "android-build-artifacts/" + info.fileName)
        require(file.isFile && !java.nio.file.Files.isSymbolicLink(file.toPath()) &&
            file.canonicalFile.parentFile == File(appContext.filesDir, "android-build-artifacts").canonicalFile) {
            "مسار APK تغيّر بعد التحقق"
        }
        val signerTrust = AndroidApkSignerTrust(appContext)
        val signer = signerTrust.inspect(file)
        require(signerTrust.status(signer.sha256) == AndroidApkSignerTrustPolicy.Status.Trusted) {
            "شهادة توقيع APK غير معتمدة أو تغيرت؛ رُفض تسليم الملف"
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? =
        throw UnsupportedOperationException("APK provider is read-only")

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int =
        throw UnsupportedOperationException("APK provider is read-only")

    override fun update(
        uri: Uri,
        values: ContentValues?,
        selection: String?,
        selectionArgs: Array<out String>?
    ): Int = throw UnsupportedOperationException("APK provider is read-only")

    private fun jobIdFrom(uri: Uri): String {
        val appContext = context ?: error("سياق التطبيق غير متاح")
        require(uri.scheme == "content" &&
            uri.authority == appContext.packageName + ".build-artifacts" &&
            uri.query == null && uri.fragment == null &&
            uri.pathSegments.size == 2 && uri.pathSegments[0] == "artifact") {
            "رابط APK غير صالح"
        }
        return uri.pathSegments[1]
    }

    companion object {
        const val APK_MIME_TYPE = "application/vnd.android.package-archive"
    }
}
