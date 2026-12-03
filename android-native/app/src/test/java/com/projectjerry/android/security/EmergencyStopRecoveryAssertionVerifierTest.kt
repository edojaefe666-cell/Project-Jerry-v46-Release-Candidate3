package com.projectjerry.android.security

import org.junit.Assert.assertNull
import org.junit.Test

class EmergencyStopRecoveryAssertionVerifierTest {
    private val replayGuard = object : EmergencyStopRecoveryAssertionVerifier.ReplayGuard {
        override fun consumeOnce(jti: String, expiresAt: Long): Boolean = false
    }

    @Test fun missingPinnedServerKeyFailsClosed() {
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = null,
            expectedKeyId = "recovery-key-v1",
            replayGuard = replayGuard,
            expectedIssuer = "https://jerry.example",
        )
        assertNull(verifier.verifyAndConsume(
            compactJws = "header.payload.signature",
            expectedOwnerUid = "owner-uid",
            expectedDeviceId = "device_registration_123",
            expectedRequestId = "0123456789abcdef0123456789abcdef",
            expectedNonce = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
            expectedStopEpoch = 7,
        ))
    }

    @Test fun malformedAndUnsignedAssertionsFailClosed() {
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = null,
            expectedKeyId = "recovery-key-v1",
            replayGuard = replayGuard,
            expectedIssuer = "https://jerry.example",
        )
        listOf("", "a.b.c", "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.e30.", "x".repeat(9000))
            .forEach { token ->
                assertNull(verifier.verifyAndConsume(
                    compactJws = token,
                    expectedOwnerUid = "owner-uid",
                    expectedDeviceId = "device_registration_123",
                    expectedRequestId = "0123456789abcdef0123456789abcdef",
                    expectedNonce = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
                    expectedStopEpoch = 7,
                ))
            }
    }
}
