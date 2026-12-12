package com.projectjerry.android.policy

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopNetworkPolicyTest {
    private val origin = "https://jerry-api-e5i4.onrender.com"

    @Test fun allowsOnlyExactHttpsReadinessGet() {
        assertTrue(isAllowedPublicReadinessProbe("GET", "$origin/readyz", origin))
        assertTrue(isAllowedPublicReadinessProbe("get", "$origin/readyz", origin))
    }

    @Test fun rejectsOtherMethodsAndPaths() {
        assertFalse(isAllowedPublicReadinessProbe("HEAD", "$origin/readyz", origin))
        assertFalse(isAllowedPublicReadinessProbe("POST", "$origin/readyz", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/api/state", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/readyz/", origin))
    }

    @Test fun rejectsOtherOriginsAndUrlModifiers() {
        assertFalse(isAllowedPublicReadinessProbe("GET", "https://evil.example/readyz", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "http://jerry-api-e5i4.onrender.com/readyz", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/readyz?debug=1", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/readyz#fragment", origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", "https://user@jerry-api-e5i4.onrender.com/readyz", origin))
    }

    @Test fun rejectsInvalidConfiguredOrigins() {
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/readyz", "http://jerry-api-e5i4.onrender.com"))
        assertFalse(isAllowedPublicReadinessProbe("GET", "$origin/readyz", "$origin/base"))
    }
}
