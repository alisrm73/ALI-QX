package com.ali.qx

import android.util.AtomicFile
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/** Small seam so JVM tests can supply a deterministic filesystem implementation. */
internal interface AssistantAtomicFile {
    fun openRead(): FileInputStream
    fun startWrite(): FileOutputStream
    fun finishWrite(stream: FileOutputStream)
    fun failWrite(stream: FileOutputStream)
}

internal class PlatformAssistantAtomicFile(baseFile: File) : AssistantAtomicFile {
    private val delegate = AtomicFile(baseFile)
    override fun openRead(): FileInputStream = delegate.openRead()
    override fun startWrite(): FileOutputStream = delegate.startWrite()
    override fun finishWrite(stream: FileOutputStream) = delegate.finishWrite(stream)
    override fun failWrite(stream: FileOutputStream) = delegate.failWrite(stream)
}
