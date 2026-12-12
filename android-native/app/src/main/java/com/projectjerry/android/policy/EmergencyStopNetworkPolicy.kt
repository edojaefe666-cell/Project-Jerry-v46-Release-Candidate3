package com.projectjerry.android.policy

import android.net.Uri

/**
 * Allows only the public, read-only readiness probe through the WebView's
 * external-request gate while Emergency STOP is engaged.
 *
 * This endpoint exposes readiness only; all owner data and other remote
 * requests remain blocked until the owner-authorized STOP recovery flow.
 */
internal fun isAllowedPublicReadinessProbe(
    method: String,
    requestUri: Uri,
    configuredBackendOrigin: String
): Boolean {
    if (!method.equals("GET", ignoreCase = true)) return false

    val backend = runCatching { Uri.parse(configuredBackendOrigin) }.getOrNull() ?: return false
    if (backend.scheme != "https" || backend.host.isNullOrBlank()) return false
    if (backend.encodedPath !in listOf("", "/") || backend.query != null || backend.fragment != null) return false
    if (backend.authority.isNullOrBlank() || backend.authority?.contains("@") == true) return false

    return requestUri.scheme == "https" &&
        requestUri.host?.equals(backend.host, ignoreCase = true) == true &&
        requestUri.port == backend.port &&
        requestUri.encodedPath == "/readyz" &&
        requestUri.query == null &&
        requestUri.fragment == null &&
        requestUri.authority?.contains("@") == false
}
