package com.projectjerry.android.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopControllerTest {
    private class MemoryStore(var record: EmergencyStopRecord? = null) : EmergencyStopStore {
        var failReads = false
        var failWrites = false

        override fun read(): EmergencyStopRecord? {
            if (failReads) error("simulated read failure")
            return record
        }

        override fun write(record: EmergencyStopRecord) {
            if (failWrites) error("simulated write failure")
            this.record = record
        }
    }

    @Test
    fun startsRunningWhenNoStopRecordExists() {
        val controller = EmergencyStopController(MemoryStore()) { 100L }
        assertEquals(EmergencyStopStatus.RUNNING, controller.snapshot().status)
        assertFalse(controller.isBlocked())
        controller.requireExecutionAllowed()
    }

    @Test
    fun engagementPersistsAndBlocksExecution() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 200L }
        val stopped = controller.engage("Owner pressed stop")
        assertEquals(EmergencyStopStatus.STOPPED, stopped.status)
        assertTrue(stopped.blocksExecution)
        assertTrue(store.record!!.engaged)
        assertEquals("Owner pressed stop", store.record!!.reason)
        assertThrows(IllegalStateException::class.java) { controller.requireExecutionAllowed() }
    }

    @Test
    fun stopSurvivesControllerRecreation() {
        val store = MemoryStore()
        EmergencyStopController(store) { 300L }.engage("Persistent stop")
        val restarted = EmergencyStopController(store) { 400L }
        assertEquals(EmergencyStopStatus.STOPPED, restarted.snapshot().status)
        assertThrows(IllegalStateException::class.java) { restarted.requireExecutionAllowed() }
    }

    @Test
    fun releaseRequiresExplicitOwnerConfirmation() {
        val controller = EmergencyStopController(MemoryStore()) { 500L }
        controller.engage()
        assertThrows(IllegalArgumentException::class.java) { controller.release(ownerConfirmed = false) }
        assertTrue(controller.isBlocked())
    }

    @Test
    fun confirmedReleasePersistsRunningState() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 600L }
        controller.engage()
        val running = controller.release(ownerConfirmed = true)
        assertEquals(EmergencyStopStatus.RUNNING, running.status)
        assertFalse(running.blocksExecution)
        assertFalse(store.record!!.engaged)
        controller.requireExecutionAllowed()
    }

    @Test
    fun atomicResumeReleaseRejectsSupersededLocalStopSequence() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 900L }
        val firstStop = controller.engage("First STOP")
        controller.release(ownerConfirmed = true)
        val secondStop = controller.engage("Newer STOP")

        assertEquals(null, controller.releaseIfSequence(
            ownerConfirmed = true,
            expectedSequence = firstStop.sequence
        ))
        assertEquals(EmergencyStopStatus.STOPPED, controller.snapshot().status)
        assertEquals(secondStop.sequence, controller.snapshot().sequence)
        assertTrue(store.record!!.engaged)
    }

    @Test
    fun atomicResumeReleaseAcceptsOnlyCurrentLocalStopSequence() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 950L }
        val stop = controller.engage("Confirmed STOP")

        val released = controller.releaseIfSequence(
            ownerConfirmed = true,
            expectedSequence = stop.sequence
        )

        assertEquals(EmergencyStopStatus.RUNNING, released?.status)
        assertFalse(store.record!!.engaged)
    }

    @Test
    fun atomicResumeReleaseStillRequiresOwnerConfirmation() {
        val controller = EmergencyStopController(MemoryStore()) { 975L }
        val stop = controller.engage("Confirmed STOP")
        assertThrows(IllegalArgumentException::class.java) {
            controller.releaseIfSequence(ownerConfirmed = false, expectedSequence = stop.sequence)
        }
        assertEquals(EmergencyStopStatus.STOPPED, controller.snapshot().status)
    }

    @Test
    fun atomicResumeReleasePersistenceFailureLocksAndRetainsStoredStop() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 980L }
        val stop = controller.engage("Persisted STOP")
        store.failWrites = true

        assertThrows(IllegalStateException::class.java) {
            controller.releaseIfSequence(ownerConfirmed = true, expectedSequence = stop.sequence)
        }
        assertEquals(EmergencyStopStatus.LOCKED, controller.snapshot().status)
        assertTrue(controller.isBlocked())
        assertTrue(store.record!!.engaged)
    }

    @Test
    fun atomicResumeReleaseRejectsInvalidSequenceWithoutChangingStop() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 990L }
        controller.engage("Persisted STOP")

        assertEquals(null, controller.releaseIfSequence(ownerConfirmed = true, expectedSequence = 0L))
        assertEquals(null, controller.releaseIfSequence(ownerConfirmed = true, expectedSequence = Long.MAX_VALUE))
        assertEquals(EmergencyStopStatus.STOPPED, controller.snapshot().status)
        assertTrue(store.record!!.engaged)
    }

    @Test
    fun ownerReleaseCannotReleaseAnExhaustedStopGeneration() {
        val store = MemoryStore(
            EmergencyStopRecord(true, Long.MAX_VALUE, 1_000L, "Exhausted STOP generation")
        )
        val controller = EmergencyStopController(store) { 1_100L }

        assertThrows(IllegalStateException::class.java) {
            controller.release(ownerConfirmed = true)
        }
        assertEquals(EmergencyStopStatus.STOPPED, controller.snapshot().status)
        assertEquals(Long.MAX_VALUE, controller.snapshot().sequence)
        assertTrue(store.record!!.engaged)
    }

    @Test
    fun unreadablePersistedStateLocksExecution() {
        val store = MemoryStore().apply { failReads = true }
        val controller = EmergencyStopController(store)
        assertEquals(EmergencyStopStatus.LOCKED, controller.snapshot().status)
        assertTrue(controller.isBlocked())
        assertThrows(IllegalStateException::class.java) { controller.requireExecutionAllowed() }
    }

    @Test
    fun failedPersistenceLocksCurrentProcess() {
        val store = MemoryStore().apply { failWrites = true }
        val controller = EmergencyStopController(store) { 700L }
        assertThrows(IllegalStateException::class.java) { controller.engage() }
        assertEquals(EmergencyStopStatus.LOCKED, controller.snapshot().status)
        assertTrue(controller.isBlocked())
    }

    @Test
    fun invalidClockCannotCreateStopRecord() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { -1L }
        assertThrows(IllegalArgumentException::class.java) { controller.engage() }
        assertEquals(EmergencyStopStatus.RUNNING, controller.snapshot().status)
        assertEquals(null, store.record)
    }

    @Test
    fun repeatedEngagementIsIdempotentWhileStopped() {
        val store = MemoryStore()
        val controller = EmergencyStopController(store) { 800L }
        val first = controller.engage("First stop")
        val second = controller.engage("Second stop")
        assertEquals(first, second)
        assertEquals(1, store.record!!.sequence)
        assertEquals("First stop", store.record!!.reason)
    }
}
