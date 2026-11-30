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
    @Test(timeout = 120_000)
    fun bundledJerryUiRendersOnAndroidApi29() {
        android.util.Log.i("JerrySmokeTest", "Launching Jerry MainActivity")
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        android.util.Log.i("JerrySmokeTest", "ActivityScenario launch returned")
        val rendered = StringBuilder()
        val diagnostics = StringBuilder()
        val completed = CountDownLatch(1)
        val handler = Handler(Looper.getMainLooper())
        var probe: Runnable? = null

        try {
            android.util.Log.i("JerrySmokeTest", "Inspecting Jerry WebView")
            scenario.onActivity { activity ->
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                val webView = content.getChildAt(0) as? WebView
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)

                android.util.Log.i("JerrySmokeTest", "WebView located; waiting for bundled UI")
                val deadline = SystemClock.uptimeMillis() + 45_000
                probe = object : Runnable {
                    override fun run() {
                        webView?.evaluateJavascript(
                            "JSON.stringify({href:location.href,title:document.title,ready:document.readyState,body:(document.body && document.body.innerText) || '',html:(document.documentElement && document.documentElement.outerHTML ? document.documentElement.outerHTML.substring(0,1600) : '')})"
                        ) { value ->
                            if (value != null) {
                                diagnostics.setLength(0)
                                diagnostics.append(value)
                                if (value.contains("JERRY")) {
                                    rendered.append(value)
                                    completed.countDown()
                                    return@evaluateJavascript
                                }
                            }
                            if (SystemClock.uptimeMillis() < deadline) {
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
                "Jerry's bundled React UI did not render within 45 seconds. WebView state: $diagnostics",
                completed.await(50, TimeUnit.SECONDS),
            )
            assertTrue(
                "The owner sign-in shell was not rendered: $rendered; WebView state: $diagnostics",
                rendered.contains("JERRY"),
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
            scenario.close()
        }
    }
}
