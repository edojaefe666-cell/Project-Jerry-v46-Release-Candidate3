package com.projectjerry.android.ui

import android.content.Intent

import android.os.Handler
import android.util.Log
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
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
        val rendered = StringBuilder()
        val diagnostics = StringBuilder()
        val completed = CountDownLatch(1)
        val handler = Handler(Looper.getMainLooper())
        var probe: Runnable? = null

        try {
            scenario.onActivity { activity ->
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                // Find the WebView anywhere in the native view tree; the root may differ
                // between Android shell revisions and may also contain independent STOP controls.
                val webView = findWebView(content)
                assertNotNull("Jerry must host its bundled UI in a WebView", webView)

                // Preserve the production WebViewClient and asset interception while
                // recording Chromium console errors for actionable Android 10 failures.
                webView?.webChromeClient = object : WebChromeClient() {
                    override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                        Log.e(
                            "JerryWebView",
                            "console ${message.messageLevel()}: ${message.message()} at ${message.sourceId()}:${message.lineNumber()}"
                        )
                        return true
                    }
                }

                // Cold Android 10 emulators can spend over 30 seconds starting WebView and parsing the bundled React app.
                // Keep the render assertion strict, but allow a realistic cold-start window.
                val deadline = SystemClock.uptimeMillis() + 120_000
                probe = object : Runnable {
                    override fun run() {
                        webView?.evaluateJavascript(
                            """
                            (() => {
                              if (!window.__jerrySmokeProbeStarted) {
                                window.__jerrySmokeProbeStarted = true;
                                window.__jerrySmokeErrors = [];
                                window.addEventListener('error', event => window.__jerrySmokeErrors.push(String(event.message || event.error || 'resource error')));
                                window.addEventListener('unhandledrejection', event => window.__jerrySmokeErrors.push(String(event.reason || 'unhandled rejection')));
                                window.__jerrySmokeAssetChecks = Promise.all(Array.from(document.scripts).filter(script => script.src).map(async script => {
                                  try { const response = await fetch(script.src); const source = await response.text(); return {src: script.src, status: response.status, ok: response.ok, bytes: source.length, preview: source.slice(0, 180)}; }
                                  catch (error) { return {src: script.src, error: String(error)}; }
                                }));
                              }
                              const root = document.getElementById('root');
                              const hasRenderedReactTree = !!(root && root.children.length > 0);
                              return (hasRenderedReactTree ? 'JERRY_RENDERED:' : '') + JSON.stringify({
                                href: location.href, title: document.title, ready: document.readyState,
                                body: (document.body && document.body.innerText) || '',
                                root: (document.getElementById('root') && document.getElementById('root').innerHTML.slice(0, 600)) || '',
                                scripts: Array.from(document.scripts).map(script => ({src: script.src, type: script.type})),
                                resources: performance.getEntriesByType('resource').map(entry => ({name: entry.name, duration: Math.round(entry.duration), bytes: entry.transferSize || 0})),
                                assetChecks: window.__jerrySmokeAssetResults || null, errors: window.__jerrySmokeErrors || [],
                                html: (document.documentElement && document.documentElement.outerHTML ? document.documentElement.outerHTML.substring(0, 1600) : '')
                              });
                            })()
                            """.trimIndent()
                        ) { value ->
                            if (value != null) {
                                diagnostics.setLength(0)
                                diagnostics.append(value)
                                webView?.evaluateJavascript("if (window.__jerrySmokeAssetChecks) window.__jerrySmokeAssetChecks.then(result => window.__jerrySmokeAssetResults = result)", null)
                                if (value.contains("JERRY_RENDERED:")) {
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
                "Jerry's bundled React UI did not render within 120 seconds. WebView state: $diagnostics",
                completed.await(125, TimeUnit.SECONDS),
            )
            assertTrue(
                "The owner sign-in shell was not rendered: $rendered; WebView state: $diagnostics",
                rendered.contains("JERRY_RENDERED:"),
            )
        } finally {
            probe?.let { handler.removeCallbacks(it) }
            scenario.close()
        }
    }
}
