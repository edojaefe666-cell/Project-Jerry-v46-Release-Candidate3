package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class EmergencyStopControllerTest {
    @Before fun resetProcessStopLatchForIsolatedTest() {
        EmergencyStopController(FakeStore("ACTIVE_V1"))
            .resumeAfterOwnerReauthentication(true)
    }

    private class FakeStore(var value: String? = null) : EmergencyStopStateStore {
        var failReads = false
        var failWrites = false
        override fun read(): String? {
            if (failReads) error("storage unavailable")
            return value
        }
        override fun write(value: String) {
            if (failWrites) error("storage write failed")
            this.value = value
        }
    }

    @Test fun missingStateFailsClosed() {
        val controller = EmergencyStopController(FakeStore())
        assertTrue(controller.isStopped())
        try {
            controller.requireDispatchAllowed()
            throw AssertionError("Dispatch should be blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun unknownStateFailsClosed() {
        assertTrue(EmergencyStopController(FakeStore("tampered")).isStopped())
    }

    @Test fun storageFailureFailsClosed() {
        val store = FakeStore("ACTIVE_V1").apply { failReads = true }
        assertTrue(EmergencyStopController(store).isStopped())
    }

    @Test fun engagePersistsStopAndBlocksDispatch() {
        val store = FakeStore("ACTIVE_V1")
        val controller = EmergencyStopController(store)
        controller.engage()
        assertTrue(controller.isStopped())
        assertTrue(store.value == "STOPPED_V1")
    }

    @Test fun ownerReauthenticationRequiredToResume() {
        val store = FakeStore("STOPPED_V1")
        val controller = EmergencyStopController(store)
        assertFalse(controller.resumeAfterOwnerReauthentication(false))
        assertTrue(controller.isStopped())
        assertTrue(controller.resumeAfterOwnerReauthentication(true))
        assertFalse(controller.isStopped())
        controller.requireDispatchAllowed()
    }

    @Test fun stopWaitsForInFlightAtomicDispatchAndBlocksFollowingDispatch() {
        val store = FakeStore("ACTIVE_V1")
        val controller = EmergencyStopController(store)
        val dispatchEntered = CountDownLatch(1)
        val allowDispatchToFinish = CountDownLatch(1)
        val stopFinished = CountDownLatch(1)
        val stopStarted = CountDownLatch(1)
        val dispatchFailed = AtomicBoolean(false)

        val dispatchThread = Thread {
            try {
                controller.withDispatchAllowed {
                    dispatchEntered.countDown()
                    check(allowDispatchToFinish.await(2, TimeUnit.SECONDS))
                }
            } catch (_: Exception) {
                dispatchFailed.set(true)
            }
        }
        dispatchThread.start()
        assertTrue(dispatchEntered.await(2, TimeUnit.SECONDS))

        val stopThread = Thread {
            stopStarted.countDown()
            controller.engage()
            stopFinished.countDown()
        }
        stopThread.start()
        assertTrue(stopStarted.await(2, TimeUnit.SECONDS))
        assertFalse("Stop must wait for the currently atomic dispatch section", stopFinished.await(100, TimeUnit.MILLISECONDS))

        allowDispatchToFinish.countDown()
        assertTrue(stopFinished.await(2, TimeUnit.SECONDS))
        dispatchThread.join(2000)
        stopThread.join(2000)
        assertFalse(dispatchFailed.get())
        assertTrue(controller.isStopped())
        try {
            controller.withDispatchAllowed { throw AssertionError("Stopped dispatch must not run") }
            throw AssertionError("Dispatch should be blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun stopSurvivesControllerRecreation() {
        val store = FakeStore("ACTIVE_V1")
        EmergencyStopController(store).engage()
        assertTrue(EmergencyStopController(store).isStopped())
    }
}
