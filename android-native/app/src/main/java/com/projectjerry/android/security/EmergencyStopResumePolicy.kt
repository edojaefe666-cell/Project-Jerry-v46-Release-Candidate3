package com.projectjerry.android.security

/** Allows RESUME only after this exact local STOP generation was confirmed by the server. */
object EmergencyStopResumePolicy {
    data class StopSyncCompletionState(
        val serverEpoch: Long,
        val confirmedStopSequence: Long
    )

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

    /** A durable interrupted-resume marker must restore the local STOP latch after a crash. */
    fun shouldReengageAfterInterruptedResume(
        resumePending: Boolean,
        localStopEngaged: Boolean
    ): Boolean = resumePending && !localStopEngaged
}
