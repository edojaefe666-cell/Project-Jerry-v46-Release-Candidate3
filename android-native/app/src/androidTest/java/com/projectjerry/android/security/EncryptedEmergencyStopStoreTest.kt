package com.projectjerry.android.security

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.security.KeyStore
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class EncryptedEmergencyStopStoreTest {
    private val context: Context
        get() = InstrumentationRegistry.getInstrumentation().targetContext

    private fun newStore(): EncryptedEmergencyStopStore {
        val suffix = "test-${System.nanoTime()}"
        return EncryptedEmergencyStopStore(
            context,
            "jerry-stop-encrypted-$suffix",
            "jerry-stop-latch-$suffix",
            "jerry-stop-key-$suffix"
        )
    }

    @Test
    fun encryptedStopSurvivesStoreRecreationAndExplicitRelease() {
        val store = newStore()
        store.write(EmergencyStopRecord(true, 1, 100, "Instrumented stop"))
        val restarted = EncryptedEmergencyStopStore(
            context,
            storePreferencesName(store),
            latchPreferencesName(store),
            keyAlias(store)
        )
        assertTrue(restarted.read()!!.engaged)

        restarted.write(EmergencyStopRecord(false, 2, 200, "Owner explicitly resumed Jerry"))
        assertFalse(restarted.read()!!.engaged)
    }

    @Test
    fun independentLatchPreservesStopEvenWhenEncryptedRecordIsMissing() {
        val store = newStore()
        store.write(EmergencyStopRecord(true, 1, 100, "Stop before interrupted write"))
        context.getSharedPreferences(storePreferencesName(store), Context.MODE_PRIVATE)
            .edit().clear().commit()

        assertTrue(store.read()!!.engaged)
    }

    @Test
    fun corruptedEncryptedRecordFailsClosedWhenLatchIsNotEngaged() {
        val store = newStore()
        store.write(EmergencyStopRecord(false, 2, 200, "Running after owner release"))
        context.getSharedPreferences(storePreferencesName(store), Context.MODE_PRIVATE)
            .edit().putString("encrypted_record", "not-valid-ciphertext").commit()

        org.junit.Assert.assertThrows(Exception::class.java) { store.read() }
    }

    // Keep the test names unique without exposing production preference names.
    private fun storePreferencesName(store: EncryptedEmergencyStopStore): String =
        store.javaClass.getDeclaredField("preferencesName").let {
            it.isAccessible = true
            it.get(store) as String
        }

    private fun latchPreferencesName(store: EncryptedEmergencyStopStore): String =
        store.javaClass.getDeclaredField("latchPreferencesName").let {
            it.isAccessible = true
            it.get(store) as String
        }

    private fun keyAlias(store: EncryptedEmergencyStopStore): String =
        store.javaClass.getDeclaredField("keyAlias").let {
            it.isAccessible = true
            it.get(store) as String
        }
}
