package com.projectjerry.android.policy

import android.net.Uri
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyStopNetworkPolicyTest {
    private val origin = "https://jerry-api-e5i4.onrender.com"

    @Test fun allowsOnlyExactHttpsReadinessGet() {
        assertTrue(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz"), origin))
        assertTrue(isAllowedPublicReadinessProbe("get", Uri.parse("$origin/readyz"), origin))
    }

    @Test fun rejectsOtherMethodsAndPaths() {
        assertFalse(isAllowedPublicReadinessProbe("HEAD", Uri.parse("$origin/readyz"), origin))
        assertFalse(isAllowedPublicReadinessProbe("POST", Uri.parse("$origin/readyz"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/api/state"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz/"), origin))
    }

    @Test fun rejectsOtherOriginsAndUrlModifiers() {
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("https://evil.example/readyz"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("http://jerry-api-e5i4.onrender.com/readyz"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz?debug=1"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz#fragment"), origin))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("https://user@jerry-api-e5i4.onrender.com/readyz"), origin))
    }

    @Test fun rejectsInvalidConfiguredOrigins() {
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz"), "http://jerry-api-e5i4.onrender.com"))
        assertFalse(isAllowedPublicReadinessProbe("GET", Uri.parse("$origin/readyz"), "$origin/base"))
    }
}
