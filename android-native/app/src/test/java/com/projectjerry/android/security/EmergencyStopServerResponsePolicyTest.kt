package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopServerResponsePolicyTest {
    @Test fun acceptsOnlyConfirmedStopState() {
        assertTrue(confirmsEmergencyStopServerState("stop", 200, true, true))
        assertFalse(confirmsEmergencyStopServerState("stop", 200, false, false))
        assertFalse(confirmsEmergencyStopServerState("stop", 200, true, false))
    }

    @Test fun acceptsOnlyConfirmedResumeState() {
        assertTrue(confirmsEmergencyStopServerState("resume", 200, false, false))
        assertFalse(confirmsEmergencyStopServerState("resume", 200, true, true))
        assertFalse(confirmsEmergencyStopServerState("resume", 200, false, true))
    }


    @Test fun requiresExactResultingEpochForResume() {
        assertTrue(confirmsEmergencyStopServerEpoch("resume", 8L, 7L))
        assertFalse(confirmsEmergencyStopServerEpoch("resume", 9L, 7L))
        assertFalse(confirmsEmergencyStopServerEpoch("resume", 7L, 7L))
        assertFalse(confirmsEmergencyStopServerEpoch("resume", null, 7L))
        assertFalse(confirmsEmergencyStopServerEpoch("resume", Long.MAX_VALUE, Long.MAX_VALUE - 1L))
        assertFalse(confirmsEmergencyStopServerEpoch("stop", null))
        assertTrue(confirmsEmergencyStopServerEpoch("stop", 1L))
        assertFalse(confirmsEmergencyStopServerEpoch("unknown", 1L))
    }

    @Test fun rejectsMissingMalformedOrNonSuccessResponses() {
        assertFalse(confirmsEmergencyStopServerState("stop", 200, null, true))
        assertFalse(confirmsEmergencyStopServerState("stop", 200, true, null))
        assertFalse(confirmsEmergencyStopServerState("stop", 503, true, true))
        assertFalse(confirmsEmergencyStopServerState("resume", 302, false, false))
        assertFalse(confirmsEmergencyStopServerState("unknown", 200, true, true))
    }
    @Test fun acceptsOnlyTheMatchingNativeRequestId() {
        assertTrue(matchesEmergencyStopRequestId("native-stop-0001", "native-stop-0001"))
        assertFalse(matchesEmergencyStopRequestId("native-stop-0001", null))
        assertFalse(matchesEmergencyStopRequestId("native-stop-0001", "native-stop-0002"))
        assertFalse(matchesEmergencyStopRequestId("bad id", "bad id"))
    }

    @Test fun resumeRequiresFreshReadbackOfTheExactRunningEpoch() {
        assertTrue(confirmsEmergencyStopResumeReadback(200, false, false, 8L, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, true, true, 8L, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, false, false, 9L, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, false, false, 8L, 8L))
        assertFalse(confirmsEmergencyStopResumeReadback(503, false, false, 8L, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, false, null, 8L, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, false, false, null, 7L))
        assertFalse(confirmsEmergencyStopResumeReadback(200, false, false, 8L, Long.MAX_VALUE - 1L))
    }
}
