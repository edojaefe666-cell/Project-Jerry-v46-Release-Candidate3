package com.projectjerry.android.security

import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.math.BigInteger
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.AlgorithmParameters
import java.security.spec.ECParameterSpec

@RunWith(AndroidJUnit4::class)
class DeviceSigningKeyStoreTest {
    @Test
    fun createsNonExportableKeyAndSignsChallengeVerifiableByRegisteredPublicKey() {
        val alias = "jerry-test-device-signing-${System.nanoTime()}"
        val store = DeviceSigningKeyStore(alias)
        try {
            val jwk = store.createOrGetPublicKey()
            assertEquals("EC", jwk.kty)
            assertEquals("P-256", jwk.crv)
            assertEquals(43, jwk.x.length)
            assertEquals(43, jwk.y.length)

            val payload = """{"purpose":"jerry-device-approval-v1","nonce":"test-nonce"}""".toByteArray()
            val rawSignature = Base64.decode(
                store.signCanonicalChallenge(payload),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            assertEquals(64, rawSignature.size)

            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.x, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.y, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(
                ECPublicKeySpec(ECPoint(x, y), parameters)
            )
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(payload)
            assertTrue(verifier.verify(rawToDer(rawSignature)))
            assertFalse(store.createOrGetPublicKey().x.isBlank())
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun signsCanonicalOwnerBoundApprovalChallengeAndRejectsExpiredChallenge() {
        val alias = "jerry-test-approval-${System.nanoTime()}"
        val store = DeviceSigningKeyStore(alias)
        try {
            store.createOrGetPublicKey()
            val expiry = java.time.Instant.now().plusSeconds(180).toString()
            val challenge = org.json.JSONObject()
                .put("challengeId", "challenge_1234567890123456")
                .put("nonce", "n".repeat(48))
                .put("ownerUid", "owner-uid-123")
                .put("approverDeviceId", "approver_device_123456")
                .put("targetRegistrationId", "pending_registration_123")
                .put("expiresAt", expiry)
            val proof = store.signApprovalChallenge(challenge.toString())
            val jwk = proof.getJSONObject("publicKey")
            val raw = Base64.decode(
                proof.getString("signature"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            assertEquals(64, raw.size)
            val normalizedExpiry = java.time.format.DateTimeFormatter
                .ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'")
                .withZone(java.time.ZoneOffset.UTC)
                .format(java.time.Instant.parse(expiry))
            val canonical = """{"purpose":"jerry-device-approval-v1","challengeId":"challenge_1234567890123456","nonce":"${"n".repeat(48)}","ownerUid":"owner-uid-123","approverDeviceId":"approver_device_123456","targetRegistrationId":"pending_registration_123","expiresAt":"$normalizedExpiry"}"""
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.getString("x"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.getString("y"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters))
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(raw)))

            val expired = org.json.JSONObject(challenge.toString())
                .put("expiresAt", java.time.Instant.now().minusSeconds(10).toString())
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
                store.signApprovalChallenge(expired.toString())
            }
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun ownerRecoveryProofBindsExchangeKeyThumbprintIntoSignedCanonicalPayload() {
        val alias = "jerry-test-owner-recovery-" + System.nanoTime()
        val store = DeviceSigningKeyStore(alias)
        try {
            val signingJwk = store.createOrGetPublicKey()
            val signingThumbprintInput = org.json.JSONObject()
                .put("crv", "P-256").put("kty", "EC")
                .put("x", signingJwk.x).put("y", signingJwk.y)
                .toString().toByteArray(Charsets.UTF_8)
            val signingThumbprint = Base64.encodeToString(
                java.security.MessageDigest.getInstance("SHA-256").digest(signingThumbprintInput),
                Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
            )
            val exchangeThumbprint = "e".repeat(43)
            val expiry = java.time.Instant.now().plusSeconds(180).toString()
            val challenge = org.json.JSONObject()
                .put("challengeId", "123e4567-e89b-42d3-a456-426614174000")
                .put("credentialId", "123e4567-e89b-42d3-a456-426614174001")
                .put("ownerUid", "firebase-owner-uid")
                .put("userId", 42)
                .put("requestId", "123e4567-e89b-42d3-a456-426614174002")
                .put("deviceId", "registered_device_identifier_123")
                .put("signingKeyThumbprint", signingThumbprint)
                .put("exchangeKeyThumbprint", exchangeThumbprint)
                .put("nonce", "n".repeat(43))
                .put("purpose", "owner-first-device-bootstrap-v1")
                .put("expiresAt", expiry)
            val proof = store.signOwnerFirstDeviceRecoveryChallenge(challenge.toString())
            assertEquals(challenge.getString("challengeId"), proof.getString("challengeId"))
            val normalizedExpiry = java.time.format.DateTimeFormatter
                .ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'")
                .withZone(java.time.ZoneOffset.UTC)
                .format(java.time.Instant.parse(expiry))
            val canonical = listOf(
                "jerry-owner-first-device-recovery-v1",
                "firebase-owner-uid",
                "42",
                challenge.getString("credentialId"),
                challenge.getString("challengeId"),
                challenge.getString("requestId"),
                challenge.getString("deviceId"),
                signingThumbprint,
                exchangeThumbprint,
                challenge.getString("nonce"),
                "owner-first-device-bootstrap-v1",
                normalizedExpiry,
            ).joinToString("\\n")
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(signingJwk.x, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(signingJwk.y, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters))
            val signature = Base64.decode(
                proof.getString("signature"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(signature)))

            val missingExchangeBinding = org.json.JSONObject(challenge.toString())
                .put("exchangeKeyThumbprint", "")
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
                store.signOwnerFirstDeviceRecoveryChallenge(missingExchangeBinding.toString())
            }
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun signsOnlyCanonicalReadOnlyDeviceSessionCheckAndEmitsServerProofHeader() {
        val alias = "jerry-test-request-${System.nanoTime()}"
        val store = DeviceSigningKeyStore(alias)
        try {
            store.createOrGetPublicKey()
            val result = store.signDeviceSessionCheck(
                "firebase-owner-uid",
                "registered_device_identifier_123",
            )
            val proof = result.getJSONObject("proof")
            assertEquals("GET", proof.getString("method"))
            assertEquals("/api/security/device-session-check", proof.getString("path"))
            assertEquals("firebase-owner-uid", proof.getString("ownerUid"))
            assertEquals("registered_device_identifier_123", proof.getString("deviceId"))
            assertEquals(64, proof.getString("bodySha256").length)
            assertEquals(13, proof.getString("timestamp").length)
            assertEquals(43, proof.getString("nonce").length)

            val decodedHeader = String(
                Base64.decode(
                    result.getString("proofHeader"),
                    Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
                ),
                Charsets.UTF_8,
            )
            assertEquals(proof.toString(), decodedHeader)

            val jwk = result.getJSONObject("publicKey")
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.getString("x"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.getString("y"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(
                ECPublicKeySpec(ECPoint(x, y), parameters)
            )
            val canonical = listOf(
                "jerry-device-request-v1",
                proof.getString("ownerUid"),
                proof.getString("deviceId"),
                proof.getString("method"),
                proof.getString("path"),
                proof.getString("bodySha256"),
                proof.getString("timestamp"),
                proof.getString("nonce"),
            ).joinToString("\n")
            val signature = Base64.decode(
                proof.getString("signature"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            assertEquals(64, signature.size)
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(signature)))
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun deviceSessionSigningDoesNotCreateOrReplaceMissingEnrollmentKey() {
        val alias = "jerry-test-unenrolled-${System.nanoTime()}"
        val store = DeviceSigningKeyStore(alias)
        org.junit.Assert.assertThrows(IllegalStateException::class.java) {
            store.signDeviceSessionCheck("firebase-owner-uid", "registered_device_identifier_123")
        }
        val keyStore = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        assertFalse(keyStore.containsAlias(alias))
    }

    @Test
    fun signedBodyCheckDoesNotCreateMissingEnrollmentKey() {
        val alias = "jerry-test-unenrolled-body-" + System.nanoTime()
        val store = DeviceSigningKeyStore(alias)
        org.junit.Assert.assertThrows(IllegalStateException::class.java) {
            store.signDeviceRequestBodyCheck("firebase-owner-uid", "registered_device_identifier_123")
        }
        val keyStore = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        assertFalse(keyStore.containsAlias(alias))
    }

    @Test
    fun signsCanonicalDeleteProofForSpecificDeviceRevocation() {
        val alias = "jerry-test-revoke-" + System.nanoTime()
        val store = DeviceSigningKeyStore(alias)
        try {
            store.createOrGetPublicKey()
            val result = store.signDeviceRevocation(
                "firebase-owner-uid",
                "registered_device_identifier_123",
                "123e4567-e89b-42d3-a456-426614174000",
            )
            val proof = result.getJSONObject("proof")
            assertEquals("DELETE", proof.getString("method"))
            assertEquals(
                "/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke",
                proof.getString("path"),
            )
            assertEquals("firebase-owner-uid", proof.getString("ownerUid"))
            assertEquals("registered_device_identifier_123", proof.getString("deviceId"))
            assertEquals(64, proof.getString("bodySha256").length)
            assertEquals(43, proof.getString("nonce").length)
            val jwk = result.getJSONObject("publicKey")
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.getString("x"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.getString("y"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters))
            val canonical = listOf(
                "jerry-device-request-v1", proof.getString("ownerUid"), proof.getString("deviceId"),
                proof.getString("method"), proof.getString("path"), proof.getString("bodySha256"),
                proof.getString("timestamp"), proof.getString("nonce"),
            ).joinToString("\n")
            val signature = Base64.decode(
                proof.getString("signature"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(signature)))
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun signsExactFixedJsonBodyAndReturnsTheSameBytesForTransmission() {
        val alias = "jerry-test-body-proof-" + System.nanoTime()
        val store = DeviceSigningKeyStore(alias)
        try {
            store.createOrGetPublicKey()
            val result = store.signDeviceRequestBodyCheck(
                "firebase-owner-uid",
                "registered_device_identifier_123",
            )
            val body = result.getString("body")
            assertEquals("""{"probe":"device-proof-body-v1"}""", body)
            val bodyBytes = body.toByteArray(Charsets.UTF_8)
            val proof = Base64.decode(
                result.getString("proofHeader"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            ).toString(Charsets.UTF_8).let { org.json.JSONObject(it) }
            assertEquals("POST", proof.getString("method"))
            assertEquals("/api/security/device-request-body-check", proof.getString("path"))
            assertEquals(
                java.security.MessageDigest.getInstance("SHA-256").digest(bodyBytes)
                    .joinToString("") { "%02x".format(it) },
                proof.getString("bodySha256"),
            )
            val jwk = result.getJSONObject("publicKey")
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.getString("x"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.getString("y"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters))
            val canonical = listOf(
                "jerry-device-request-v1", proof.getString("ownerUid"), proof.getString("deviceId"),
                proof.getString("method"), proof.getString("path"), proof.getString("bodySha256"),
                proof.getString("timestamp"), proof.getString("nonce"),
            ).joinToString("\n")
            val signature = Base64.decode(
                proof.getString("signature"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(signature)))
        } finally {
            store.deleteKey()
        }
    }

    @Test
    fun signsOnlyExactOwnerApprovalDecisionAndRejectsArbitraryOperationInputs() {
        val alias = "jerry-test-approval-decision-" + System.nanoTime()
        val store = DeviceSigningKeyStore(alias)
        try {
            store.createOrGetPublicKey()
            val approvalId = "123e4567-e89b-42d3-a456-426614174000"
            val result = store.signApprovalDecisionRequest(
                "firebase-owner-uid", "registered_device_identifier_123", approvalId, "approved",
            )
            val body = result.getString("body")
            assertEquals("""{"decision":"approved"}""", body)
            val proof = Base64.decode(
                result.getString("proofHeader"),
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            ).toString(Charsets.UTF_8).let { org.json.JSONObject(it) }
            assertEquals("POST", proof.getString("method"))
            assertEquals("/api/security/approvals/$approvalId/decision", proof.getString("path"))
            assertEquals("firebase-owner-uid", proof.getString("ownerUid"))
            assertEquals("registered_device_identifier_123", proof.getString("deviceId"))
            assertEquals(
                java.security.MessageDigest.getInstance("SHA-256").digest(body.toByteArray(Charsets.UTF_8))
                    .joinToString("") { "%02x".format(it) },
                proof.getString("bodySha256"),
            )
            val jwk = result.getJSONObject("publicKey")
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = BigInteger(1, Base64.decode(jwk.getString("x"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val y = BigInteger(1, Base64.decode(jwk.getString("y"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters))
            val canonical = listOf(
                "jerry-device-request-v1", proof.getString("ownerUid"), proof.getString("deviceId"),
                proof.getString("method"), proof.getString("path"), proof.getString("bodySha256"),
                proof.getString("timestamp"), proof.getString("nonce"),
            ).joinToString("\n")
            val signature = Base64.decode(
                proof.getString("signature"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
            )
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(canonical.toByteArray(Charsets.UTF_8))
            assertTrue(verifier.verify(rawToDer(signature)))
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
                store.signApprovalDecisionRequest(
                    "firebase-owner-uid", "registered_device_identifier_123", approvalId, "transfer",
                )
            }
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
                store.signApprovalDecisionRequest(
                    "firebase-owner-uid", "registered_device_identifier_123", "/api/anything", "approved",
                )
            }
        } finally {
            store.deleteKey()
        }
    }

    private fun rawToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64)
        fun integer(part: ByteArray): ByteArray {
            var start = 0
            while (start < part.size - 1 && part[start] == 0.toByte()) start++
            var value = part.copyOfRange(start, part.size)
            if ((value[0].toInt() and 0x80) != 0) value = byteArrayOf(0) + value
            return byteArrayOf(0x02, value.size.toByte()) + value
        }
        val r = integer(raw.copyOfRange(0, 32))
        val s = integer(raw.copyOfRange(32, 64))
        val body = r + s
        return byteArrayOf(0x30, body.size.toByte()) + body
    }
}
