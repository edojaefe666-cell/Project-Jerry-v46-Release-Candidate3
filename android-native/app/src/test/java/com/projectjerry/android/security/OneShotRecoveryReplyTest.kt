package com.projectjerry.android.security

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OneShotRecoveryReplyTest {
    @Test
    fun deliversOnlyTheFirstTerminalResponse() {
        val delivered = mutableListOf<String>()
        val reply = OneShotRecoveryReply<String> { delivered += it }

        assertTrue(reply.send("owner-confirmed"))
        assertFalse(reply.send("owner-cancelled"))
        assertFalse(reply.send("activity-destroyed"))
        assertTrue(reply.hasCompleted())
        assertEquals(listOf("owner-confirmed"), delivered)
    }

    @Test
    fun activityTeardownCancellationWinsAgainstLaterDialogCallback() {
        val delivered = mutableListOf<String>()
        val reply = OneShotRecoveryReply<String> { delivered += it }

        // Mirrors onDestroy invoking the pending cancellation closure first.
        assertTrue(reply.send("activity-destroyed"))
        assertFalse(reply.send("dialog-positive-callback"))
        assertEquals(listOf("activity-destroyed"), delivered)
    }

    @Test
    fun concurrentDialogAndTeardownCallbacksDeliverExactlyOnce() {
        val deliveries = AtomicInteger(0)
        val reply = OneShotRecoveryReply<String> { deliveries.incrementAndGet() }
        val ready = CountDownLatch(2)
        val start = CountDownLatch(1)
        val workers = listOf("dialog", "teardown").map { value ->
            Thread {
                ready.countDown()
                start.await()
                reply.send(value)
            }.apply { start() }
        }

        assertTrue(ready.await(5, TimeUnit.SECONDS))
        start.countDown()
        workers.forEach { it.join(5_000) }
        assertTrue(workers.none { it.isAlive })
        assertEquals(1, deliveries.get())
    }

    @Test
    fun deliveryFailureDoesNotPermitASecondResponse() {
        val attempts = AtomicInteger(0)
        val reply = OneShotRecoveryReply<String> {
            attempts.incrementAndGet()
            error("bridge is already gone")
        }

        assertTrue(reply.send("first"))
        assertFalse(reply.send("retry"))
        assertEquals(1, attempts.get())
    }
}
