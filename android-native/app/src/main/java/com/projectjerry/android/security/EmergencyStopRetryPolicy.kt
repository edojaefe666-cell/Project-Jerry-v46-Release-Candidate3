package com.projectjerry.android.security

/** Bounded exponential retry schedule for durable native STOP synchronization. */
object EmergencyStopRetryPolicy {
    private const val BASE_DELAY_MILLIS = 5_000L
    private const val MAX_DELAY_MILLIS = 300_000L
    private const val MAX_EXPONENT = 6

    fun delayMillis(attempt: Int): Long {
        val exponent = attempt.coerceAtLeast(0).coerceAtMost(MAX_EXPONENT)
        return minOf(MAX_DELAY_MILLIS, BASE_DELAY_MILLIS * (1L shl exponent))
    }

    /** Restore a persisted value safely; negative/corrupt values return to the initial attempt. */\n    fun restoreAttempt(attempt: Int): Int = attempt.coerceAtLeast(0)\n\n    fun nextAttempt(attempt: Int): Int =
        if (attempt < 0) 1 else if (attempt == Int.MAX_VALUE) Int.MAX_VALUE else attempt + 1
}
