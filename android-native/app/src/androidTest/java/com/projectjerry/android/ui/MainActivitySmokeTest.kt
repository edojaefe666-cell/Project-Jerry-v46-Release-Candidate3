package com.projectjerry.android.ui

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivitySmokeTest {
    private fun findWebView(root: ViewGroup): WebView? {
        for (index in 0 until root.childCount) {
            val child = root.getChildAt(index)
            if (child is WebView) return child
            if (child is ViewGroup) findWebView(child)?.let { return it }
        }
        return null
    }

    @Test
    fun bundledJerryUiRendersOnAndroidApi29() {
        val targetContext = InstrumentationRegistry.getInstrumentation().targetContext
        val launchIntent = Intent(targetContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val scenario = ActivityScenario.launch<MainActivity>(launchIntent)
        val completed = CountDownLatch(1)
        val handler = Handler(Looper.getMainLooper())
        val success = AtomicBoolean(false)
        val summary = AtomicReference("probe_not_completed")
        val deadline = SystemClock.uptimeMillis() + 120_000L
        var probe: Runnable? = null

        try {
            scenario.onActivity { activity ->
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                val webView = findWebView(content)
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)

                probe = object : Runnable {
                    override fun run() {
                        webView?.evaluateJavascript(
                            """(function () {
                                var root = document.getElementById('root');
                                return {
                                    readyState: document.readyState,
                                    bodyPresent: !!document.body,
                                    rootPresent: !!root,
                                    rootHasChildren: !!root && root.children.length > 0,
                                    scriptCount: document.scripts.length
                                };
                            })()""".trimIndent()
                        ) { raw ->
                            try {
                                val result = JSONObject(raw)
                                val readyState = result.optString("readyState", "unknown")
                                val bodyPresent = result.optBoolean("bodyPresent", false)
                                val rootPresent = result.optBoolean("rootPresent", false)
                                val rootHasChildren = result.optBoolean("rootHasChildren", false)
                                val scriptCount = result.optInt("scriptCount", -1)
                                summary.set(
                                    "readyState=$readyState, bodyPresent=$bodyPresent, " +
                                        "rootPresent=$rootPresent, rootHasChildren=$rootHasChildren, " +
                                        "scriptCount=$scriptCount"
                                )
                                if (readyState == "complete" && bodyPresent && rootPresent && rootHasChildren) {
                                    success.set(true)
                                }
                            } catch (_: Exception) {
                                summary.set("structural_probe_parse_failed")
                            }

                            if (success.get() || SystemClock.uptimeMillis() >= deadline) {
                                completed.countDown()
                            } else {
                                handler.postDelayed(this, 250L)
                            }
                        }
                    }
                }
                handler.post(probe!!)
            }

            assertTrue(
                "Jerry UI did not render on Android API 29 (structural probe: ${summary.get()})",
                completed.await(125, TimeUnit.SECONDS) && success.get()
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
            scenario.close()
        }
    }
}
