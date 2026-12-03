package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopControllerTest {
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

    @Test fun stopSurvivesControllerRecreation() {
        val store = FakeStore("ACTIVE_V1")
        EmergencyStopController(store).engage()
        assertTrue(EmergencyStopController(store).isStopped())
    }
}
