package com.projectjerry.android.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopSyncUrlPolicyTest {
    private val backend = "https://jerry.example"

    @Test fun allowsOnlyPostToConfiguredEmergencyStopEndpoint() {
        assertTrue(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop", backend))
        assertTrue(isAllowedEmergencyStopSyncRequest("GET", "https://jerry.example/api/security/emergency-stop", backend))
    }

    @Test fun rejectsOtherHostsAndLookalikeHosts() {
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://evil.example/api/security/emergency-stop", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example.evil.test/api/security/emergency-stop", backend))
    }

    @Test fun rejectsOtherMethodsAndPaths() {
        assertFalse(isAllowedEmergencyStopSyncRequest("DELETE", "https://jerry.example/api/security/emergency-stop", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/brain/generate", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop/extra", backend))
    }

    @Test fun rejectsHttpQueryFragmentAndUserInfo() {
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "http://jerry.example/api/security/emergency-stop", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop?next=https://evil.test", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://user@jerry.example/api/security/emergency-stop", backend))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop#fragment", backend))
    }

    @Test fun requiresExactConfiguredPort() {
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example:8443/api/security/emergency-stop", backend))
        assertTrue(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example:443/api/security/emergency-stop", backend))
    }

    @Test fun rejectsMissingOrInvalidBackendOrigin() {
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop", ""))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop", "http://jerry.example"))
        assertFalse(isAllowedEmergencyStopSyncRequest("POST", "https://jerry.example/api/security/emergency-stop", "https://user@jerry.example"))
    }
}
