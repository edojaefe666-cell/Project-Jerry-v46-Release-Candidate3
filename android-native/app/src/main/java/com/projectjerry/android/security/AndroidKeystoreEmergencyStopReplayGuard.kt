package com.projectjerry.android.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Durable, encrypted, one-time assertion replay guard.
 * Corrupt state, key loss, Keystore failure, or a failed synchronous commit
 * returns false and therefore never authorizes local recovery.
 */
class AndroidKeystoreEmergencyStopReplayGuard(context: Context) :
    EmergencyStopRecoveryAssertionVerifier.ReplayGuard {

    private val prefs = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    @Synchronized
    override fun consumeOnce(jti: String, expiresAt: Long): Boolean {
        return try {
            val now = System.currentTimeMillis() / 1000L
            if (!jti.matches(Regex("[A-Za-z0-9_-]{16,128}")) ||
                expiresAt <= now || expiresAt > now + MAX_TTL_SECONDS) return false

            val entries = readEntries() ?: return false
            entries.entries.removeAll { it.value <= now }
            if (entries.containsKey(jti) || entries.size >= MAX_ENTRIES) return false
            entries[jti] = expiresAt
            writeEntries(entries)
        } catch (_: Exception) {
            false
        }
    }

    private fun readEntries(): MutableMap<String, Long>? {
        val encoded = prefs.getString(STATE_KEY, null) ?: return mutableMapOf()
        val packed = Base64.decode(encoded, Base64.NO_WRAP)
        require(packed.size > IV_BYTES + TAG_BYTES) { "Replay state is malformed" }
        val iv = packed.copyOfRange(0, IV_BYTES)
        val ciphertext = packed.copyOfRange(IV_BYTES, packed.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_BITS, iv))
        val json = JSONObject(String(cipher.doFinal(ciphertext), Charsets.UTF_8))
        val result = mutableMapOf<String, Long>()
        val keys = json.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            val expiry = json.optLong(key, -1)
            if (!key.matches(Regex("[A-Za-z0-9_-]{16,128}")) || expiry <= 0) return null
            result[key] = expiry
        }
        if (result.size > MAX_ENTRIES) return null
        return result
    }

    private fun writeEntries(entries: Map<String, Long>): Boolean {
        val json = JSONObject()
        entries.forEach { (key, expiry) -> json.put(key, expiry) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val packed = cipher.iv + cipher.doFinal(json.toString().toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(packed, Base64.NO_WRAP)
        return prefs.edit().putString(STATE_KEY, encoded).commit()
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build(),
        )
        return generator.generateKey()
    }

    private companion object {
        const val PREFERENCES = "jerry_emergency_stop_replay_v1"
        const val STATE_KEY = "consumed_assertions"
        const val KEY_ALIAS = "jerry_emergency_stop_replay_aes_gcm_v1"
        const val IV_BYTES = 12
        const val TAG_BYTES = 16
        const val TAG_BITS = 128
        const val MAX_TTL_SECONDS = 120
        const val MAX_ENTRIES = 128
    }
}
