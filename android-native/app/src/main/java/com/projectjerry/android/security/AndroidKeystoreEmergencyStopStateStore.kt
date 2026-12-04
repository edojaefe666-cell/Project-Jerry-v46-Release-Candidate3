package com.projectjerry.android.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Authenticated, device-local emergency-stop persistence.
 * Any missing, malformed, undecryptable, or unknown state fails closed in the controller.
 */
class AndroidKeystoreEmergencyStopStateStore(context: Context) : EmergencyStopStateStore {
    private val prefs = context.getSharedPreferences("jerry_emergency_stop_v1", Context.MODE_PRIVATE)
    private val alias = "jerry_emergency_stop_aes_gcm_v1"
    private val preferenceKey = "state"

    override fun read(): String? {
        val encoded = prefs.getString(preferenceKey, null) ?: return null
        val packed = Base64.decode(encoded, Base64.NO_WRAP)
        require(packed.size > IV_BYTES) { "Emergency-stop state is malformed" }
        val iv = packed.copyOfRange(0, IV_BYTES)
        val ciphertext = packed.copyOfRange(IV_BYTES, packed.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_BITS, iv))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }

    override fun write(value: String) {
        require(value == ACTIVE_MARKER || value == STOPPED_MARKER) { "Unknown emergency-stop state" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val packed = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(packed, Base64.NO_WRAP)
        check(prefs.edit().putString(preferenceKey, encoded).commit()) {
            "Unable to persist emergency-stop state"
        }
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private companion object {
        const val IV_BYTES = 12
        const val TAG_BITS = 128
        const val ACTIVE_MARKER = "ACTIVE_V1"
        const val STOPPED_MARKER = "STOPPED_V1"
    }
}
