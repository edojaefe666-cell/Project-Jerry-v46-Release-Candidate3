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
}
