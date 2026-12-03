package com.projectjerry.android.security

import org.junit.Assert.assertNull
import org.junit.Test

class EmergencyStopRecoveryKeyPinTest {
    @Test fun missingBuildTimePinFailsClosed() {
        assertNull(EmergencyStopRecoveryKeyPin.loadOrNull())
    }
}
