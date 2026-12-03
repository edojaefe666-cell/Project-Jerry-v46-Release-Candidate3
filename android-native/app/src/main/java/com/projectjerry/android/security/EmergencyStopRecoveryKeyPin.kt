package com.projectjerry.android.security

import com.projectjerry.android.BuildConfig
import java.net.URI
import java.security.KeyFactory
import java.security.PublicKey
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec
import android.util.Base64

data class PinnedEmergencyStopRecoveryKey(
    val keyId: String,
    val issuer: String,
    val publicKey: PublicKey,
)

/**
 * Loads only public verification material injected at Android build time.
 * Empty, malformed, or unsupported pins return null; callers must remain STOPPED.
 * The server private signing key is never part of the Android build.
 */
object EmergencyStopRecoveryKeyPin {
    fun loadOrNull(): PinnedEmergencyStopRecoveryKey? {
        return try {
            val keyId = BuildConfig.JERRY_RECOVERY_KEY_ID
            val issuer = BuildConfig.JERRY_RECOVERY_ISSUER
            val encoded = BuildConfig.JERRY_RECOVERY_PUBLIC_KEY_DER_BASE64
            if (!keyId.matches(Regex("[A-Za-z0-9_-]{1,64}")) ||
                encoded.length !in 80..512 ||
                !encoded.matches(Regex("[A-Za-z0-9+/]+={0,2}")) ||
                !isHttpsIssuer(issuer)) return null

            val der = Base64.decode(encoded, Base64.DEFAULT)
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
                uri.userInfo == null && uri.query == null && uri.fragment == null
        } catch (_: Exception) {
            false
        }
    }
}
