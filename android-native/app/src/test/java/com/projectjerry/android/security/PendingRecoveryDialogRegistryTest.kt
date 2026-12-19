package com.projectjerry.android.security

import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingRecoveryDialogRegistryTest {
    @Test
    fun teardownCancelsEveryPendingDialogAndDrainsRegistry() {
        val registry = PendingRecoveryDialogRegistry()
        val first = AtomicInteger(0)
        val second = AtomicInteger(0)

        assertTrue(registry.register("request-one") { first.incrementAndGet() })
        assertTrue(registry.register("request-two") { second.incrementAndGet() })
        assertTrue(registry.contains("request-one"))
        assertTrue(registry.contains("request-two"))

        registry.cancelAll()

        assertEquals(1, first.get())
        assertEquals(1, second.get())
        assertFalse(registry.contains("request-one"))
        assertFalse(registry.contains("request-two"))
        registry.cancelAll()
        assertEquals(1, first.get())
        assertEquals(1, second.get())
    }

    @Test
    fun duplicateRequestIdCannotReplaceOriginalCancellation() {
        val registry = PendingRecoveryDialogRegistry()
        val original = AtomicInteger(0)
        val replacement = AtomicInteger(0)

        assertTrue(registry.register("same-request") { original.incrementAndGet() })
        assertFalse(registry.register("same-request") { replacement.incrementAndGet() })

        registry.cancelAll()

        assertEquals(1, original.get())
        assertEquals(0, replacement.get())
    }

    @Test
    fun cancellationFailureDoesNotPreventOtherDialogsFromBeingCancelled() {
        val registry = PendingRecoveryDialogRegistry()
        val completed = AtomicInteger(0)
        registry.register("throws") { error("dialog is already detached") }
        registry.register("still-cancel") { completed.incrementAndGet() }

        registry.cancelAll()

        assertEquals(1, completed.get())
        assertFalse(registry.contains("throws"))
        assertFalse(registry.contains("still-cancel"))
    }

    @Test
    fun callbackMayRemoveItsOwnEntryDuringTeardown() {
        val registry = PendingRecoveryDialogRegistry()
        val calls = AtomicInteger(0)
        registry.register("self-removing") {
            calls.incrementAndGet()
            registry.remove("self-removing")
        }

        registry.cancelAll()

        assertEquals(1, calls.get())
        assertFalse(registry.contains("self-removing"))
    }
}
