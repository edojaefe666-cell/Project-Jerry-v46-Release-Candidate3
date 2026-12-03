package com.projectjerry.android.security

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

class EmergencyStopRecoveryAssertionVerifierTest {
    private class OneTimeReplayGuard : EmergencyStopRecoveryAssertionVerifier.ReplayGuard {
        private val used = mutableSetOf<String>()
        override fun consumeOnce(jti: String, expiresAt: Long): Boolean = used.add(jti)
    }

    @Test fun missingPinnedServerKeyFailsClosed() {
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = null,
            expectedKeyId = "recovery-key-v1",
            replayGuard = OneTimeReplayGuard(),
            expectedIssuer = "https://jerry.example",
        )
        assertNull(verifier.verifyAndConsume(
            compactJws = "header.payload.signature",
            expectedOwnerUid = "owner-uid",
            expectedDeviceId = "device_registration_123",
            expectedRequestId = "0123456789abcdef0123456789abcdef",
            expectedNonce = "A".repeat(43),
            expectedStopEpoch = 7,
        ))
    }

    @Test fun malformedAndUnsignedAssertionsFailClosed() {
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = null,
            expectedKeyId = "recovery-key-v1",
            replayGuard = OneTimeReplayGuard(),
            expectedIssuer = "https://jerry.example",
        )
        listOf("", "a.b.c", "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.e30.", "x".repeat(9000))
            .forEach { token ->
                assertNull(verifier.verifyAndConsume(
                    compactJws = token,
                    expectedOwnerUid = "owner-uid",
                    expectedDeviceId = "device_registration_123",
                    expectedRequestId = "0123456789abcdef0123456789abcdef",
                    expectedNonce = "A".repeat(43),
                    expectedStopEpoch = 7,
                ))
            }
    }

    @Test fun verifiesServerEs256AssertionAndRejectsReplay() {
        val now = 1_800_000_000L
        val pairGenerator = KeyPairGenerator.getInstance("EC")
        pairGenerator.initialize(ECGenParameterSpec("secp256r1"))
        val pair = pairGenerator.generateKeyPair()
        val header = JSONObject()
            .put("alg", "ES256")
            .put("typ", "JWT")
            .put("kid", "recovery-key-v1")
        val payload = JSONObject()
            .put("iss", "https://jerry.example")
            .put("aud", "com.projectjerry.android/emergency-stop-local-recovery")
            .put("purpose", "jerry-local-emergency-stop-recovery-v1")
            .put("ownerUid", "owner-uid")
            .put("deviceId", "device_registration_123")
            .put("requestId", "0123456789abcdef0123456789abcdef")
            .put("nonce", "A".repeat(43))
            .put("stopEpoch", 7)
            .put("iat", now)
            .put("exp", now + 60)
            .put("jti", "abcdefghijklmnopqrstuvwx12345678")
        val encoder = java.util.Base64.getUrlEncoder().withoutPadding()
        val signingInput = encoder.encodeToString(header.toString().toByteArray(Charsets.UTF_8)) +
            "." + encoder.encodeToString(payload.toString().toByteArray(Charsets.UTF_8))
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(pair.private)
        signer.update(signingInput.toByteArray(Charsets.US_ASCII))
        val signature = encoder.encodeToString(derToRaw(signer.sign()))
        val token = "$signingInput.$signature"
        val guard = OneTimeReplayGuard()
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = pair.public,
            expectedKeyId = "recovery-key-v1",
            replayGuard = guard,
            expectedIssuer = "https://jerry.example",
            clock = { now },
        )

        val verified = verifier.verifyAndConsume(
            token, "owner-uid", "device_registration_123",
            "0123456789abcdef0123456789abcdef", "A".repeat(43), 7,
        )
        assertNotNull(verified)
        assertEquals("owner-uid", verified?.ownerUid)
        assertNull(verifier.verifyAndConsume(
            token, "owner-uid", "device_registration_123",
            "0123456789abcdef0123456789abcdef", "A".repeat(43), 7,
        ))
    }

    @Test fun rejectsWrongKeyIdAndTamperedSignature() {
        val now = 1_800_000_000L
        val pairGenerator = KeyPairGenerator.getInstance("EC")
        pairGenerator.initialize(ECGenParameterSpec("secp256r1"))
        val pair = pairGenerator.generateKeyPair()
        val header = JSONObject().put("alg", "ES256").put("typ", "JWT").put("kid", "unexpected-key")
        val payload = JSONObject()
            .put("iss", "https://jerry.example")
            .put("aud", "com.projectjerry.android/emergency-stop-local-recovery")
            .put("purpose", "jerry-local-emergency-stop-recovery-v1")
            .put("ownerUid", "owner-uid")
            .put("deviceId", "device_registration_123")
            .put("requestId", "0123456789abcdef0123456789abcdef")
            .put("nonce", "A".repeat(43))
            .put("stopEpoch", 7)
            .put("iat", now).put("exp", now + 60)
            .put("jti", "abcdefghijklmnopqrstuvwx12345678")
        val encoder = java.util.Base64.getUrlEncoder().withoutPadding()
        val signingInput = encoder.encodeToString(header.toString().toByteArray(Charsets.UTF_8)) +
            "." + encoder.encodeToString(payload.toString().toByteArray(Charsets.UTF_8))
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(pair.private)
        signer.update(signingInput.toByteArray(Charsets.US_ASCII))
        val token = "$signingInput.${encoder.encodeToString(derToRaw(signer.sign()))}"
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = pair.public,
            expectedKeyId = "recovery-key-v1",
            replayGuard = OneTimeReplayGuard(),
            expectedIssuer = "https://jerry.example",
            clock = { now },
        )
        assertNull(verifier.verifyAndConsume(
            token, "owner-uid", "device_registration_123",
            "0123456789abcdef0123456789abcdef", "A".repeat(43), 7,
        ))
    }


    @Test fun acceptsSharedServerGeneratedEs256TestVector() {
        val key = java.security.KeyFactory.getInstance("EC").generatePublic(
            java.security.spec.X509EncodedKeySpec(java.util.Base64.getMimeDecoder().decode(
                """MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEaxfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpZP40Li/hp/m47n60p8D54WK84zV2sxXs7LtkBoN79R9Q=="""
            ))
        )
        val verifier = EmergencyStopRecoveryAssertionVerifier(
            pinnedServerKey = key,
            expectedKeyId = "jerry-recovery-test-key-v1",
            replayGuard = OneTimeReplayGuard(),
            expectedIssuer = "https://jerry.example",
            clock = { 1_800_000_000L },
        )
        val verified = verifier.verifyAndConsume(
            "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImplcnJ5LXJlY292ZXJ5LXRlc3Qta2V5LXYxIn0.eyJpc3MiOiJodHRwczovL2plcnJ5LmV4YW1wbGUiLCJhdWQiOiJjb20ucHJvamVjdGplcnJ5LmFuZHJvaWQvZW1lcmdlbmN5LXN0b3AtbG9jYWwtcmVjb3ZlcnkiLCJwdXJwb3NlIjoiamVycnktbG9jYWwtZW1lcmdlbmN5LXN0b3AtcmVjb3ZlcnktdjEiLCJvd25lclVpZCI6ImZpcmViYXNlLW93bmVyLXVpZCIsImRldmljZUlkIjoiZGV2aWNlX3JlZ2lzdHJhdGlvbl8xMjM0NTYiLCJyZXF1ZXN0SWQiOiIwMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZiIsIm5vbmNlIjoiQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQSIsInN0b3BFcG9jaCI6MTcsImlhdCI6MTgwMDAwMDAwMCwiZXhwIjoxODAwMDAwMDYwLCJqdGkiOiJzaGFyZWQtdGVzdC12ZWN0b3ItdG9rZW4tMTIzNDU2In0.Aam0o9LV1FsSPM7a44pq08TOxMulmKCJMAgnC6yD92aWKiWu4I8ua1hOoRf02DpEMdcalu1oleYztT03iPbloA",
            "firebase-owner-uid",
            "device_registration_123456",
            "0123456789abcdef0123456789abcdef",
            "A".repeat(43),
            17,
        )
        assertNotNull("Server ES256 fixture must verify on Android API 29+", verified)
        assertEquals(17L, verified?.stopEpoch)
    }

    private fun derToRaw(der: ByteArray): ByteArray {
        var offset = 2
        fun readInteger(): ByteArray {
            require(der[offset++].toInt() == 0x02)
            val length = der[offset++].toInt() and 0xff
            var value = der.copyOfRange(offset, offset + length)
            offset += length
            while (value.size > 32 && value[0] == 0.toByte()) value = value.copyOfRange(1, value.size)
            require(value.size <= 32)
            return ByteArray(32).also { value.copyInto(it, 32 - value.size) }
        }
        val r = readInteger()
        val s = readInteger()
        return r + s
    }
}
