package com.projectjerry.android.security

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class EncryptedEmergencyStopStoreTest {
    private val context: Context
        get() = InstrumentationRegistry.getInstrumentation().targetContext

    private data class StoreFixture(
        val store: EncryptedEmergencyStopStore,
        val encryptedPreferences: String,
        val latchPreferences: String,
        val keyAlias: String
    )

    private fun newFixture(): StoreFixture {
        val suffix = "test-${System.nanoTime()}"
        val encrypted = "jerry-stop-encrypted-$suffix"
        val latch = "jerry-stop-latch-$suffix"
        val alias = "jerry-stop-key-$suffix"
        return StoreFixture(
            EncryptedEmergencyStopStore(context, encrypted, latch, alias),
            encrypted,
            latch,
            alias
        )
    }

    @Test
    fun encryptedStopSurvivesStoreRecreationAndExplicitRelease() {
        val fixture = newFixture()
        fixture.store.write(EmergencyStopRecord(true, 1, 100, "Instrumented stop"))
        val restarted = EncryptedEmergencyStopStore(
            context,
            fixture.encryptedPreferences,
            fixture.latchPreferences,
            fixture.keyAlias
        )
        assertTrue(restarted.read()!!.engaged)

        restarted.write(EmergencyStopRecord(false, 2, 200, "Owner explicitly resumed Jerry"))
        assertFalse(restarted.read()!!.engaged)
    }

    @Test
    fun independentLatchPreservesStopEvenWhenEncryptedRecordIsMissing() {
        val fixture = newFixture()
        fixture.store.write(EmergencyStopRecord(true, 1, 100, "Stop before interrupted write"))
        context.getSharedPreferences(fixture.encryptedPreferences, Context.MODE_PRIVATE)
            .edit().clear().commit()

        val restored = fixture.store.read()!!
        assertTrue(restored.engaged)
        assertTrue(restored.sequence == 1L)
        assertTrue(restored.reason.contains("Stop before interrupted write"))
    }


    @Test
    fun missingRecordWithExistingKeystoreKeyFailsClosed() {
        val fixture = newFixture()
        // Provision a Keystore key by writing a valid RUNNING record.
        fixture.store.write(EmergencyStopRecord(false, 2, 200, "Owner explicitly resumed Jerry"))
        context.getSharedPreferences(fixture.encryptedPreferences, Context.MODE_PRIVATE)
            .edit().clear().commit()
        context.getSharedPreferences(fixture.latchPreferences, Context.MODE_PRIVATE)
            .edit().clear().commit()

        // Keep the Keystore key: a lost record must not be mistaken for first launch.
        org.junit.Assert.assertThrows(IllegalStateException::class.java) {
            fixture.store.read()
        }
    }


    @Test
    fun engagedLatchWinsOverNewerEncryptedRunningRecordDuringInterruptedRelease() {
        val fixture = newFixture()
        fixture.store.write(EmergencyStopRecord(true, 3, 300, "Owner stop before interrupted release"))
        // Model the crash boundary after the encrypted RUNNING record was committed
        // but before the independent durable STOP latch was cleared.
        fixture.store.write(EmergencyStopRecord(false, 4, 400, "Owner explicitly resumed Jerry"))
        context.getSharedPreferences(fixture.latchPreferences, Context.MODE_PRIVATE)
            .edit()
            .putBoolean("engaged", true)
            .putLong("sequence", 3L)
            .putLong("changed_at", 300L)
            .putString("reason", "Owner stop before interrupted release")
            .commit()

        val restored = fixture.store.read()!!
        assertTrue("The durable latch must win over an encrypted RUNNING record.", restored.engaged)
        assertTrue(restored.sequence == 3L)
        assertTrue(restored.reason.contains("Owner stop before interrupted release"))
    }

    @Test
    fun freshInstallWithoutRecordOrKeystoreKeyCanInitialize() {
        val fixture = newFixture()
        assertTrue(fixture.store.read() == null)
    }

    @Test
    fun corruptedEncryptedRecordFailsClosedWhenLatchIsNotEngaged() {
        val fixture = newFixture()
        fixture.store.write(EmergencyStopRecord(false, 2, 200, "Running after owner release"))
        context.getSharedPreferences(fixture.encryptedPreferences, Context.MODE_PRIVATE)
            .edit().putString("encrypted_record", "not-valid-ciphertext").commit()

        org.junit.Assert.assertThrows(Exception::class.java) { fixture.store.read() }
    }
}
