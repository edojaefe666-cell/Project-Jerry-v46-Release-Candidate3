package com.projectjerry.android.ui

import android.util.Log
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
        val diagnostics = StringBuilder()
        val completed = CountDownLatch(1)
        val handler = Handler(Looper.getMainLooper())
        var probe: Runnable? = null
        var nativeWebViewUrl: String? = null
        var nativeWebViewProgress: Int? = null
        var nativeWebViewAttached: Boolean? = null

        try {
            scenario.onActivity { activity ->
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                val webView = content.findViewWithTag<WebView>("jerry_web_view")
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)
                nativeWebViewUrl = webView?.url
                nativeWebViewProgress = webView?.progress
                nativeWebViewAttached = webView?.isAttachedToWindow

                val deadline = SystemClock.uptimeMillis() + 180_000
                probe = object : Runnable {
                    override fun run() {
                        Log.i("JerryWebViewTest", "probe-dispatch url=${webView?.url} progress=${webView?.progress}")
                        webView?.evaluateJavascript(
                            "JSON.stringify({href:location.href,readyState:document.readyState,title:document.title||'',text:(document.body&&document.body.innerText)||'',html:(document.documentElement&&document.documentElement.outerHTML?document.documentElement.outerHTML.slice(0,1200):'')})"
                        ) { value ->
                            Log.i("JerryWebViewTest", "probe-callback value=${value?.take(1600) ?: "<null>"}")
                            if (value != null) {
                                diagnostics.setLength(0)
                                diagnostics.append(value)
                                if (value.contains("JERRY")) {
                                    rendered.append(value)
                                    completed.countDown()
                                } else if (SystemClock.uptimeMillis() < deadline) {
                                    handler.postDelayed(this, 250)
                                } else {
                                    completed.countDown()
                                }
                            } else if (SystemClock.uptimeMillis() < deadline) {
                                handler.postDelayed(this, 250)
                            } else {
                                completed.countDown()
                            }
                        }
                    }
                }
                handler.post(probe!!)
            }

            assertTrue(
                "Jerry's bundled React UI probe did not complete. WebView: $diagnostics",
                completed.await(185, TimeUnit.SECONDS),
            )
            assertTrue(
                "The owner sign-in shell was not rendered. Native URL=$nativeWebViewUrl, progress=$nativeWebViewProgress, attached=$nativeWebViewAttached. WebView diagnostic: $diagnostics",
                rendered.contains("JERRY"),
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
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
                val engaged = com.projectjerry.android.security.EmergencyStopController(
                    com.projectjerry.android.security.EncryptedEmergencyStopStore(context)
                )
                assertEquals(
                    "Native emergency stop must engage immediately",
                    com.projectjerry.android.security.EmergencyStopStatus.STOPPED,
                    engaged.snapshot().status
                )
                assertTrue("Engaged emergency stop must block execution", engaged.isBlocked())
                assertTrue(
                    "Emergency stop remains visible while server synchronization is pending",
                    stopButton.text.toString().contains("STOPPED")
                )
            }
            first!!.close()
            first = null

            restarted = ActivityScenario.launch(MainActivity::class.java)
            restarted!!.onActivity { activity ->
                val root = activity.findViewById<ViewGroup>(android.R.id.content)
                val stopButton = root.findViewWithTag<Button>("jerry_emergency_stop_control")
                assertNotNull(stopButton)
                val restored = com.projectjerry.android.security.EmergencyStopController(
                    com.projectjerry.android.security.EncryptedEmergencyStopStore(context)
                )
                assertEquals(
                    "Encrypted emergency stop must survive activity recreation",
                    com.projectjerry.android.security.EmergencyStopStatus.STOPPED,
                    restored.snapshot().status
                )
                assertTrue("Restored emergency stop must continue blocking execution", restored.isBlocked())
                assertTrue(
                    "Restored STOP state remains visible regardless of server-sync label",
                    stopButton.text.toString().contains("STOPPED")
                )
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
