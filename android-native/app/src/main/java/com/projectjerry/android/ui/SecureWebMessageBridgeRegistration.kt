package com.projectjerry.android.ui

/**
 * Registers the trusted WebMessageListener only when WebView supports it.
 * Any runtime registration failure is fail-closed; callers must not substitute
 * an unrestricted JavaScript interface.
 */
internal object SecureWebMessageBridgeRegistration {
    fun register(
        featureSupported: Boolean,
        registerListener: () -> Unit,
    ): Boolean {
        if (!featureSupported) return false
        return try {
            registerListener()
            true
        } catch (_: RuntimeException) {
            false
        }
    }
}
