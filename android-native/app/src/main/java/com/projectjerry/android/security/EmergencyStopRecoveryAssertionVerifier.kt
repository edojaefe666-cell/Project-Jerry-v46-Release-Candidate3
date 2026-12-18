package com.projectjerry.android.security

import android.util.Base64

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.PublicKey
import java.security.Signature

/**
 * Verifies a server-signed ES256 assertion for a future Android-local STOP
 * recovery flow. This class deliberately does not mutate EmergencyStopController.
 *
 * The server must issue an assertion only after validating fresh owner
 * authentication, the registered device's Android Keystore proof, device
 * revocation state, and one-time challenge consumption.
 */
class EmergencyStopRecoveryAssertionVerifier(
    private val pinnedServerKey: PublicKey?,
    private val expectedKeyId: String,
    private val replayGuard: ReplayGuard,
    private val expectedIssuer: String,
    private val expectedAudience: String = "com.projectjerry.android/emergency-stop-local-recovery",
    private val clock: () -> Long = { System.currentTimeMillis() / 1000L },
) {
    interface ReplayGuard {
        /** Atomically records jti until expiresAt; false means already used or storage failed. */
        fun consumeOnce(jti: String, expiresAt: Long): Boolean
    }

    data class VerifiedAssertion(
        val ownerUid: String,
        val deviceId: String,
        val requestId: String,
        val nonce: String,
        val stopEpoch: Long,
        val expiresAt: Long,
        val tokenId: String,
    )

    fun verifyAndConsume(
        compactJws: String,
        expectedOwnerUid: String,
        expectedDeviceId: String,
        expectedRequestId: String,
        expectedNonce: String,
        expectedStopEpoch: Long,
    ): VerifiedAssertion? {
        return try {
            val key = pinnedServerKey ?: return null
            if (compactJws.length !in 80..8192) return null
            val parts = compactJws.split('.')
            if (parts.size != 3 || parts.any { it.isEmpty() }) return null
            val headerBytes = decode(parts[0]) ?: return null
            val payloadBytes = decode(parts[1]) ?: return null
            val signatureBytes = decode(parts[2]) ?: return null
            if (headerBytes.size > 512 || payloadBytes.size > 4096 || signatureBytes.size != 64) return null

            val header = JSONObject(String(headerBytes, Charsets.UTF_8))
            if (header.optString("alg") != "ES256" || header.optString("typ") != "JWT") return null
            val kid = header.optString("kid")
            if (!kid.matches(Regex("[A-Za-z0-9_-]{1,64}")) || kid != expectedKeyId) return null

            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(key)
            verifier.update("${parts[0]}.${parts[1]}".toByteArray(Charsets.US_ASCII))
            if (!verifier.verify(rawEcdsaToDer(signatureBytes))) return null

            val claims = JSONObject(String(payloadBytes, Charsets.UTF_8))
            val issuer = claims.optString("iss")
            val audience = claims.optString("aud")
            val purpose = claims.optString("purpose")
            val ownerUid = claims.optString("ownerUid")
            val deviceId = claims.optString("deviceId")
            val requestId = claims.optString("requestId")
            val nonce = claims.optString("nonce")
            val tokenId = claims.optString("jti")
            val issuedAt = claims.optLong("iat", -1)
            val expiresAt = claims.optLong("exp", -1)
            val stopEpoch = claims.optLong("stopEpoch", -1)
            val now = clock()

            if (issuer != expectedIssuer || audience != expectedAudience ||
                purpose != "jerry-local-emergency-stop-recovery-v1" ||
                ownerUid != expectedOwnerUid || deviceId != expectedDeviceId ||
                requestId != expectedRequestId || nonce != expectedNonce ||
                expectedStopEpoch <= 0 || stopEpoch != expectedStopEpoch ||
                !tokenId.matches(Regex("[A-Za-z0-9_-]{16,128}")) ||
                !requestId.matches(Regex("[a-f0-9]{32}")) ||
                !nonce.matches(Regex("[A-Za-z0-9_-]{43}")) ||
                ownerUid.isBlank() || ownerUid.length > 160 ||
                !deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}")) ||
                issuedAt <= 0 || expiresAt <= now || issuedAt > now + 30 ||
                expiresAt <= issuedAt || expiresAt - issuedAt > 120 ||
                now - issuedAt > 120) return null

            // A missing, throwing, or non-atomic replay store must never authorize recovery.
            if (!replayGuard.consumeOnce(tokenId, expiresAt)) return null
            VerifiedAssertion(ownerUid, deviceId, requestId, nonce, stopEpoch, expiresAt, tokenId)
        } catch (_: Exception) {
            null
        }
    }

    private fun decode(value: String): ByteArray? {
        if (!value.matches(Regex("[A-Za-z0-9_-]+"))) return null
        return try {
            Base64.decode(value, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun rawEcdsaToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64)
        val r = derInteger(raw.copyOfRange(0, 32))
        val s = derInteger(raw.copyOfRange(32, 64))
        val body = r + s
        require(body.size < 128)
        return byteArrayOf(0x30, body.size.toByte()) + body
    }

    private fun derInteger(bytes: ByteArray): ByteArray {
        val unsigned = BigInteger(1, bytes).toByteArray()
        return byteArrayOf(0x02, unsigned.size.toByte()) + unsigned
    }
}
