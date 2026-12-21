package com.ali.qx

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantExecutionControllerTest {
    @Test
    fun executesOnWorkerAndDeliversResult() {
        val controller = AssistantExecutionController()
        val completed = CountDownLatch(1)
        val workerName = AtomicReference<String>()
        val delivered = AtomicReference<String?>()
        try {
            assertTrue(controller.submit(
                operation = {
                    workerName.set(Thread.currentThread().name)
                    "local-result"
                },
                completion = { result ->
                    delivered.set(result.getOrThrow())
                    completed.countDown()
                }
            ))
            assertTrue(completed.await(3, TimeUnit.SECONDS))
            assertTrue(workerName.get().startsWith("qx-assistant-execution"))
            assertEquals("local-result", delivered.get())
            assertFalse(controller.isRunning())
        } finally {
            controller.close()
        }
    }

    @Test
    fun cancellationSuppressesLateCompletion() {
        val controller = AssistantExecutionController()
        val entered = CountDownLatch(1)
        val cancelled = CountDownLatch(1)
        val completed = AtomicBoolean(false)
        try {
            assertTrue(controller.submit(
                operation = { cancellation ->
                    cancellation.onCancel { cancelled.countDown() }
                    entered.countDown()
                    CountDownLatch(1).await()
                    "late"
                },
                completion = { completed.set(true) }
            ))
            assertTrue(entered.await(3, TimeUnit.SECONDS))
            assertTrue(controller.cancelActive())
            assertTrue(cancelled.await(3, TimeUnit.SECONDS))
            Thread.sleep(30)
            assertFalse(completed.get())
            assertFalse(controller.isRunning())
        } finally {
            controller.close()
        }
    }

    @Test
    fun closeRejectsNewWorkAndCancelsActiveWork() {
        val controller = AssistantExecutionController()
        val entered = CountDownLatch(1)
        val cancelled = CountDownLatch(1)
        try {
            assertTrue(controller.submit(
                operation = { cancellation ->
                    cancellation.onCancel { cancelled.countDown() }
                    entered.countDown()
                    CountDownLatch(1).await()
                    Unit
                },
                completion = {}
            ))
            assertTrue(entered.await(3, TimeUnit.SECONDS))
            controller.close()
            assertTrue(cancelled.await(3, TimeUnit.SECONDS))
            assertFalse(controller.submit({ Unit }, {}))
        } finally {
            controller.close()
        }
    }
}
