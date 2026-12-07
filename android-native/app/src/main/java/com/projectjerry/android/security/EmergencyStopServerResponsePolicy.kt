package com.projectjerry.android.security

/** Strictly validate the backend's actual HTTP and shared-control response before native state changes. */
internal fun confirmsEmergencyStopServerState(
    action: String,
    httpStatus: Int,
    sharedStopped: Boolean?,
    executionBlocked: Boolean?,
): Boolean {
    if (httpStatus !in 200..299 || executionBlocked == null || sharedStopped == null) return false
    return when (action) {
        "stop" -> sharedStopped && executionBlocked
        "resume" -> !sharedStopped && !executionBlocked
        else -> false
    }
}


/** Require the exact resulting server epoch for an owner-confirmed RESUME. */
internal fun confirmsEmergencyStopServerEpoch(
    action: String,
    responseEpoch: Long?,
    expectedResumeEpoch: Long? = null,
): Boolean {
    if (responseEpoch == null || responseEpoch < 1L || responseEpoch == Long.MAX_VALUE) return false
    return when (action) {
        "stop" -> true
        "resume" -> expectedResumeEpoch != null &&
            expectedResumeEpoch in 1 until Long.MAX_VALUE &&
            responseEpoch == expectedResumeEpoch + 1L
        else -> false
    }
}


/** A response may acknowledge only the exact native request that was submitted. */
internal fun matchesEmergencyStopRequestId(requestId: String, responseRequestId: String?): Boolean =
    requestId.matches(Regex("[A-Za-z0-9_-]{8,128}")) && responseRequestId == requestId


/** A follow-up GET must still report the exact RESUME generation as running. */
internal fun confirmsEmergencyStopResumeReadback(
    httpStatus: Int,
    sharedStopped: Boolean?,
    executionBlocked: Boolean?,
    currentEpoch: Long?,
    expectedResumeEpoch: Long?,
): Boolean =
    confirmsEmergencyStopServerState("resume", httpStatus, sharedStopped, executionBlocked) &&
        expectedResumeEpoch != null &&
        expectedResumeEpoch in 1 until Long.MAX_VALUE - 1L &&
        currentEpoch == expectedResumeEpoch + 1L
