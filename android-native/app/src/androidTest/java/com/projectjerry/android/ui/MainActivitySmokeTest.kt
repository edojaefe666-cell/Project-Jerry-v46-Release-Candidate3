package com.projectjerry.android.ui

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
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
                val webView = content.getChildAt(0) as? WebView
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)

                // API 29 cold-start WebView/Chromium can take substantially longer than a modern emulator.\n                // Keep a bounded two-minute render window and report the final DOM if it still fails.\n                val deadline = SystemClock.uptimeMillis() + 120_000
                probe = object : Runnable {
                    override fun run() {
                        webView?.evaluateJavascript(
                            "JSON.stringify({url:location.href,title:document.title,readyState:document.readyState,bodyText:(document.body ? document.body.innerText : ''),rootHtml:(document.getElementById('root') ? document.getElementById('root').innerHTML : null),scriptSources:Array.from(document.scripts).map(s=>s.src)})"
                        ) { value ->
                            rendered.setLength(0)
                            rendered.append(value ?: "<no JavaScript evaluation result>")
                            if (value != null && value.contains("JERRY")) {
                                completed.countDown()
                            } else if (SystemClock.uptimeMillis() < deadline) {
                                handler.postDelayed(this, 200)
                            } else {
                                completed.countDown()
                            }
                        }
                    }
                }
                handler.post(probe!!)
            }

            assertTrue(
                "Jerry's bundled React UI did not render within 120 seconds",
                completed.await(130, TimeUnit.SECONDS),
            )
            assertTrue(
                "The owner sign-in shell was not rendered. WebView diagnostics: $rendered",
                rendered.contains("JERRY"),
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
            scenario.close()
        }
    }
}