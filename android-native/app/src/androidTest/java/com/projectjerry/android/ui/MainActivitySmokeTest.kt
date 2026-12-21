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
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import androidx.webkit.WebViewFeature
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import com.projectjerry.android.security.DeviceMemoryExchangeKeyStore
import org.json.JSONObject
import org.junit.Assert.assertEquals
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


    @Test
    fun nativeBridgeAvailabilityMatchesWebViewFeatureSupport() {
        val supported = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
        val targetContext = InstrumentationRegistry.getInstrumentation().targetContext
        val launchIntent = Intent(targetContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val scenario = ActivityScenario.launch<MainActivity>(launchIntent)
        try {
            val deadline = SystemClock.uptimeMillis() + 120_000L
            var uiReady = false
            while (SystemClock.uptimeMillis() < deadline && !uiReady) {
                uiReady = evaluateJavascript(
                    scenario,
                    "Boolean(document.readyState === 'complete' && document.getElementById('root') && document.getElementById('root').children.length > 0)"
                ) == "true"
                if (!uiReady) SystemClock.sleep(250L)
            }
            assertTrue("Jerry UI must render before bridge capability is checked", uiReady)
            val exposed = evaluateJavascript(
                scenario,
                "Boolean(window.JerryNativeAuth && typeof window.JerryNativeAuth.postMessage === 'function')"
            ) == "true"
            assertEquals(
                "Native bridge exposure must match WEB_MESSAGE_LISTENER support; unsupported providers must fail closed",
                supported,
                exposed
            )
        } finally {
            scenario.close()
        }
    }

    private fun evaluateJavascript(scenario: ActivityScenario<MainActivity>, script: String): String? {
        val completed = CountDownLatch(1)
        val result = AtomicReference<String?>(null)
        scenario.onActivity { activity ->
            val content = activity.findViewById<ViewGroup>(android.R.id.content)
            findWebView(content)?.evaluateJavascript(script) { value ->
                result.set(value)
                completed.countDown()
            }
        }
        return if (completed.await(5, TimeUnit.SECONDS)) result.get() else null
    }

    private fun awaitBridge(scenario: ActivityScenario<MainActivity>, timeoutMs: Long = 60_000L): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (evaluateJavascript(
                    scenario,
                    "Boolean(document.readyState === 'complete' && window.JerryNativeAuth && typeof window.JerryNativeAuth.postMessage === 'function')"
                ) == "true"
            ) return true
            SystemClock.sleep(250L)
        }
        return false
    }

    private fun postDuplicateRecoveryRequests(
        scenario: ActivityScenario<MainActivity>,
        requestId: String,
        ownerUid: String,
        deviceId: String,
    ) {
        val message = JSONObject()
            .put("type", "createOwnerMemoryRecoveryEnvelope")
            .put("requestId", requestId)
            .put("ownerUid", ownerUid)
            .put("deviceId", deviceId)
            .put("keyVersion", 1)
        val encoded = JSONObject.quote(message.toString())
        val script = """
            window.__jerryRecoveryReplies = [];
            window.JerryNativeAuth.onmessage = function(event) {
              try { window.__jerryRecoveryReplies.push(JSON.parse(event.data)); } catch (_) {}
            };
            window.JerryNativeAuth.postMessage($encoded);
            window.JerryNativeAuth.postMessage($encoded);
        """.trimIndent()
        assertNotNull("Jerry native bridge must accept the recovery request", evaluateJavascript(scenario, script))
    }

    private fun awaitDuplicateReplyCount(
        scenario: ActivityScenario<MainActivity>,
        expected: Int,
        timeoutMs: Long = 10_000L,
    ): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            val count = evaluateJavascript(
                scenario,
                "(window.__jerryRecoveryReplies || []).filter(function(reply) { return String(reply.error || '').indexOf('already pending') >= 0; }).length"
            )?.trim('"')?.toIntOrNull()
            if (count == expected) return true
            SystemClock.sleep(100L)
        }
        return false
    }

    private fun awaitRecoveryCancellationReply(
        scenario: ActivityScenario<MainActivity>,
        timeoutMs: Long = 10_000L,
    ): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            val cancelled = evaluateJavascript(
                scenario,
                "(window.__jerryRecoveryReplies || []).some(function(reply) { return String(reply.error || '').toLowerCase().indexOf('cancelled') >= 0; })"
            )
            if (cancelled == "true") return true
            SystemClock.sleep(100L)
        }
        return false
    }

    @Test
    fun ownerRecoveryDialogIsCancelledOnActivityRecreationAndCanBeReissuedOnce() {
        val targetContext = InstrumentationRegistry.getInstrumentation().targetContext
        val ownerUid = "activity-recovery-${UUID.randomUUID()}"
        val deviceId = "device_${UUID.randomUUID().toString().replace("-", "")}"
        val requestId = "recovery-lifecycle-request-123456"

        // Seed only a disposable local test key. The production bridge still
        // requires an installed owner/device/version key before showing recovery.
        assertTrue(
            DeviceMemoryExchangeKeyStore(targetContext)
                .createInitialMemoryDataKey(ownerUid, deviceId, 1)
        )

        val launchIntent = Intent(targetContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val scenario = ActivityScenario.launch<MainActivity>(launchIntent)
        try {
            assertTrue("Jerry's first WebView must expose the trusted native bridge", awaitBridge(scenario))
            postDuplicateRecoveryRequests(scenario, requestId, ownerUid, deviceId)
            assertTrue(
                "A second matching request must be rejected while the owner confirmation is pending",
                awaitDuplicateReplyCount(scenario, 1)
            )

            // Recreate while the first confirmation dialog is still pending.
            // MainActivity.onDestroy must drain its cancellation registry safely.
            scenario.recreate()
            assertTrue("Jerry's recreated WebView must expose the trusted native bridge", awaitBridge(scenario))
            // API 35's ActivityScenario recreation helper can temporarily leave its
            // EmptyActivity in front of the target. Reassert RESUMED before sending
            // the second request so the owner confirmation is shown by a foreground
            // Activity rather than being silently queued behind the test host.
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)

            // ActivityScenario can report RESUMED while its instrumentation host
            // still owns the foreground task on API 35. Bring Jerry's existing
            // singleTop Activity task back to the foreground before exercising
            // the native confirmation window.
            val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
            // Android 15 blocks this background ActivityScenario host from
            // directly starting Jerry with am start. Use a launcher-style user
            // launch so the app receives legitimate foreground ownership.
            device.pressHome()
            device.executeShellCommand("monkey -p com.projectjerry.android 1")
            assertTrue(
                "Jerry's Activity task must return to the foreground after recreation",
                device.wait(Until.hasObject(By.pkg("com.projectjerry.android")), 10_000L)
            )
            assertEquals("Jerry must own the foreground package before the request", "com.projectjerry.android", device.currentPackageName)

            postDuplicateRecoveryRequests(scenario, requestId, ownerUid, deviceId)
            assertTrue(
                "The recreated Activity must accept a fresh request ID after teardown",
                awaitDuplicateReplyCount(scenario, 1)
            )

            // Use a real UI-level tap on the visible Cancel button. Instrumentation's
            // synthetic BACK key can be consumed by ActivityScenario's host activity
            // on API 35, leaving the app dialog untouched.
            val recoveryDialogTitle = device.wait(
                Until.findObject(By.text("Create an offline Jerry recovery key?")),
                10_000L
            )
            if (recoveryDialogTitle == null) {
                val hierarchyFile = File(
                    InstrumentationRegistry.getInstrumentation().targetContext.cacheDir,
                    "recovery-dialog-window-hierarchy.xml"
                )
                device.dumpWindowHierarchy(hierarchyFile)
                val hierarchy = runCatching { hierarchyFile.readText() }.getOrDefault("window_hierarchy_unavailable")
                throw AssertionError(
                    "The recreated Activity must show the owner recovery confirmation before cancellation. " +
                        "Foreground package=${device.currentPackageName}; window hierarchy=$hierarchy"
                )
            }
            // AlertDialog's negative action is the framework button2 view. Targeting
            // its stable resource ID avoids text/accessibility matching differences
            // across Android API levels and emulator locale configurations.
            val cancelButton = device.wait(Until.findObject(By.res("android", "button2")), 5_000L)
            assertNotNull("Owner recovery confirmation must expose its negative Cancel action", cancelButton)
            cancelButton.click()
            assertTrue(
                "Cancelling the recreated recovery dialog must deliver a terminal native reply",
                awaitRecoveryCancellationReply(scenario)
            )
            val replyCount = evaluateJavascript(
                scenario,
                "(window.__jerryRecoveryReplies || []).length"
            )?.trim('"')?.toIntOrNull()
            assertTrue("One duplicate rejection and one cancellation reply are expected; actual reply count was $replyCount", replyCount == 2)
        } finally {
            scenario.close()
        }
    }

}
