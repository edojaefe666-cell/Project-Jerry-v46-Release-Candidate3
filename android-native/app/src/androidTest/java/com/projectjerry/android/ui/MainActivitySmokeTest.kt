package com.projectjerry.android.ui

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import android.content.Context
import androidx.test.platform.app.InstrumentationRegistry
import java.security.KeyStore
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivitySmokeTest {
    @Test
    fun bundledJerryUiRendersOnAndroidApi29() {
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        val rendered = StringBuilder()
        val completed = CountDownLatch(1)
        val handler = Handler(Looper.getMainLooper())
        var probe: Runnable? = null

        try {
            scenario.onActivity { activity ->
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                val webView = content.findViewWithTag<WebView>("jerry_web_view")
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)

                val deadline = SystemClock.uptimeMillis() + 45_000
                probe = object : Runnable {
                    override fun run() {
                        webView?.evaluateJavascript(
                            "JSON.stringify({readyState:document.readyState,url:location.href,rootExists:!!document.getElementById('root'),rootChildren:document.getElementById('root')?.childElementCount??-1,rootText:(document.getElementById('root')?.innerText??'').slice(0,240),scripts:[...document.scripts].map(s=>s.src),resources:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/public/')).slice(-12)})"
                        ) { value ->
                            if (value != null) rendered.replace(0, rendered.length, value)
                            val rootRendered = webView?.evaluateJavascript(
                                "!!document.querySelector('#root > *')"
                            ) { rootValue ->
                                if (rootValue == "true") {
                                    rendered.append(" | Jerry React root rendered")
                                    completed.countDown()
                                } else if (SystemClock.uptimeMillis() < deadline) {
                                    handler.postDelayed(this, 200)
                                } else {
                                    completed.countDown()
                                }
                            }
                        }
                    }
                }
                handler.post(probe!!)
            }

            assertTrue(
                "Jerry's bundled React UI did not render within 45 seconds",
                completed.await(50, TimeUnit.SECONDS),
            )
            assertTrue(
                "The owner sign-in shell was not rendered: $rendered",
                rendered.contains("React root rendered"),
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
            scenario.close()
        }
    }
    @Test
    fun nativeEmergencyStopRemainsVisibleIndependentOfWebViewBridgeSupport() {
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        try {
            scenario.onActivity { activity ->
                val root = activity.findViewById<ViewGroup>(android.R.id.content)
                val stopButton = root.findViewWithTag<Button>("jerry_emergency_stop_control")
                assertNotNull("Native STOP must remain available regardless of secure bridge support", stopButton)
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun nativeEmergencyStopPersistsAcrossActivityRestart() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.getSharedPreferences(
            com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_PREFERENCES,
            Context.MODE_PRIVATE
        ).edit().clear().commit()
        context.getSharedPreferences(
            com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_LATCH_PREFERENCES,
            Context.MODE_PRIVATE
        ).edit().clear().commit()
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (keyStore.containsAlias(com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_KEY_ALIAS)) {
            keyStore.deleteEntry(com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_KEY_ALIAS)
        }

        var first: ActivityScenario<MainActivity>? = null
        var restarted: ActivityScenario<MainActivity>? = null
        try {
            first = ActivityScenario.launch(MainActivity::class.java)
            first!!.onActivity { activity ->
                val root = activity.findViewById<ViewGroup>(android.R.id.content)
                val stopButton = root.findViewWithTag<Button>("jerry_emergency_stop_control")
                assertNotNull("Native emergency stop control must be visible", stopButton)
                stopButton.performClick()
                assertTrue("STOP must remain visibly engaged while server sync is pending", stopButton.text.toString().startsWith("STOPPED"))
            }
            first!!.close()
            first = null

            restarted = ActivityScenario.launch(MainActivity::class.java)
            restarted!!.onActivity { activity ->
                val root = activity.findViewById<ViewGroup>(android.R.id.content)
                val stopButton = root.findViewWithTag<Button>("jerry_emergency_stop_control")
                assertNotNull(stopButton)
                assertTrue("Emergency stop must survive activity recreation", stopButton.text.toString().startsWith("STOPPED"))
            }
        } finally {
            first?.close()
            restarted?.close()
            context.getSharedPreferences(
                com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_PREFERENCES,
                Context.MODE_PRIVATE
            ).edit().clear().commit()
            context.getSharedPreferences(
                com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_LATCH_PREFERENCES,
                Context.MODE_PRIVATE
            ).edit().clear().commit()
            val cleanupKeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            if (cleanupKeyStore.containsAlias(com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_KEY_ALIAS)) {
                cleanupKeyStore.deleteEntry(com.projectjerry.android.security.EncryptedEmergencyStopStore.DEFAULT_KEY_ALIAS)
            }
        }
    }

}
