package com.projectjerry.android.security

import java.net.URI

/**
 * Permit only GET status reads and POST owner updates to the exact configured
 * HTTPS emergency-stop endpoint. Every other method, host, and path is rejected.
 */
internal fun isAllowedEmergencyStopSyncRequest(method: String, requestUrl: String, backendOrigin: String): Boolean {
    if (!(method.equals("POST", ignoreCase = true) || method.equals("GET", ignoreCase = true)) || backendOrigin.isBlank()) return false
    return try {
        val origin = URI(backendOrigin)
        val request = URI(requestUrl)
        val originIsClean = origin.scheme == "https" && !origin.host.isNullOrBlank() &&
            origin.rawUserInfo == null && (origin.rawPath.isNullOrEmpty() || origin.rawPath == "/") &&
            origin.rawQuery == null && origin.rawFragment == null
        val requestIsClean = request.scheme == "https" && !request.host.isNullOrBlank() &&
            request.rawUserInfo == null && request.rawPath == "/api/security/emergency-stop" &&
            request.rawQuery == null && request.rawFragment == null
        originIsClean && requestIsClean &&
            origin.host.equals(request.host, ignoreCase = true) && effectivePort(origin) == effectivePort(request)
    } catch (_: Exception) {
        false
    }
}

private fun effectivePort(uri: URI): Int = if (uri.port == -1) 443 else uri.port
