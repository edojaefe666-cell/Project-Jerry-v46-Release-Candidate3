package com.projectjerry.android.security

import org.junit.Assert.assertNull
import org.junit.Test

class EmergencyStopRecoveryKeyPinTest {
    @Test fun missingBuildTimePinFailsClosed() {
        // CI and developer builds intentionally have no production pin by default.
        assertNull(EmergencyStopRecoveryKeyPin.loadOrNull())
    }
}
