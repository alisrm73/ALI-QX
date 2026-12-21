package com.ali.qx

import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Activity-owned, single-flight worker for assistant orchestration.
 * All work runs off the main thread. Closing the owner cancels the active operation and rejects
 * future submissions; callbacks are suppressed after cancellation/close.
 */
internal class AssistantExecutionController(
    private val executor: ExecutorService = Executors.newSingleThreadExecutor { task ->
        Thread(task, "qx-assistant-execution").apply { isDaemon = true }
    }
) : AutoCloseable {
    private val lock = Any()
    private var activeCancellation: ProviderRequestCancellation? = null
    private var activeFuture: Future<*>? = null
    private val closed = AtomicBoolean(false)

    fun <T> submit(
        operation: (ProviderRequestCancellation) -> T,
        completion: (Result<T>) -> Unit
    ): Boolean {
        val cancellation = ProviderRequestCancellation()
        synchronized(lock) {
            if (closed.get() || activeCancellation != null) return false
            activeCancellation = cancellation
            activeFuture = executor.submit {
                val result = runCatching {
                    cancellation.throwIfCancelled()
                    operation(cancellation).also { cancellation.throwIfCancelled() }
                }
                val shouldDeliver = synchronized(lock) {
                    if (activeCancellation === cancellation) {
                        activeCancellation = null
                        activeFuture = null
                        !closed.get() && !cancellation.isCancelled()
                    } else {
                        false
                    }
                }
                if (shouldDeliver) runCatching { completion(result) }
            }
        }
        return true
    }

    fun cancelActive(): Boolean {
        val active = synchronized(lock) {
            val cancellation = activeCancellation ?: return false
            val future = activeFuture
            activeCancellation = null
            activeFuture = null
            cancellation to future
        }
        active.first.cancel()
        active.second?.cancel(true)
        return true
    }

    fun isRunning(): Boolean = synchronized(lock) { activeCancellation != null }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        cancelActive()
        executor.shutdownNow()
    }
}
