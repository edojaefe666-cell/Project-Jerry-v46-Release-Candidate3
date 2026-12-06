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
