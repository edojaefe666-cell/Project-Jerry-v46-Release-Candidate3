package com.projectjerry.android.ui

import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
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

    private fun evaluateJavascriptOnActivity(
        activityRef: AtomicReference<MainActivity?>,
        script: String,
    ): String? {
        val activity = activityRef.get() ?: return null
        val completed = CountDownLatch(1)
        val result = AtomicReference<String?>(null)
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            if (!activity.isFinishing && !activity.isDestroyed) {
                val content = activity.findViewById<ViewGroup>(android.R.id.content)
                findWebView(content)?.evaluateJavascript(script) { value ->
                    result.set(value)
                    completed.countDown()
                } ?: completed.countDown()
            } else {
                completed.countDown()
            }
        }
        return if (completed.await(5, TimeUnit.SECONDS)) result.get() else null
    }

    private fun awaitBridgeOnActivity(
        activityRef: AtomicReference<MainActivity?>,
        timeoutMs: Long = 60_000L,
    ): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (evaluateJavascriptOnActivity(
                    activityRef,
                    "Boolean(document.readyState === 'complete' && window.JerryNativeAuth && typeof window.JerryNativeAuth.postMessage === 'function')"
                ) == "true"
            ) return true
            SystemClock.sleep(250L)
        }
        return false
    }

    private fun postDuplicateRecoveryRequestsOnActivity(
        activityRef: AtomicReference<MainActivity?>,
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
        assertNotNull(
            "Jerry native bridge must accept the recovery request",
            evaluateJavascriptOnActivity(activityRef, script)
        )
    }

    private fun awaitDuplicateReplyCountOnActivity(
        activityRef: AtomicReference<MainActivity?>,
        expected: Int,
        timeoutMs: Long = 10_000L,
    ): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            val count = evaluateJavascriptOnActivity(
                activityRef,
                "(window.__jerryRecoveryReplies || []).filter(function(reply) { return String(reply.error || '').indexOf('already pending') >= 0; }).length"
            )?.trim('"')?.toIntOrNull()
            if (count == expected) return true
            SystemClock.sleep(100L)
        }
        return false
    }

    private fun awaitRecoveryCancellationReplyOnActivity(
        activityRef: AtomicReference<MainActivity?>,
        timeoutMs: Long = 10_000L,
    ): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            val cancelled = evaluateJavascriptOnActivity(
                activityRef,
                "(window.__jerryRecoveryReplies || []).some(function(reply) { return String(reply.error || '').toLowerCase().indexOf('cancelled') >= 0; })"
            )
            if (cancelled == "true") return true
            SystemClock.sleep(100L)
        }
        return false
    }

    private fun awaitForegroundActivity(
        activityRef: AtomicReference<MainActivity?>,
        resumedActivityRef: AtomicReference<MainActivity?>,
        device: UiDevice,
        expectedPackage: String,
        timeoutMs: Long = 15_000L,
    ): Boolean {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            val activity = activityRef.get()
            if (activity != null && resumedActivityRef.get() === activity &&
                !activity.isFinishing && !activity.isDestroyed &&
                device.currentPackageName == expectedPackage
            ) {
                val hasWindowFocus = AtomicBoolean(false)
                instrumentation.runOnMainSync {
                    if (!activity.isFinishing && !activity.isDestroyed) {
                        hasWindowFocus.set(activity.hasWindowFocus())
                    }
                }
                if (hasWindowFocus.get() && resumedActivityRef.get() === activity &&
                    activityRef.get() === activity
                ) return true
            }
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

        val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        val activityRef = AtomicReference<MainActivity?>()
        val resumedActivityRef = AtomicReference<MainActivity?>()
        val lifecycleEvents = java.util.Collections.synchronizedList(mutableListOf<String>())
        fun recordLifecycleEvent(event: String, activity: android.app.Activity) {
            if (activity is MainActivity) {
                val entry = "t=${SystemClock.uptimeMillis()} event=$event " +
                    "instance=${System.identityHashCode(activity)} task=${activity.taskId} " +
                    "finishing=${activity.isFinishing} destroyed=${activity.isDestroyed} " +
                    "windowFocus=${activity.hasWindowFocus()}"
                lifecycleEvents.add(entry)
                android.util.Log.i("JerryApi35Lifecycle", entry)
            }
        }
        val application = targetContext.applicationContext as Application
        val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: android.app.Activity, savedInstanceState: Bundle?) {
                if (activity is MainActivity) activityRef.set(activity)
                recordLifecycleEvent("created", activity)
            }
            override fun onActivityStarted(activity: android.app.Activity) {
                recordLifecycleEvent("started", activity)
            }
            override fun onActivityResumed(activity: android.app.Activity) {
                if (activity is MainActivity) {
                    activityRef.set(activity)
                    resumedActivityRef.set(activity)
                }
                recordLifecycleEvent("resumed", activity)
            }
            override fun onActivityPaused(activity: android.app.Activity) {
                if (activity is MainActivity) resumedActivityRef.compareAndSet(activity, null)
                recordLifecycleEvent("paused", activity)
            }
            override fun onActivityStopped(activity: android.app.Activity) {
                recordLifecycleEvent("stopped", activity)
            }
            override fun onActivitySaveInstanceState(activity: android.app.Activity, outState: Bundle) {
                recordLifecycleEvent("saveInstanceState", activity)
            }
            override fun onActivityDestroyed(activity: android.app.Activity) {
                recordLifecycleEvent("destroyed", activity)
            }
        }
        application.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        try {
            // Launch through ActivityManager's shell entry point so the app task,
            // rather than the instrumentation runner's task, owns foreground focus.
            device.pressHome()
            // Do not use am start -W here: API 35 can time out its synchronous
            // wait even after ActivityManager has accepted the launch. Lifecycle
            // observation and the strict window-focus gate below are authoritative.
            device.executeShellCommand(
                "am start -n ${targetContext.packageName}/.ui.MainActivity"
            )
            val launchDeadline = SystemClock.uptimeMillis() + 15_000L
            while (SystemClock.uptimeMillis() < launchDeadline &&
                (activityRef.get() == null || resumedActivityRef.get() !== activityRef.get())
            ) {
                SystemClock.sleep(50L)
            }
            val firstActivity = checkNotNull(activityRef.get()) {
                "ActivityManager must launch Jerry's MainActivity"
            }
            val initiallyForeground = awaitForegroundActivity(
                activityRef,
                resumedActivityRef,
                device,
                targetContext.packageName,
                timeoutMs = 15_000L
            )
            val foregroundReady = initiallyForeground || run {
                // API 35 can report the shell-launched task as resumed before its
                // window has focus. Reassert the app task from Home once, then
                // wait for real focus; keep the focus assertion strict.
                device.pressHome()
                // Keep the retry non-blocking for the same API 35 ActivityManager
                // wait-timeout behavior; awaitForegroundActivity still requires
                // actual resumed state, package ownership and window focus.
                device.executeShellCommand(
                    "am start -n ${targetContext.packageName}/.ui.MainActivity"
                )
                awaitForegroundActivity(
                    activityRef,
                    resumedActivityRef,
                    device,
                    targetContext.packageName,
                    timeoutMs = 30_000L
                )
            }
            assertTrue(
                "Jerry's initial MainActivity must own foreground window focus after launch/retry; " +
                    "package=${device.currentPackageName}, lifecycleEvents=${lifecycleEvents.joinToString(" || ")}",
                foregroundReady
            )
            assertTrue("Jerry's first WebView must expose the trusted native bridge", awaitBridgeOnActivity(activityRef))
            postDuplicateRecoveryRequestsOnActivity(activityRef, requestId, ownerUid, deviceId)
            assertTrue(
                "A second matching request must be rejected while the owner confirmation is pending",
                awaitDuplicateReplyCountOnActivity(activityRef, 1)
            )

            // Recreate the target Activity directly. Avoid ActivityScenario's
            // EmptyActivity host handoff, which can background and finish the
            // target task on API 35.
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                firstActivity.recreate()
            }
            val recreationDeadline = SystemClock.uptimeMillis() + 15_000L
            while (SystemClock.uptimeMillis() < recreationDeadline && activityRef.get() === firstActivity) {
                SystemClock.sleep(50L)
            }
            assertTrue(
                "Instrumentation must observe a new MainActivity instance after recreation",
                activityRef.get() != null && activityRef.get() !== firstActivity
            )
            assertTrue(
                "Jerry's recreated WebView must expose the trusted native bridge",
                awaitBridgeOnActivity(activityRef)
            )

            val foregroundRestored = awaitForegroundActivity(
                activityRef,
                resumedActivityRef,
                device,
                targetContext.packageName
            ) || run {
                // API 35 instrumentation may reclaim focus after recreate() while
                // Jerry remains resumed in its original task. Bring that task forward
                // without launching another MainActivity or resetting bridge state.
                val recreatedActivity = checkNotNull(activityRef.get()) {
                    "Recreated Jerry MainActivity must remain available for task restoration"
                }
                val moveTaskResult = device.executeShellCommand(
                    "am task move-to-front ${recreatedActivity.taskId}"
                )
                android.util.Log.i(
                    "JerryApi35Lifecycle",
                    "move-to-front task=${recreatedActivity.taskId} result=$moveTaskResult"
                )
                val taskMoveRestored = awaitForegroundActivity(
                    activityRef,
                    resumedActivityRef,
                    device,
                    targetContext.packageName,
                    timeoutMs = 20_000L
                )
                taskMoveRestored || run {
                    // The instrumentation runner can retain the focused window on
                    // API 35 even after ActivityManager accepts move-to-front. Send
                    // Home, then reorder the existing MainActivity instance to the
                    // front (FLAG_ACTIVITY_REORDER_TO_FRONT) without creating a new
                    // Activity or discarding the recreated WebView/bridge state.
                    device.pressHome()
                    val reorderResult = device.executeShellCommand(
                        "am start -n ${targetContext.packageName}/.ui.MainActivity -f 0x00020000"
                    )
                    android.util.Log.i(
                        "JerryApi35Lifecycle",
                        "reorder-existing-task task=${recreatedActivity.taskId} result=$reorderResult"
                    )
                    awaitForegroundActivity(
                        activityRef,
                        resumedActivityRef,
                        device,
                        targetContext.packageName,
                        timeoutMs = 30_000L
                    )
                }
            }
            if (!foregroundRestored) {
                val current = activityRef.get()
                val resumed = resumedActivityRef.get()
                val currentState = current?.let {
                    "instance=${System.identityHashCode(it)}, task=${it.taskId}, " +
                        "finishing=${it.isFinishing}, destroyed=${it.isDestroyed}"
                } ?: "null"
                val resumedState = resumed?.let {
                    "instance=${System.identityHashCode(it)}, task=${it.taskId}, " +
                        "finishing=${it.isFinishing}, destroyed=${it.isDestroyed}"
                } ?: "null"
                val focus = AtomicBoolean(false)
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    if (current != null && !current.isFinishing && !current.isDestroyed) {
                        focus.set(current.hasWindowFocus())
                    }
                }
                throw AssertionError(
                    "Foreground restoration timed out. package=${device.currentPackageName}, " +
                        "current={$currentState}, resumed={$resumedState}, " +
                        "currentWindowFocus=${focus.get()}, lifecycleEvents=${lifecycleEvents.joinToString(" || ")}"
                )
            }
            postDuplicateRecoveryRequestsOnActivity(activityRef, requestId, ownerUid, deviceId)
            assertTrue(
                "The recreated Activity must accept a fresh request ID after teardown",
                awaitDuplicateReplyCountOnActivity(activityRef, 1)
            )

            // Use a real UI-level tap on the visible Cancel button.
            val recoveryDialogTitle = device.wait(
                Until.findObject(By.text("Create an offline Jerry recovery key?")),
                10_000L
            )
            if (recoveryDialogTitle == null) {
                val hierarchyFile = File(
                    targetContext.cacheDir,
                    "recovery-dialog-window-hierarchy.xml"
                )
                device.dumpWindowHierarchy(hierarchyFile)
                val hierarchy = runCatching { hierarchyFile.readText() }.getOrDefault("window_hierarchy_unavailable")
                throw AssertionError(
                    "The recreated Activity must show the owner recovery confirmation before cancellation. " +
                        "Foreground package=${device.currentPackageName}; window hierarchy=$hierarchy"
                )
            }
            val cancelButton = device.wait(Until.findObject(By.res("android", "button2")), 5_000L)
            assertNotNull("Owner recovery confirmation must expose its negative Cancel action", cancelButton)
            cancelButton.click()
            assertTrue(
                "Cancelling the recreated recovery dialog must deliver a terminal native reply",
                awaitRecoveryCancellationReplyOnActivity(activityRef)
            )
            val replyCount = evaluateJavascriptOnActivity(
                activityRef,
                "(window.__jerryRecoveryReplies || []).length"
            )?.trim('"')?.toIntOrNull()
            assertTrue(
                "One duplicate rejection and one cancellation reply are expected; actual reply count was $replyCount",
                replyCount == 2
            )
        } finally {
            application.unregisterActivityLifecycleCallbacks(lifecycleCallbacks)
            val currentActivity = activityRef.get()
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                if (currentActivity != null && !currentActivity.isFinishing && !currentActivity.isDestroyed) {
                    currentActivity.finish()
                }
            }
        }
    }

}
