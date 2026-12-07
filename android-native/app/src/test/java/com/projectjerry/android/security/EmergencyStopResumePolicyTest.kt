package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopResumePolicyTest {
    @Test
    fun matchingConfirmedStopGenerationAllowsResume() {
        assertTrue(EmergencyStopResumePolicy.canRequestResume(7L, 7L, false))
    }

    @Test
    fun missingOrStaleServerConfirmationBlocksResume() {
        assertFalse(EmergencyStopResumePolicy.canRequestResume(7L, -1L, false))
        assertFalse(EmergencyStopResumePolicy.canRequestResume(7L, 6L, false))
    }

    @Test
    fun interruptedResumeMustBeReconciledBeforeAnotherResume() {
        assertFalse(EmergencyStopResumePolicy.canRequestResume(7L, 7L, true))
    }

    @Test
    fun uninitializedOrExhaustedStopGenerationCannotResume() {
        assertFalse(EmergencyStopResumePolicy.canRequestResume(0L, 0L, false))
        assertFalse(EmergencyStopResumePolicy.canRequestResume(Long.MAX_VALUE, Long.MAX_VALUE, false))
    }

    @Test
    fun resumeConfirmationCapturesOnlyValidServerStopEpoch() {
        assertTrue(EmergencyStopResumePolicy.captureConfirmedResumeEpoch(12L) == 12L)
        assertTrue(EmergencyStopResumePolicy.captureConfirmedResumeEpoch(-1L) == null)
        assertTrue(EmergencyStopResumePolicy.captureConfirmedResumeEpoch(0L) == null)
        assertTrue(EmergencyStopResumePolicy.captureConfirmedResumeEpoch(Long.MAX_VALUE) == null)
    }

    @Test
    fun delayedResumeCanReleaseOnlyItsCapturedLocalStopSequence() {
        assertTrue(EmergencyStopResumePolicy.matchesCapturedResumeStopSequence(7L, 7L))
        assertFalse(EmergencyStopResumePolicy.matchesCapturedResumeStopSequence(7L, 8L))
        assertFalse(EmergencyStopResumePolicy.matchesCapturedResumeStopSequence(0L, 0L))
        assertFalse(EmergencyStopResumePolicy.matchesCapturedResumeStopSequence(Long.MAX_VALUE, Long.MAX_VALUE))
    }

    @Test
    fun interruptedResumeQueuesSharedStopUnlessOneIsAlreadyPending() {
        assertTrue(EmergencyStopResumePolicy.shouldQueueServerStopAfterInterruptedResume(true, false))
        assertFalse(EmergencyStopResumePolicy.shouldQueueServerStopAfterInterruptedResume(true, true))
        assertFalse(EmergencyStopResumePolicy.shouldQueueServerStopAfterInterruptedResume(false, false))
    }

    @Test
    fun interruptedResumeMarkerReengagesLocalStopAfterCrash() {
        assertTrue(EmergencyStopResumePolicy.shouldReengageAfterInterruptedResume(true, false))
        assertFalse(EmergencyStopResumePolicy.shouldReengageAfterInterruptedResume(true, true))
        assertFalse(EmergencyStopResumePolicy.shouldReengageAfterInterruptedResume(false, false))
    }
    @Test
    fun confirmedStopCleanupRetainsServerEpochAndLocalSequence() {
        val completion = EmergencyStopResumePolicy.stopSyncCompletionState(42L, 9L)
        assertTrue(completion?.serverEpoch == 42L)
        assertTrue(completion?.confirmedStopSequence == 9L)
    }

    @Test
    fun invalidStopCompletionStateCannotClearPendingMetadata() {
        assertTrue(EmergencyStopResumePolicy.stopSyncCompletionState(-1L, 9L) == null)
        assertTrue(EmergencyStopResumePolicy.stopSyncCompletionState(42L, 0L) == null)
        assertTrue(EmergencyStopResumePolicy.stopSyncCompletionState(Long.MAX_VALUE, 9L) == null)
    }

    @Test
    fun delayedOlderStopResponseCannotRollBackNewerServerEpoch() {
        assertTrue(EmergencyStopResumePolicy.newestConfirmedServerEpoch(12L, 10L) == 12L)
        assertTrue(EmergencyStopResumePolicy.newestConfirmedServerEpoch(10L, 12L) == 12L)
    }

    @Test
    fun invalidServerEpochResponseCannotBePersisted() {
        assertTrue(EmergencyStopResumePolicy.newestConfirmedServerEpoch(-1L, 0L) == null)
        assertTrue(EmergencyStopResumePolicy.newestConfirmedServerEpoch(5L, Long.MAX_VALUE) == null)
    }

    @Test
    fun serverEpochParserAcceptsOnlyPositiveIntegralNumbers() {
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(7L) == 7L)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(8) == 8L)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(9.0) == 9L)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch("10") == null)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(10.5) == null)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(0) == null)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(-1L) == null)
        assertTrue(EmergencyStopResumePolicy.parsePositiveServerEpoch(Long.MAX_VALUE) == null)
    }

}
