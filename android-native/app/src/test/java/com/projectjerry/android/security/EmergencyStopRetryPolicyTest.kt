package com.projectjerry.android.security

import org.junit.Assert.assertEquals
import org.junit.Test

class EmergencyStopRetryPolicyTest {
    @Test
    fun retryDelayUsesBoundedExponentialBackoff() {
        assertEquals(5_000L, EmergencyStopRetryPolicy.delayMillis(0))
        assertEquals(10_000L, EmergencyStopRetryPolicy.delayMillis(1))
        assertEquals(20_000L, EmergencyStopRetryPolicy.delayMillis(2))
        assertEquals(40_000L, EmergencyStopRetryPolicy.delayMillis(3))
        assertEquals(300_000L, EmergencyStopRetryPolicy.delayMillis(6))
        assertEquals(300_000L, EmergencyStopRetryPolicy.delayMillis(100))
    }

    @Test
    fun negativeAttemptUsesInitialDelay() {
        assertEquals(5_000L, EmergencyStopRetryPolicy.delayMillis(-1))
    }

    @Test
    fun attemptCounterAdvancesWithoutIntegerOverflow() {
        assertEquals(1, EmergencyStopRetryPolicy.nextAttempt(0))
        assertEquals(8, EmergencyStopRetryPolicy.nextAttempt(7))
        assertEquals(Int.MAX_VALUE, EmergencyStopRetryPolicy.nextAttempt(Int.MAX_VALUE))
    }
    
    @Test
    fun persistedRetryAttemptIsRestoredAfterActivityInitialization() {
        val storedAttempt = 7
        assertEquals(storedAttempt, EmergencyStopRetryPolicy.restoreAttempt(storedAttempt))
        assertEquals(0, EmergencyStopRetryPolicy.restoreAttempt(-1))
        assertEquals(Int.MAX_VALUE, EmergencyStopRetryPolicy.restoreAttempt(Int.MAX_VALUE))
    }
}
