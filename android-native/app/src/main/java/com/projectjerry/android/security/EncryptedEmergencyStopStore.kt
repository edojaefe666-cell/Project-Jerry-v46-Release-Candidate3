package com.projectjerry.android.security

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

/**
 * Encrypted durable emergency-stop record plus a separate synchronous latch.
 *
 * Engagement writes the latch first. Release writes the encrypted RUNNING record
 * first and clears the latch last. Any interrupted/failed release therefore stays
 * stopped. The latch is app-private and conservative; encrypted state is authenticated
 * with Android Keystore AES-GCM.
 */
class EncryptedEmergencyStopStore(
    context: Context,
    private val preferencesName: String = DEFAULT_PREFERENCES,
    private val latchPreferencesName: String = DEFAULT_LATCH_PREFERENCES,
    private val keyAlias: String = DEFAULT_KEY_ALIAS
) : EmergencyStopStore {
    private val encryptedPreferences: SharedPreferences =
        context.getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
    private val latchPreferences: SharedPreferences =
        context.getSharedPreferences(latchPreferencesName, Context.MODE_PRIVATE)

    override fun read(): EmergencyStopRecord? {
        if (latchPreferences.getBoolean(LATCH_ENGAGED, false)) {
            return EmergencyStopRecord(
                engaged = true,
                sequence = latchPreferences.getLong(LATCH_SEQUENCE, 0),
                changedAtEpochMillis = latchPreferences.getLong(LATCH_CHANGED_AT, 0),
                reason = latchPreferences.getString(LATCH_REASON, null)
                    ?: "Durable emergency-stop latch is engaged"
            )
        }

        val packedText = encryptedPreferences.getString(RECORD_KEY, null)
        if (packedText == null) {
            // A genuinely new install has neither a record nor this app's Keystore key.
            // If the key still exists but the record vanished (for example, app data was
            // cleared independently of Keystore), fail closed instead of silently
            // interpreting lost stop state as a fresh RUNNING installation.
            val keyStore = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }
            check(!keyStore.containsAlias(keyAlias)) {
                "Emergency-stop record is missing while its Keystore key still exists."
            }
            return null
        }
        val packed = Base64.decode(packedText, Base64.NO_WRAP)
        require(packed.size > GCM_IV_BYTES) { "Emergency-stop record is malformed." }
        val iv = packed.copyOfRange(0, GCM_IV_BYTES)
        val ciphertext = packed.copyOfRange(GCM_IV_BYTES, packed.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
        cipher.updateAAD(AUTHENTICATED_CONTEXT)
        val json = JSONObject(String(cipher.doFinal(ciphertext), Charsets.UTF_8))
        require(json.getInt("schemaVersion") == SCHEMA_VERSION) {
            "Emergency-stop record schema is unsupported."
        }
        return EmergencyStopRecord(
            engaged = json.getBoolean("engaged"),
            sequence = json.getLong("sequence"),
            changedAtEpochMillis = json.getLong("changedAtEpochMillis"),
            reason = json.getString("reason")
        )
    }

    override fun write(record: EmergencyStopRecord) {
        require(record.sequence >= 0 && record.changedAtEpochMillis >= 0)
        require(record.reason.length <= EmergencyStopController.MAX_REASON_LENGTH)

        if (record.engaged) {
            check(
                latchPreferences.edit()
                    .putBoolean(LATCH_ENGAGED, true)
                    .putLong(LATCH_SEQUENCE, record.sequence)
                    .putLong(LATCH_CHANGED_AT, record.changedAtEpochMillis)
                    .putString(LATCH_REASON, record.reason)
                    .commit()
            ) { "Unable to persist emergency-stop latch." }
        }

        val json = JSONObject()
            .put("schemaVersion", SCHEMA_VERSION)
            .put("engaged", record.engaged)
            .put("sequence", record.sequence)
            .put("changedAtEpochMillis", record.changedAtEpochMillis)
            .put("reason", record.reason)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        cipher.updateAAD(AUTHENTICATED_CONTEXT)
        val packed = cipher.iv + cipher.doFinal(json.toString().toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(packed, Base64.NO_WRAP)
        check(encryptedPreferences.edit().putString(RECORD_KEY, encoded).commit()) {
            "Unable to persist encrypted emergency-stop state."
        }

        if (!record.engaged) {
            check(latchPreferences.edit().putBoolean(LATCH_ENGAGED, false).commit()) {
                "Unable to release durable emergency-stop latch."
            }
        }
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }
        (keyStore.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEY_STORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                keyAlias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    companion object {
        const val DEFAULT_PREFERENCES = "jerry_emergency_stop_encrypted_v1"
        const val DEFAULT_LATCH_PREFERENCES = "jerry_emergency_stop_latch_v1"
        const val DEFAULT_KEY_ALIAS = "com.projectjerry.emergency.stop.aes.v1"
        private const val ANDROID_KEY_STORE = "AndroidKeyStore"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_BYTES = 12
        private const val GCM_TAG_BITS = 128
        private const val SCHEMA_VERSION = 1
        private const val RECORD_KEY = "encrypted_record"
        private const val LATCH_ENGAGED = "engaged"
        private const val LATCH_SEQUENCE = "sequence"
        private const val LATCH_CHANGED_AT = "changed_at"
        private const val LATCH_REASON = "reason"
        private val AUTHENTICATED_CONTEXT =
            "com.projectjerry.android.emergency-stop.v1".toByteArray(Charsets.UTF_8)
    }
}
