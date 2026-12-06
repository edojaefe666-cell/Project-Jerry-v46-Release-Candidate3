package com.projectjerry.android.security

/** Allows RESUME only after this exact local STOP generation was confirmed by the server. */
object EmergencyStopResumePolicy {
    fun canRequestResume(
        localStopSequence: Long,
        serverConfirmedStopSequence: Long,
        resumePending: Boolean
    ): Boolean =
        localStopSequence > 0 &&
            localStopSequence == serverConfirmedStopSequence &&
            !resumePending
}
