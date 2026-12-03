package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class EmergencyStopControllerTest {
    private lateinit var latch: EmergencyStopProcessLatch

    @Before fun createIsolatedProcessLatch() {
        latch = EmergencyStopProcessLatch()
    }

    private fun controller(store: EmergencyStopStateStore) =
        EmergencyStopController(store, latch)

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
        val stop = controller(FakeStore())
        assertTrue(stop.isStopped())
        try {
            stop.requireDispatchAllowed()
            throw AssertionError("Dispatch should be blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun unknownStateFailsClosed() {
        assertTrue(controller(FakeStore("tampered")).isStopped())
    }

    @Test fun storageFailureFailsClosed() {
        val store = FakeStore("ACTIVE_V1").apply { failReads = true }
        assertTrue(controller(store).isStopped())
    }

    @Test fun engagePersistsStopAndBlocksDispatch() {
        val store = FakeStore("ACTIVE_V1")
        val stop = controller(store)
        stop.engage()
        assertTrue(stop.isStopped())
        assertTrue(store.value == "STOPPED_V1")
    }

    @Test fun noPublicResumePathExists() {
        val stop = controller(FakeStore("STOPPED_V1"))
        assertTrue(stop.isStopped())
        try {
            stop.withDispatchAllowed { throw AssertionError("Stopped dispatch must not run") }
            throw AssertionError("Dispatch should be blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun stopLatchIsSharedAcrossControllersInSameProcess() {
        val store = FakeStore("ACTIVE_V1")
        controller(store).engage()
        assertTrue(EmergencyStopController(store, latch).isStopped())
    }

    @Test fun failedStopPersistenceStillBlocksCurrentProcess() {
        val store = FakeStore("ACTIVE_V1").apply { failWrites = true }
        val stop = controller(store)
        try {
            stop.engage()
            throw AssertionError("Persistence failure should be surfaced")
        } catch (_: IllegalStateException) { }
        assertTrue(stop.isStopped())
        try {
            stop.requireDispatchAllowed()
            throw AssertionError("Dispatch should remain blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun stopWaitsForInFlightAtomicDispatchAndBlocksFollowingDispatch() {
        val store = FakeStore("ACTIVE_V1")
        val stop = controller(store)
        val dispatchEntered = CountDownLatch(1)
        val allowDispatchToFinish = CountDownLatch(1)
        val stopFinished = CountDownLatch(1)
        val stopStarted = CountDownLatch(1)
        val dispatchFailed = AtomicBoolean(false)

        val dispatchThread = Thread {
            try {
                stop.withDispatchAllowed {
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
            stop.engage()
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
        assertTrue(stop.isStopped())
        try {
            stop.withDispatchAllowed { throw AssertionError("Stopped dispatch must not run") }
            throw AssertionError("Dispatch should be blocked")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun localRecoveryRequiresPositiveVerifiedCloudEpoch() {
        val stop = controller(FakeStore("STOPPED_V1"))
        try {
            stop.activateAfterVerifiedCloudRecovery(0L)
            throw AssertionError("A missing cloud epoch must not unlock the device")
        } catch (_: IllegalArgumentException) { }
        assertTrue(stop.isStopped())
    }

    @Test fun localRecoveryPersistsActiveBeforeAllowingDispatch() {
        val store = FakeStore("STOPPED_V1")
        val stop = controller(store)
        stop.activateAfterVerifiedCloudRecovery(7L)
        assertTrue(store.value == "ACTIVE_V1")
        assertFalse(stop.isStopped())
        var dispatched = false
        stop.withDispatchAllowed { dispatched = true }
        assertTrue(dispatched)
    }

    @Test fun localRecoveryPersistenceFailureKeepsProcessLatchStopped() {
        val store = FakeStore("STOPPED_V1").apply { failWrites = true }
        val stop = controller(store)
        try {
            stop.activateAfterVerifiedCloudRecovery(7L)
            throw AssertionError("Failed persistence must prevent local recovery")
        } catch (_: IllegalStateException) { }
        assertTrue(stop.isStopped())
        try {
            stop.withDispatchAllowed { throw AssertionError("Stopped dispatch must not run") }
            throw AssertionError("Dispatch must remain blocked after failed recovery")
        } catch (_: EmergencyStopActiveException) { }
    }

    @Test fun stopSurvivesControllerRecreationWhenStoreIsDurable() {
        val store = FakeStore("ACTIVE_V1")
        controller(store).engage()
        assertTrue(EmergencyStopController(store, EmergencyStopProcessLatch()).isStopped())
    }
}
