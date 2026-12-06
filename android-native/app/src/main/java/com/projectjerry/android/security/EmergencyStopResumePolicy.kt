package com.projectjerry.android.security

/** Allows RESUME only after this exact local STOP generation was confirmed by the server. */
object EmergencyStopResumePolicy {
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
