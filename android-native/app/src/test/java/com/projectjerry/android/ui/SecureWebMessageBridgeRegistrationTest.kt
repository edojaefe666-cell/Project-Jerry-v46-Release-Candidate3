package com.projectjerry.android.ui

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SecureWebMessageBridgeRegistrationTest {
    @Test
    fun unsupportedFeatureDoesNotAttemptRegistration() {
        var registrationCalled = false

        val available = SecureWebMessageBridgeRegistration.register(
            featureSupported = false,
            registerListener = { registrationCalled = true },
        )

        assertFalse(available)
        assertFalse(registrationCalled)
    }

    @Test
    fun successfulRegistrationMarksBridgeAvailable() {
        var registrationCalled = false

        val available = SecureWebMessageBridgeRegistration.register(
            featureSupported = true,
            registerListener = { registrationCalled = true },
        )

        assertTrue(available)
        assertTrue(registrationCalled)
    }

    @Test
    fun registrationRuntimeFailureLeavesBridgeUnavailable() {
        val available = SecureWebMessageBridgeRegistration.register(
            featureSupported = true,
            registerListener = { throw IllegalStateException("WebView registration failed") },
        )

        assertFalse(available)
    }
}
