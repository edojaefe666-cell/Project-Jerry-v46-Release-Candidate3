package com.projectjerry.android.security

import com.projectjerry.android.BuildConfig
import java.net.URI
import java.security.KeyFactory
import java.security.PublicKey
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec

data class PinnedEmergencyStopRecoveryKey(
    val keyId: String,
    val issuer: String,
    val publicKey: PublicKey,
)

/** Loads only public verification material injected at Android build time. */
object EmergencyStopRecoveryKeyPin {
    fun loadOrNull(): PinnedEmergencyStopRecoveryKey? = parse(
        BuildConfig.JERRY_RECOVERY_KEY_ID,
        BuildConfig.JERRY_RECOVERY_ISSUER,
        BuildConfig.JERRY_RECOVERY_PUBLIC_KEY_DER_BASE64,
    )

    /** Pure validation entry point so configured pins can be tested without a production key. */
    internal fun parse(
        keyId: String,
        issuer: String,
        encodedPublicKeyDer: String,
    ): PinnedEmergencyStopRecoveryKey? {
        return try {
            if (!keyId.matches(Regex("[A-Za-z0-9_-]{1,64}")) ||
                encodedPublicKeyDer.length !in 80..512 ||
                !encodedPublicKeyDer.matches(Regex("[A-Za-z0-9+/]+={0,2}")) ||
                !isHttpsIssuer(issuer)) return null
            val der = java.util.Base64.getDecoder().decode(encodedPublicKeyDer)
            if (der.isEmpty() || der.size > 512) return null
            val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(der))
            val ecKey = key as? ECPublicKey ?: return null
            if (ecKey.params.curve.field.fieldSize != 256 ||
                ecKey.params.order.bitLength() != 256) return null
            PinnedEmergencyStopRecoveryKey(keyId, issuer, key)
        } catch (_: Exception) {
            null
        }
    }

    private fun isHttpsIssuer(value: String): Boolean {
        if (value.isBlank() || value.length > 256) return false
        return try {
            val uri = URI(value)
            uri.scheme == "https" && !uri.host.isNullOrBlank() &&
                uri.userInfo == null && uri.query == null && uri.fragment == null &&
                (uri.port == -1 || uri.port in 1..65535)
        } catch (_: Exception) { false }
    }
}
