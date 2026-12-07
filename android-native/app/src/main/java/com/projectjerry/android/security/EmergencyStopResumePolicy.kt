package com.projectjerry.android.security

/** Allows RESUME only after this exact local STOP generation was confirmed by the server. */
object EmergencyStopResumePolicy {
    data class StopSyncCompletionState(
        val serverEpoch: Long,
        val confirmedStopSequence: Long
    )

    /** Accept only an actual integral JSON number in the supported positive epoch range. */
    fun parsePositiveServerEpoch(value: Any?): Long? {
        val parsed = when (value) {
            is Byte, is Short, is Int, is Long -> (value as Number).toLong()
            is Float, is Double -> {
                val number = (value as Number).toDouble()
                if (!number.isFinite() || number < 1.0 || number >= Long.MAX_VALUE.toDouble() ||
                    number % 1.0 != 0.0
                ) return null
                number.toLong()
            }
            else -> return null
        }
        return parsed.takeIf { it in 1 until Long.MAX_VALUE }
    }

    /** Prevents a delayed response for an older STOP from rolling back a newer epoch. */
    fun newestConfirmedServerEpoch(currentEpoch: Long, responseEpoch: Long): Long? {
        if (currentEpoch < 0L || responseEpoch !in 1 until Long.MAX_VALUE) return null
        return maxOf(currentEpoch, responseEpoch).takeIf { it in 1 until Long.MAX_VALUE }
    }

    /** Values retained when transient STOP retry metadata is cleared after confirmation. */
    fun stopSyncCompletionState(
        serverEpoch: Long,
        localStopSequence: Long
    ): StopSyncCompletionState? =
        if (serverEpoch in 1 until Long.MAX_VALUE && localStopSequence in 1 until Long.MAX_VALUE) {
            StopSyncCompletionState(serverEpoch, localStopSequence)
        } else null

    fun canRequestResume(
        localStopSequence: Long,
        serverConfirmedStopSequence: Long,
        resumePending: Boolean
    ): Boolean =
        localStopSequence in 1 until Long.MAX_VALUE &&
            localStopSequence == serverConfirmedStopSequence &&
            !resumePending

    /** Snapshot only a valid confirmed server STOP generation for owner-authorized RESUME. */
    fun captureConfirmedResumeEpoch(serverEpoch: Long): Long? =
        serverEpoch.takeIf { it in 1 until Long.MAX_VALUE }

    /** A delayed RESUME may release only the same local STOP generation the owner confirmed. */
    fun matchesCapturedResumeStopSequence(capturedSequence: Long, currentSequence: Long): Boolean =
        capturedSequence in 1 until Long.MAX_VALUE && currentSequence == capturedSequence

    /** Queue a new shared STOP after an interrupted RESUME unless one is already durable. */
    fun shouldQueueServerStopAfterInterruptedResume(
        resumePending: Boolean,
        serverStopAlreadyPending: Boolean
    ): Boolean = resumePending && !serverStopAlreadyPending

    /** A durable interrupted-resume marker must restore the local STOP latch after a crash. */
    fun shouldReengageAfterInterruptedResume(
        resumePending: Boolean,
        localStopEngaged: Boolean
    ): Boolean = resumePending && !localStopEngaged
}
