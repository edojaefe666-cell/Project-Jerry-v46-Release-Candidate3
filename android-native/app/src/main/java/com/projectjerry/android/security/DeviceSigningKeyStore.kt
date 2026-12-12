package com.projectjerry.android.security

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Owner-device approval identity held by Android Keystore.
 *
 * The private key is generated inside Android Keystore and is never exported.
 * The public key is safe to register with Jerry's owner-scoped device registry.
 */
class DeviceSigningKeyStore(
    private val alias: String = DEFAULT_ALIAS,
) {
    data class PublicJwk(
        val kty: String = "EC",
        val crv: String = "P-256",
        val x: String,
        val y: String,
    )

    fun createOrGetPublicKey(): PublicJwk {
        val store = keyStore()
        if (!store.containsAlias(alias)) {
            val generator = KeyPairGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_EC,
                ANDROID_KEY_STORE,
            )
            generator.initialize(
                KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
                )
                    .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .setUserAuthenticationRequired(false)
                    .build(),
            )
            generator.generateKeyPair()
        }
        val publicKey = store.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Android Keystore signing public key is unavailable.")
        return PublicJwk(
            x = encodeCoordinate(publicKey.w.affineX),
            y = encodeCoordinate(publicKey.w.affineY),
        )
    }

    /**
     * Validates the challenge fields and constructs the exact canonical payload
     * expected by the TypeScript verifier before using the private Keystore key.
     */
    fun signApprovalChallenge(challengeJson: String): JSONObject {
        require(challengeJson.length in 2..4096) { "Approval challenge is invalid." }
        val challenge = JSONObject(challengeJson)
        val challengeId = challenge.optString("challengeId")
        val nonce = challenge.optString("nonce")
        val ownerUid = challenge.optString("ownerUid")
        val approverDeviceId = challenge.optString("approverDeviceId")
        val targetRegistrationId = challenge.optString("targetRegistrationId")
        val expiresAt = challenge.optString("expiresAt")
        require(challengeId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Challenge ID is invalid." }
        require(nonce.matches(Regex("[A-Za-z0-9_-]{32,256}"))) { "Challenge nonce is invalid." }
        require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Challenge owner is invalid." }
        require(approverDeviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Approver device ID is invalid." }
        require(targetRegistrationId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Target registration ID is invalid." }
        val expiry = Instant.parse(expiresAt)
        val now = Instant.now()
        require(expiry.isAfter(now) && !expiry.isAfter(now.plusSeconds(360))) { "Approval challenge has expired or exceeds its allowed lifetime." }
        val normalizedExpiry = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'")
            .withZone(ZoneOffset.UTC).format(expiry)
        val canonical = """{"purpose":"jerry-device-approval-v1","challengeId":${JSONObject.quote(challengeId)},"nonce":${JSONObject.quote(nonce)},"ownerUid":${JSONObject.quote(ownerUid)},"approverDeviceId":${JSONObject.quote(approverDeviceId)},"targetRegistrationId":${JSONObject.quote(targetRegistrationId)},"expiresAt":${JSONObject.quote(normalizedExpiry)}}"""
        val store = keyStore()
        if (!store.containsAlias(alias)) throw IllegalStateException("This device signing key is not enrolled.")
        val publicKey = store.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Enrolled device signing public key is unavailable.")
        val publicJwk = PublicJwk(
            x = encodeCoordinate(publicKey.w.affineX),
            y = encodeCoordinate(publicKey.w.affineY),
        )
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        return JSONObject()
            .put("challengeId", challengeId)
            .put("signature", signature)
            .put("publicKey", JSONObject().put("kty", publicJwk.kty).put("crv", publicJwk.crv).put("x", publicJwk.x).put("y", publicJwk.y))
    }

    /**
     * Signs only the purpose-bound first-device recovery challenge. Unlike
     * ordinary device approval, this narrowly scoped operation is permitted
     * while Emergency STOP is engaged; it does not authorize execution.
     */
    fun signOwnerFirstDeviceRecoveryChallenge(challengeJson: String): JSONObject {
        require(challengeJson.length in 2..4096) { "Owner recovery challenge is invalid." }
        val challenge = JSONObject(challengeJson)
        val challengeId = challenge.optString("challengeId")
        val credentialId = challenge.optString("credentialId")
        val ownerUid = challenge.optString("ownerUid")
        val userId = challenge.optLong("userId", -1L)
        val requestId = challenge.optString("requestId")
        val deviceId = challenge.optString("deviceId")
        val keyThumbprint = challenge.optString("signingKeyThumbprint")
        val exchangeKeyThumbprint = challenge.optString("exchangeKeyThumbprint")
        val nonce = challenge.optString("nonce")
        val purpose = challenge.optString("purpose")
        val expiresAt = challenge.optString("expiresAt")
        val uuid = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}")
        require(challengeId.matches(uuid) && credentialId.matches(uuid) && requestId.matches(uuid)) {
            "Owner recovery challenge identifiers are invalid."
        }
        require(ownerUid.isNotBlank() && ownerUid.length <= 160 && userId > 0L) {
            "Owner recovery identity is invalid."
        }
        require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Device identifier is invalid." }
        require(keyThumbprint.matches(Regex("[A-Za-z0-9_-]{43}")) &&
            exchangeKeyThumbprint.matches(Regex("[A-Za-z0-9_-]{43}")) &&
            nonce.matches(Regex("[A-Za-z0-9_-]{43}"))) { "Owner recovery proof fields are invalid." }
        require(purpose == "owner-first-device-bootstrap-v1") { "Owner recovery purpose is invalid." }
        val expiry = Instant.parse(expiresAt)
        val now = Instant.now()
        require(expiry.isAfter(now) && !expiry.isAfter(now.plusSeconds(360))) {
            "Owner recovery challenge has expired or exceeds its allowed lifetime."
        }
        val normalizedExpiry = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'")
            .withZone(ZoneOffset.UTC).format(expiry)
        val localPublicKey = createOrGetPublicKey()
        val localThumbprintInput = JSONObject()
            .put("crv", "P-256")
            .put("kty", "EC")
            .put("x", localPublicKey.x)
            .put("y", localPublicKey.y)
            .toString()
            .toByteArray(Charsets.UTF_8)
        val localThumbprint = Base64.encodeToString(
            MessageDigest.getInstance("SHA-256").digest(localThumbprintInput),
            Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
        )
        require(localThumbprint == keyThumbprint) {
            "Recovery challenge is not bound to this Android Keystore key."
        }
        val canonical = listOf(
            "jerry-owner-first-device-recovery-v1",
            ownerUid,
            userId.toString(),
            credentialId,
            challengeId,
            requestId,
            deviceId,
            keyThumbprint,
            exchangeKeyThumbprint,
            nonce,
            purpose,
            normalizedExpiry,
        ).joinToString("\n")
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        return JSONObject()
            .put("challengeId", challengeId)
            .put("signature", signature)
    }

    /**
     * Creates a narrowly scoped proof for the read-only device-session pilot.
     * Request fields that affect authorization are generated/validated here,
     * not accepted as arbitrary JavaScript-provided canonical bytes.
     */
    fun signDeviceSessionCheck(ownerUid: String, deviceId: String): JSONObject {
        require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Owner identity is invalid." }
        require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Registered device ID is invalid." }
        val method = "GET"
        val path = "/api/security/device-session-check"
        val bodySha256 = MessageDigest.getInstance("SHA-256")
            .digest(ByteArray(0))
            .joinToString("") { "%02x".format(it) }
        val timestamp = System.currentTimeMillis().toString()
        val nonceBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val nonce = Base64.encodeToString(
            nonceBytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        val canonical = listOf(
            "jerry-device-request-v1",
            ownerUid,
            deviceId,
            method,
            path,
            bodySha256,
            timestamp,
            nonce,
        ).joinToString("\n")
        val keyStore = keyStore()
        if (!keyStore.containsAlias(alias)) throw IllegalStateException("This device signing key is not enrolled.")
        val enrolledPublicKey = keyStore.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Enrolled device signing public key is unavailable.")
        val publicJwk = PublicJwk(
            x = encodeCoordinate(enrolledPublicKey.w.affineX),
            y = encodeCoordinate(enrolledPublicKey.w.affineY),
        )
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        val proof = JSONObject()
            .put("ownerUid", ownerUid)
            .put("deviceId", deviceId)
            .put("method", method)
            .put("path", path)
            .put("bodySha256", bodySha256)
            .put("timestamp", timestamp)
            .put("nonce", nonce)
            .put("signature", signature)
        val encodedProof = Base64.encodeToString(
            proof.toString().toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
        )
        return JSONObject()
            .put("proof", proof)
            .put("proofHeader", encodedProof)
            .put("publicKey", JSONObject()
                .put("kty", publicJwk.kty)
                .put("crv", publicJwk.crv)
                .put("x", publicJwk.x)
                .put("y", publicJwk.y))
    }


    /**
     * Signs one fixed, read-only JSON body-check request. The body is generated
     * natively and returned unchanged so the WebView sends the exact bytes signed.
     */
    fun signDeviceRequestBodyCheck(ownerUid: String, deviceId: String): JSONObject {
        require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Owner identity is invalid." }
        require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Registered device ID is invalid." }
        val method = "POST"
        val path = "/api/security/device-request-body-check"
        val body = JSONObject().put("probe", "device-proof-body-v1").toString()
        val bodyBytes = body.toByteArray(Charsets.UTF_8)
        require(bodyBytes.size <= 1_048_576) { "Signed request body is too large." }
        val bodySha256 = MessageDigest.getInstance("SHA-256")
            .digest(bodyBytes).joinToString("") { "%02x".format(it) }
        val timestamp = System.currentTimeMillis().toString()
        val nonceBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val nonce = Base64.encodeToString(
            nonceBytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        val canonical = listOf(
            "jerry-device-request-v1", ownerUid, deviceId, method, path,
            bodySha256, timestamp, nonce,
        ).joinToString("\n")
        val store = keyStore()
        if (!store.containsAlias(alias)) throw IllegalStateException("This device signing key is not enrolled.")
        val enrolledPublicKey = store.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Enrolled device signing public key is unavailable.")
        val publicJwk = PublicJwk(
            x = encodeCoordinate(enrolledPublicKey.w.affineX),
            y = encodeCoordinate(enrolledPublicKey.w.affineY),
        )
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        val proof = JSONObject()
            .put("ownerUid", ownerUid).put("deviceId", deviceId)
            .put("method", method).put("path", path).put("bodySha256", bodySha256)
            .put("timestamp", timestamp).put("nonce", nonce).put("signature", signature)
        val header = Base64.encodeToString(
            proof.toString().toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
        )
        return JSONObject().put("body", body).put("proofHeader", header)
            .put("publicKey", JSONObject().put("kty", publicJwk.kty).put("crv", publicJwk.crv)
                .put("x", publicJwk.x).put("y", publicJwk.y))
    }

    /** Signs a DELETE request for revoking one other enrolled device. */
    fun signDeviceRevocation(
        ownerUid: String,
        deviceId: String,
        registrationId: String,
    ): JSONObject {
        require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Owner identity is invalid." }
        require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Registered device ID is invalid." }
        require(registrationId.matches(Regex("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))) {
            "Target registration ID is invalid."
        }
        val method = "DELETE"
        val path = "/api/devices/$registrationId/revoke"
        val bodySha256 = MessageDigest.getInstance("SHA-256")
            .digest(ByteArray(0)).joinToString("") { "%02x".format(it) }
        val timestamp = System.currentTimeMillis().toString()
        val nonceBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val nonce = Base64.encodeToString(nonceBytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        val canonical = listOf(
            "jerry-device-request-v1", ownerUid, deviceId, method, path,
            bodySha256, timestamp, nonce,
        ).joinToString("\n")
        val store = keyStore()
        if (!store.containsAlias(alias)) throw IllegalStateException("This device signing key is not enrolled.")
        val enrolledPublicKey = store.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Enrolled device signing public key is unavailable.")
        val publicJwk = PublicJwk(
            x = encodeCoordinate(enrolledPublicKey.w.affineX),
            y = encodeCoordinate(enrolledPublicKey.w.affineY),
        )
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        val proof = JSONObject()
            .put("ownerUid", ownerUid).put("deviceId", deviceId)
            .put("method", method).put("path", path).put("bodySha256", bodySha256)
            .put("timestamp", timestamp).put("nonce", nonce).put("signature", signature)
        val header = Base64.encodeToString(
            proof.toString().toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
        )
        return JSONObject().put("proof", proof).put("proofHeader", header)
            .put("publicKey", JSONObject().put("kty", publicJwk.kty).put("crv", publicJwk.crv)
                .put("x", publicJwk.x).put("y", publicJwk.y))
    }

    /**
     * Signs one exact owner approval decision request. The route and body are
     * constructed here; callers cannot supply arbitrary paths or request bytes.
     */
    fun signApprovalDecisionRequest(
        ownerUid: String,
        deviceId: String,
        approvalId: String,
        decision: String,
    ): JSONObject {
        require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Owner identity is invalid." }
        require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Registered device ID is invalid." }
        require(approvalId.matches(Regex("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))) {
            "Approval ID is invalid."
        }
        require(decision == "approved" || decision == "rejected") { "Approval decision is invalid." }
        val method = "POST"
        val path = "/api/security/approvals/$approvalId/decision"
        val body = JSONObject().put("decision", decision).toString()
        val bodyBytes = body.toByteArray(Charsets.UTF_8)
        val bodySha256 = MessageDigest.getInstance("SHA-256")
            .digest(bodyBytes).joinToString("") { "%02x".format(it) }
        val timestamp = System.currentTimeMillis().toString()
        val nonceBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val nonce = Base64.encodeToString(nonceBytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        val canonical = listOf(
            "jerry-device-request-v1", ownerUid, deviceId, method, path,
            bodySha256, timestamp, nonce,
        ).joinToString("\n")
        val store = keyStore()
        if (!store.containsAlias(alias)) throw IllegalStateException("This device signing key is not enrolled.")
        val enrolledPublicKey = store.getCertificate(alias)?.publicKey as? ECPublicKey
            ?: throw IllegalStateException("Enrolled device signing public key is unavailable.")
        val signature = signCanonicalChallenge(canonical.toByteArray(Charsets.UTF_8))
        val proof = JSONObject()
            .put("ownerUid", ownerUid).put("deviceId", deviceId)
            .put("method", method).put("path", path).put("bodySha256", bodySha256)
            .put("timestamp", timestamp).put("nonce", nonce).put("signature", signature)
        val header = Base64.encodeToString(
            proof.toString().toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
        )
        return JSONObject().put("body", body).put("proofHeader", header)
            .put("publicKey", JSONObject()
                .put("kty", "EC")
                .put("crv", "P-256")
                .put("x", encodeCoordinate(enrolledPublicKey.w.affineX))
                .put("y", encodeCoordinate(enrolledPublicKey.w.affineY)))
    }

    /** Signs the exact UTF-8 canonical challenge bytes; returns WebCrypto-compatible r||s. */
    fun signCanonicalChallenge(payload: ByteArray): String {
        require(payload.isNotEmpty() && payload.size <= 4096) { "Device signing payload is invalid." }
        val store = keyStore()
        val privateKey = store.getKey(alias, null)
            ?: throw IllegalStateException("Device signing key has not been enrolled.")
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(privateKey as java.security.PrivateKey)
        signer.update(payload)
        val der = signer.sign()
        return Base64.encodeToString(derToRaw(der), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    fun deleteKey() {
        val store = keyStore()
        if (store.containsAlias(alias)) store.deleteEntry(alias)
    }

    private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }

    private fun encodeCoordinate(value: BigInteger): String {
        val raw = value.toByteArray()
        val unsigned = if (raw.size == 33 && raw[0] == 0.toByte()) raw.copyOfRange(1, raw.size) else raw
        require(unsigned.size <= 32) { "P-256 coordinate exceeds 32 bytes." }
        val padded = ByteArray(32)
        unsigned.copyInto(padded, 32 - unsigned.size)
        return Base64.encodeToString(padded, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    private fun derToRaw(der: ByteArray): ByteArray {
        require(der.size in 8..80 && der[0] == 0x30.toByte()) { "ECDSA signature DER sequence is invalid." }
        var offset = 2
        if ((der[1].toInt() and 0xff) == 0x81) offset = 3
        require(der[offset] == 0x02.toByte()) { "ECDSA signature R integer is missing." }
        val rLength = der[offset + 1].toInt() and 0xff
        val rStart = offset + 2
        val sTag = rStart + rLength
        require(sTag + 2 <= der.size && der[sTag] == 0x02.toByte()) { "ECDSA signature S integer is missing." }
        val sLength = der[sTag + 1].toInt() and 0xff
        val sStart = sTag + 2
        require(sStart + sLength <= der.size) { "ECDSA signature is truncated." }
        val r = unsignedInteger(der.copyOfRange(rStart, rStart + rLength))
        val s = unsignedInteger(der.copyOfRange(sStart, sStart + sLength))
        require(r.size <= 32 && s.size <= 32) { "ECDSA signature integer is oversized." }
        return ByteArray(64).also {
            r.copyInto(it, 32 - r.size)
            s.copyInto(it, 64 - s.size)
        }
    }

    private fun unsignedInteger(value: ByteArray): ByteArray {
        var start = 0
        while (start < value.size - 1 && value[start] == 0.toByte()) start++
        return value.copyOfRange(start, value.size)
    }

    companion object {
        const val DEFAULT_ALIAS = "com.projectjerry.device.approval.signing.v1"
        private const val ANDROID_KEY_STORE = "AndroidKeyStore"
    }
}
