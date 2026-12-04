package com.projectjerry.android.security

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.security.KeyStore
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AndroidKeystoreEmergencyStopReplayGuardTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Before fun resetReplayStorage() {
        context.deleteSharedPreferences("jerry_emergency_stop_replay_v1")
        KeyStore.getInstance("AndroidKeyStore").apply {
            load(null)
            deleteEntry("jerry_emergency_stop_replay_aes_gcm_v1")
        }
    }

    @Test fun consumesAssertionIdExactlyOnce() {
        context.deleteSharedPreferences("jerry_emergency_stop_replay_v1")
        val guard = AndroidKeystoreEmergencyStopReplayGuard(context)
        val now = System.currentTimeMillis() / 1000L
        val jti = "recoverytoken_1234567890"
        assertTrue(guard.consumeOnce(jti, now + 60))
        assertFalse(guard.consumeOnce(jti, now + 60))
        assertFalse(AndroidKeystoreEmergencyStopReplayGuard(context).consumeOnce(jti, now + 60))
    }

    @Test fun concurrentInstancesConsumeTheSameAssertionOnlyOnce() {
        val now = System.currentTimeMillis() / 1000L
        val start = CountDownLatch(1)
        val finished = CountDownLatch(2)
        val accepted = AtomicInteger(0)
        val jti = "recoverytoken_concurrent_123456"
        repeat(2) {
            Thread {
                try {
                    start.await()
                    if (AndroidKeystoreEmergencyStopReplayGuard(context).consumeOnce(jti, now + 60)) {
                        accepted.incrementAndGet()
                    }
                } finally {
                    finished.countDown()
                }
            }.start()
        }
        start.countDown()
        finished.await()
        assertEquals(1, accepted.get())
    }

    @Test fun rejectsExpiredAndOverlongReplayEntries() {
        context.deleteSharedPreferences("jerry_emergency_stop_replay_v1")
        val guard = AndroidKeystoreEmergencyStopReplayGuard(context)
        val now = System.currentTimeMillis() / 1000L
        assertFalse(guard.consumeOnce("recoverytoken_expired_123", now))
        assertFalse(guard.consumeOnce("recoverytoken_overlong_123", now + 121))
    }

    @Test fun corruptedReplayStateFailsClosed() {
        context.getSharedPreferences("jerry_emergency_stop_replay_v1", Context.MODE_PRIVATE)
            .edit().putString("consumed_assertions", "not-authenticated-ciphertext").commit()
        val guard = AndroidKeystoreEmergencyStopReplayGuard(context)
        val now = System.currentTimeMillis() / 1000L
        assertFalse(guard.consumeOnce("recoverytoken_corruption_123", now + 30))
    }

    @Test fun deletedReplayCiphertextAfterKeyCreationFailsClosed() {
        context.deleteSharedPreferences("jerry_emergency_stop_replay_v1")
        val first = AndroidKeystoreEmergencyStopReplayGuard(context)
        val now = System.currentTimeMillis() / 1000L
        assertTrue(first.consumeOnce("recoverytoken_seed_123456", now + 60))
        context.deleteSharedPreferences("jerry_emergency_stop_replay_v1")
        assertFalse(AndroidKeystoreEmergencyStopReplayGuard(context)
            .consumeOnce("recoverytoken_after_delete_123", now + 60))
    }
}
