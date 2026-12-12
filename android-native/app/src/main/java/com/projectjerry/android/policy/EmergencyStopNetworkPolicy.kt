package com.projectjerry.android.policy

import java.net.URI

/**
 * Allows only the public, read-only readiness probe through the WebView's
 * external-request gate while Emergency STOP is engaged.
 *
 * This endpoint exposes readiness only; all owner data and other remote
 * requests remain blocked until the owner-authorized STOP recovery flow.
 *
 * Uses java.net.URI so the policy can be exercised by local JVM unit tests
 * without Android framework stubs.
 */
internal fun isAllowedPublicReadinessProbe(
    method: String,
    requestUrl: String,
    configuredBackendOrigin: String
): Boolean {
    if (!method.equals("GET", ignoreCase = true)) return false

    val backend = runCatching { URI(configuredBackendOrigin) }.getOrNull() ?: return false
    if (!backend.scheme.equals("https", ignoreCase = true) || backend.host.isNullOrBlank()) return false
    if (backend.rawPath !in listOf("", "/") || backend.rawQuery != null ||
        backend.rawFragment != null || backend.rawUserInfo != null
    ) return false

    val request = runCatching { URI(requestUrl) }.getOrNull() ?: return false
    return request.scheme.equals("https", ignoreCase = true) &&
        request.host?.equals(backend.host, ignoreCase = true) == true &&
        request.port == backend.port &&
        request.rawPath == "/readyz" &&
        request.rawQuery == null &&
        request.rawFragment == null &&
        request.rawUserInfo == null
}
