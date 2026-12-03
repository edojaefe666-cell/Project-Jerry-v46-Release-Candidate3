package com.projectjerry.android.ui

import android.Manifest
import android.content.Intent
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Bundle
import android.net.Uri
import android.view.ViewGroup
import android.view.Gravity
import android.widget.Button
import android.widget.FrameLayout
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.ConsoleMessage
import android.util.Log
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationManagerCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialException
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebMessageCompat
import androidx.webkit.JavaScriptReplyProxy
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.messaging.FirebaseMessaging
import com.twilio.voice.Call
import com.twilio.voice.CallException
import com.twilio.voice.RegistrationException
import com.twilio.voice.RegistrationListener
import com.twilio.voice.Voice
import com.projectjerry.android.call.JerryTwilioMessagingService
import com.projectjerry.android.call.PendingJerryCallInvites
import com.projectjerry.android.security.DeviceSigningKeyStore
import com.projectjerry.android.security.EmergencyStopController
import com.projectjerry.android.security.EmergencyStopActiveException
import com.projectjerry.android.security.AndroidKeystoreEmergencyStopStateStore
import com.projectjerry.android.security.DeviceMemoryExchangeKeyStore
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Hosts the bundled Jerry React application. Cloud API calls use the HTTPS
 * VITE_API_BASE_URL compiled into the web bundle; no API secret is stored here.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var emergencyStopButton: Button
    private lateinit var cloudRecoveryButton: Button
    private lateinit var localUnlockButton: Button
    private val credentialManager by lazy { CredentialManager.create(this) }
    private val authRequestInProgress = AtomicBoolean(false)
    private val deviceSigningKeyStore by lazy { DeviceSigningKeyStore() }
    private val emergencyStopController by lazy {
        EmergencyStopController(AndroidKeystoreEmergencyStopStateStore(applicationContext))
    }
    private val deviceMemoryExchangeKeyStore by lazy { DeviceMemoryExchangeKeyStore(applicationContext) }
    private var pendingAudioPermission: PermissionRequest? = null
    private var pendingNotificationPermissionReply: JavaScriptReplyProxy? = null
    private var pendingNotificationPermissionRequestId: String? = null
    private var activeVoiceCall: Call? = null
    private var pendingCloudStopRequestId: String? = null
    private var pendingCloudRecoveryRequestId: String? = null
    private var pendingLocalUnlockRequestId: String? = null
    private var localDeviceCredentialConfirmed = false
    private var incomingCallReceiverRegistered = false
    private val incomingCallReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val callSid = intent.getStringExtra("callSid") ?: return
            dispatchIncomingCallEvent(callSid, intent.action == JerryTwilioMessagingService.ACTION_INCOMING_CALL_CANCELLED)
        }
    }

    // Notifications are optional and requested only after the trusted Jerry UI asks.
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val reply = pendingNotificationPermissionReply
        pendingNotificationPermissionReply = null
        val requestId = pendingNotificationPermissionRequestId
        pendingNotificationPermissionRequestId = null
        reply?.postMessage(
            JSONObject().put("ok", true).put("requestId", requestId)
                .put("permission", "POST_NOTIFICATIONS").put("granted", granted).put("required", true).toString()
        )
    }

    // Ask for microphone access only when Jerry's trusted local UI requests audio.
    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingAudioPermission
        pendingAudioPermission = null
        if (request != null) {
            if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            else request.deny()
        }
    }

    // Android 10-compatible system credential confirmation (PIN, pattern or password).
    // No app PIN or reusable credential is stored or handled by Jerry.
    private val localUnlockLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK && emergencyStopController.isStopped()) {
            localDeviceCredentialConfirmed = true
            requestCloudStatusForLocalUnlock()
        } else {
            localDeviceCredentialConfirmed = false
            pendingLocalUnlockRequestId = null
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "UNLOCK DEVICE STOP"
                localUnlockButton.isEnabled = true
            }
        }
    }

    private fun beginNativeGoogleSignIn(isReauthentication: Boolean = false) {
        if (isFinishing || isDestroyed || !authRequestInProgress.compareAndSet(false, true)) return

        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(getString(com.projectjerry.android.R.string.default_web_client_id))
            .setAutoSelectEnabled(false)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

        try {
            credentialManager.getCredentialAsync(
                this,
                request,
                null,
                ContextCompat.getMainExecutor(this),
                object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                    override fun onResult(result: GetCredentialResponse) {
                        authRequestInProgress.set(false)
                        val credential = result.credential
                        if (credential is CustomCredential &&
                            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                        ) {
                            try {
                                val idToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                                dispatchNativeAuthResult(idToken, isReauthentication)
                            } catch (_: Exception) {
                                dispatchNativeAuthError(isReauthentication)
                            }
                        } else {
                            dispatchNativeAuthError(isReauthentication)
                        }
                    }

                    override fun onError(e: GetCredentialException) {
                        authRequestInProgress.set(false)
                        dispatchNativeAuthError(isReauthentication)
                    }
                }
            )
        } catch (_: Exception) {
            authRequestInProgress.set(false)
            dispatchNativeAuthError(isReauthentication)
        }
    }

    private fun engageDeviceEmergencyStop(): Boolean {
        var persisted = true
        try {
            emergencyStopController.engage()
        } catch (error: Exception) {
            // The controller has already latched STOPPED in process memory.
            // Continue cleanup even if durable storage is unavailable.
            persisted = false
            Log.e("JerryEmergencyStop", "Stop is active in memory but persistence failed.", error)
        }
        // Disconnect the accepted call and reject every still-pending invite.
        // These are cleanup operations and remain permitted while STOPPED.
        val callToDisconnect = activeVoiceCall
        activeVoiceCall = null
        try { callToDisconnect?.disconnect() } catch (_: Exception) { }
        PendingJerryCallInvites.drainAll().forEach { invite ->
            try { invite.reject(applicationContext) } catch (_: Exception) { }
        }
        NotificationManagerCompat.from(this).cancel(JerryTwilioMessagingService.INCOMING_CALL_NOTIFICATION_ID)
        getSharedPreferences(
            JerryTwilioMessagingService.VOICE_REGISTRATION_PREFS,
            MODE_PRIVATE
        ).edit().putBoolean(JerryTwilioMessagingService.VOICE_REGISTRATION_STALE, true).commit()
        if (::emergencyStopButton.isInitialized) {
            emergencyStopButton.text = if (persisted) "STOPPED · CLOUD UNCONFIRMED" else "STOPPED · STORAGE ERROR"
            emergencyStopButton.isEnabled = false
        }
        if (::cloudRecoveryButton.isInitialized) cloudRecoveryButton.visibility = android.view.View.VISIBLE
        if (::localUnlockButton.isInitialized) localUnlockButton.visibility = android.view.View.VISIBLE
        requestCloudEmergencyStop()
        if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-emergency-stop',{detail:{stopped:true,scope:'android-device-local',persisted:$persisted}}))",
                null
            )
        }
        return persisted
    }


    /**
     * Ask the trusted bundled UI to call the cloud endpoint through its existing
     * Firebase-authenticated apiClient. No bearer token is copied into native
     * storage or interpolated into JavaScript.
     */
    private fun requestCloudEmergencyStop() {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val requestId = java.util.UUID.randomUUID().toString().replace("-", "")
        pendingCloudStopRequestId = requestId
        if (::emergencyStopButton.isInitialized) {
            emergencyStopButton.text = "SYNCING CLOUD STOP…"
            emergencyStopButton.isEnabled = false
        }
        val quotedId = JSONObject.quote(requestId)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-request',{detail:{requestId:$quotedId}}))",
                null
            )
        }
        // A missing WebView listener or unavailable UI must never leave the
        // native stop control permanently disabled or imply cloud confirmation.
        webView.postDelayed({
            if (pendingCloudStopRequestId == requestId) {
                pendingCloudStopRequestId = null
                if (::emergencyStopButton.isInitialized) {
                    emergencyStopButton.text = "RETRY CLOUD STOP"
                    emergencyStopButton.isEnabled = true
                }
            }
        }, 15_000)
    }

    /** Cloud-only recovery; the durable Android STOP latch is never changed here. */
    private fun requestCloudEmergencyStopRecovery() {
        if (!::webView.isInitialized || isFinishing || isDestroyed ||
            !emergencyStopController.isStopped() || pendingCloudRecoveryRequestId != null) return
        val requestId = java.util.UUID.randomUUID().toString().replace("-", "")
        pendingCloudRecoveryRequestId = requestId
        if (::cloudRecoveryButton.isInitialized) {
            cloudRecoveryButton.text = "OWNER REAUTHENTICATION…"
            cloudRecoveryButton.isEnabled = false
        }
        val quotedId = JSONObject.quote(requestId)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-recovery-request',{detail:{requestId:$quotedId}}))",
                null
            )
        }
        webView.postDelayed({
            if (pendingCloudRecoveryRequestId == requestId) {
                pendingCloudRecoveryRequestId = null
                if (::cloudRecoveryButton.isInitialized) {
                    cloudRecoveryButton.text = "RETRY CLOUD RECOVERY"
                    cloudRecoveryButton.isEnabled = true
                }
            }
        }, 60_000)
    }

    private fun handleCloudEmergencyStopRecoveryResult(message: JSONObject, replyProxy: JavaScriptReplyProxy, requestId: String) {
        val ok = message.optBoolean("ok", false) &&
            !message.optBoolean("executionBlocked", true) && message.optLong("epoch", 0L) > 0L
        if (pendingCloudRecoveryRequestId != requestId || !emergencyStopController.isStopped()) {
            replyProxy.postMessage(JSONObject().put("ok", false).put("requestId", requestId)
                .put("error", "Stale recovery response ignored; Android STOP remains engaged.").toString())
            return
        }
        pendingCloudRecoveryRequestId = null
        if (::cloudRecoveryButton.isInitialized) {
            cloudRecoveryButton.text = if (ok) "CLOUD RESUMED · DEVICE STOP ACTIVE" else "RETRY CLOUD RECOVERY"
            cloudRecoveryButton.isEnabled = !ok
        }
        if (::webView.isInitialized) {
            val detail = JSONObject().put("cloudResumed", ok).put("deviceStopped", true)
                .put("scope", "cloud-only").put("epoch", message.optLong("epoch", 0L))
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-emergency-stop-cloud-recovery-result',{detail:$detail}))",
                null
            )
        }
        replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId)
            .put("cloudResumed", ok).put("deviceStopped", true).toString())
    }

    /** Require the Android system lock credential before asking the signed-in owner UI to verify cloud state. */
    private fun beginLocalEmergencyStopRecovery() {
        if (!emergencyStopController.isStopped() || pendingLocalUnlockRequestId != null) return
        val keyguard = getSystemService(KEYGUARD_SERVICE) as KeyguardManager
        if (!keyguard.isDeviceSecure) {
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "SET SCREEN LOCK FIRST"
                localUnlockButton.isEnabled = true
            }
            return
        }
        val credentialIntent = keyguard.createConfirmDeviceCredentialIntent(
            "Unlock Jerry's local stop",
            "Confirm your Android screen-lock credential to continue. Jerry will separately verify cloud execution status."
        )
        if (credentialIntent == null) {
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "DEVICE CREDENTIAL UNAVAILABLE"
                localUnlockButton.isEnabled = true
            }
            return
        }
        if (::localUnlockButton.isInitialized) {
            localUnlockButton.text = "VERIFYING DEVICE CREDENTIAL…"
            localUnlockButton.isEnabled = false
        }
        try {
            localUnlockLauncher.launch(credentialIntent)
        } catch (error: Exception) {
            localDeviceCredentialConfirmed = false
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "UNLOCK DEVICE STOP"
                localUnlockButton.isEnabled = true
            }
            Log.e("JerryEmergencyStop", "Android credential confirmation could not start.", error)
        }
    }

    /** Runs only after the system credential screen returned RESULT_OK. */
    private fun requestCloudStatusForLocalUnlock() {
        if (!localDeviceCredentialConfirmed || !emergencyStopController.isStopped() ||
            !::webView.isInitialized || isFinishing || isDestroyed) {
            localDeviceCredentialConfirmed = false
            pendingLocalUnlockRequestId = null
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "RETRY DEVICE UNLOCK"
                localUnlockButton.isEnabled = true
            }
            return
        }
        val requestId = java.util.UUID.randomUUID().toString().replace("-", "")
        pendingLocalUnlockRequestId = requestId
        if (::localUnlockButton.isInitialized) {
            localUnlockButton.text = "VERIFYING CLOUD STOP…"
            localUnlockButton.isEnabled = false
        }
        val quotedId = JSONObject.quote(requestId)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-local-unlock-cloud-check-request',{detail:{requestId:$quotedId}}))",
                null
            )
        }
        webView.postDelayed({
            if (pendingLocalUnlockRequestId == requestId) {
                pendingLocalUnlockRequestId = null
                localDeviceCredentialConfirmed = false
                if (::localUnlockButton.isInitialized) {
                    localUnlockButton.text = "RETRY DEVICE UNLOCK"
                    localUnlockButton.isEnabled = true
                }
            }
        }, 30_000)
    }

    private fun handleLocalUnlockCloudCheckResult(message: JSONObject, replyProxy: JavaScriptReplyProxy, requestId: String) {
        val epoch = message.optLong("epoch", 0L)
        val verified = message.optBoolean("ok", false) &&
            !message.optBoolean("executionBlocked", true) &&
            !message.optBoolean("hardStop", true) && epoch > 0L
        if (pendingLocalUnlockRequestId != requestId || !localDeviceCredentialConfirmed ||
            !emergencyStopController.isStopped()) {
            try {
                replyProxy.postMessage(JSONObject().put("ok", false).put("requestId", requestId)
                    .put("error", "Stale local recovery response ignored; device stop remains active.").toString())
            } catch (_: Exception) { }
            return
        }
        pendingLocalUnlockRequestId = null
        if (!verified) {
            localDeviceCredentialConfirmed = false
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "RETRY DEVICE UNLOCK"
                localUnlockButton.isEnabled = true
            }
            try {
                replyProxy.postMessage(JSONObject().put("ok", false).put("requestId", requestId)
                    .put("stopped", true)
                    .put("error", message.optString("error", "Cloud execution remains blocked or could not be verified.")).toString())
            } catch (_: Exception) { }
            return
        }

        // Keep the state transition isolated: persist ACTIVE first, then clear the process latch.
        // UI/bridge failures after this point must not misreport a successful unlock as a failed one.
        try {
            emergencyStopController.activateAfterVerifiedCloudRecovery(epoch)
        } catch (error: Exception) {
            localDeviceCredentialConfirmed = false
            if (::localUnlockButton.isInitialized) {
                localUnlockButton.text = "RETRY DEVICE UNLOCK"
                localUnlockButton.isEnabled = true
            }
            try {
                replyProxy.postMessage(JSONObject().put("ok", false).put("requestId", requestId)
                    .put("stopped", true).put("error", error.message ?: "Local emergency-stop persistence failed.").toString())
            } catch (_: Exception) { }
            return
        }

        localDeviceCredentialConfirmed = false
        if (::emergencyStopButton.isInitialized) {
            emergencyStopButton.text = "STOP JERRY"
            emergencyStopButton.isEnabled = true
            emergencyStopButton.contentDescription = "Engage Jerry's device emergency stop"
        }
        if (::cloudRecoveryButton.isInitialized) cloudRecoveryButton.visibility = android.view.View.GONE
        if (::localUnlockButton.isInitialized) localUnlockButton.visibility = android.view.View.GONE
        if (::webView.isInitialized) {
            try {
                val detail = JSONObject().put("stopped", false).put("scope", "android-device-local")
                    .put("cloudVerified", true).put("epoch", epoch)
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('jerry-emergency-stop-local-recovery-result',{detail:$detail}))",
                    null
                )
            } catch (error: Exception) {
                Log.w("JerryEmergencyStop", "Local stop was cleared, but the UI notification could not be delivered.", error)
            }
        }
        try {
            replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId)
                .put("stopped", false).put("cloudVerified", true).put("epoch", epoch).toString())
        } catch (error: Exception) {
            Log.w("JerryEmergencyStop", "Local stop was cleared, but the bridge acknowledgement could not be delivered.", error)
        }
    }

    private fun handleCloudEmergencyStopResult(message: JSONObject, replyProxy: JavaScriptReplyProxy, requestId: String) {
        val ok = message.optBoolean("ok", false) && message.optBoolean("executionBlocked", false)
        if (pendingCloudStopRequestId != requestId) {
            replyProxy.postMessage(JSONObject().put("ok", false).put("requestId", requestId)
                .put("error", "Stale cloud emergency-stop response ignored.").toString())
            return
        }
        pendingCloudStopRequestId = null
        if (::emergencyStopButton.isInitialized) {
            emergencyStopButton.text = if (ok) "STOPPED · CLOUD CONFIRMED" else "RETRY CLOUD STOP"
            emergencyStopButton.isEnabled = !ok
        }
        if (::webView.isInitialized) {
            val detail = JSONObject().put("stopped", true).put("scope", "android-device-and-cloud")
                .put("cloudConfirmed", ok)
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-emergency-stop-cloud-result',{detail:$detail}))",
                null
            )
        }
        replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId)
            .put("cloudConfirmed", ok).toString())
    }

    /**
     * Device-key commands are accepted only through the trusted main-frame
     * WebMessageListener registered for https://localhost.
     */
    private fun handleNativeDeviceSigningMessage(
        messageData: String,
        replyProxy: JavaScriptReplyProxy
    ): Boolean {
        var requestId = ""
        return try {
            val message = JSONObject(messageData)
            requestId = message.optString("requestId")
            require(requestId.matches(Regex("[A-Za-z0-9_-]{8,128}"))) { "Native request ID is invalid." }
            when (message.optString("type")) {
                "emergencyStopCloudResult" -> {
                    require(requestId.matches(Regex("[a-fA-F0-9]{32}"))) { "Cloud stop request ID is invalid." }
                    handleCloudEmergencyStopResult(message, replyProxy, requestId)
                    true
                }
                "emergencyStopCloudRecoveryResult" -> {
                    require(requestId.matches(Regex("[a-fA-F0-9]{32}"))) { "Cloud recovery request ID is invalid." }
                    handleCloudEmergencyStopRecoveryResult(message, replyProxy, requestId)
                    true
                }
                "emergencyStopLocalUnlockCloudCheckResult" -> {
                    require(requestId.matches(Regex("[a-fA-F0-9]{32}"))) { "Local recovery request ID is invalid." }
                    handleLocalUnlockCloudCheckResult(message, replyProxy, requestId)
                    true
                }
                "getEmergencyStopStatus" -> {
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("stopped", emergencyStopController.isStopped())
                            .put("scope", "android-device-local")
                            .put("dispatchGuardIntegrated", true)
                            .toString()
                    )
                    true
                }
                "engageEmergencyStop" -> {
                    val persisted = engageDeviceEmergencyStop()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("stopped", emergencyStopController.isStopped())
                            .put("persisted", persisted)
                            .put("scope", "android-device-local")
                            .toString()
                    )
                    true
                }
                "registerIncomingVoice" -> {
                    emergencyStopController.requireDispatchAllowed()
                    val accessToken = message.optString("accessToken")
                    require(accessToken.length in 100..16_384) { "A short-lived incoming-only voice token is required." }
                    val tokenParts = accessToken.split('.')
                    require(tokenParts.size == 3) { "Voice token format is invalid." }
                    val claims = JSONObject(
                        String(android.util.Base64.decode(
                            tokenParts[1], android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING
                        ), Charsets.UTF_8)
                    )
                    val grants = claims.optJSONObject("grants")
                    val voice = grants?.optJSONObject("voice")
                    val incoming = voice?.optJSONObject("incoming")
                    val expiry = claims.optLong("exp", 0L)
                    val now = System.currentTimeMillis() / 1000L
                    require(claims.optString("iss").matches(Regex("SK[0-9a-fA-F]{32}")) &&
                        claims.optString("sub").matches(Regex("AC[0-9a-fA-F]{32}")) &&
                        claims.optString("jti").startsWith(claims.optString("iss") + "-") &&
                        grants?.optString("identity")?.matches(Regex("jerry_[0-9a-f]{32}")) == true &&
                        incoming?.optBoolean("allow", false) == true &&
                        voice?.optString("push_credential_sid")?.matches(Regex("CR[0-9a-fA-F]{32}")) == true &&
                        expiry > now && expiry <= now + 120L) {
                        "Voice token is not a valid short-lived incoming-only Jerry token."
                    }
                    FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                        if (task.isSuccessful && !task.result.isNullOrBlank()) {
                            try {
                                emergencyStopController.withDispatchAllowed {
                                    Voice.register(
                                        accessToken,
                                        Voice.RegistrationChannel.FCM,
                                        task.result,
                                        object : RegistrationListener {
                                            override fun onRegistered(registeredAccessToken: String, fcmToken: String) {
                                                try {
                                                    emergencyStopController.withDispatchAllowed {
                                                        getSharedPreferences(
                                                            com.projectjerry.android.call.JerryTwilioMessagingService.VOICE_REGISTRATION_PREFS,
                                                            MODE_PRIVATE
                                                        ).edit().putBoolean(
                                                            com.projectjerry.android.call.JerryTwilioMessagingService.VOICE_REGISTRATION_STALE,
                                                            false
                                                        ).commit()
                                                    }
                                                    try {
                                                        replyProxy.postMessage(
                                                            JSONObject().put("ok", true).put("requestId", requestId)
                                                                .put("registered", true).toString()
                                                        )
                                                    } catch (_: Exception) { }
                                                } catch (_: EmergencyStopActiveException) {
                                                    try {
                                                        replyProxy.postMessage(
                                                            JSONObject().put("ok", false).put("requestId", requestId)
                                                                .put("error", "Jerry emergency stop is active; device registration remains disabled.").toString()
                                                        )
                                                    } catch (_: Exception) { }
                                                }
                                            }

                                        override fun onError(
                                            registrationException: RegistrationException,
                                            failedAccessToken: String,
                                            fcmToken: String
                                        ) {
                                            try {
                                                replyProxy.postMessage(
                                                    JSONObject().put("ok", false).put("requestId", requestId)
                                                        .put("error", "Twilio rejected incoming-call device registration.").toString()
                                                )
                                            } catch (_: Exception) { }
                                        }
                                    }
                                    )
                                }
                            } catch (_: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", "Incoming-call registration could not be started.").toString()
                                )
                            }
                        } else {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Firebase Messaging is not configured or could not provide a device token.").toString()
                            )
                        }
                    }
                    true
                }
                "acceptIncomingVoice" -> {
                    emergencyStopController.requireDispatchAllowed()
                    val callSid = message.optString("callSid")
                    require(callSid.matches(Regex("CA[0-9a-fA-F]{32}"))) { "Incoming call ID is invalid." }
                    require(PendingJerryCallInvites.find(callSid) != null) { "This incoming call is no longer available." }
                    require(ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        "Microphone permission must be granted before call authorization is consumed."
                    }
                    acceptPendingInvite(callSid, replyProxy, requestId)
                    true
                }
                "rejectIncomingVoice" -> {
                    val callSid = message.optString("callSid")
                    require(callSid.matches(Regex("CA[0-9a-fA-F]{32}"))) { "Incoming call ID is invalid." }
                    val invite = PendingJerryCallInvites.find(callSid)
                        ?: throw IllegalStateException("This incoming call is no longer available.")
                    invite.reject(this)
                    PendingJerryCallInvites.remove(callSid)
                    NotificationManagerCompat.from(this).cancel(JerryTwilioMessagingService.INCOMING_CALL_NOTIFICATION_ID)
                    dispatchCallState(callSid, "rejected")
                    replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId).put("rejected", true).toString())
                    true
                }
                "disconnectIncomingVoice" -> {
                    val call = activeVoiceCall ?: throw IllegalStateException("There is no active Jerry call.")
                    call.disconnect()
                    replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId).put("disconnected", true).toString())
                    true
                }
                "requestIncomingCallNotifications" -> {
                    if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU) {
                        replyProxy.postMessage(
                            JSONObject().put("ok", true).put("requestId", requestId)
                                .put("permission", "POST_NOTIFICATIONS").put("granted", true).put("required", false).toString()
                        )
                    } else if (ContextCompat.checkSelfPermission(
                            this, Manifest.permission.POST_NOTIFICATIONS
                        ) == PackageManager.PERMISSION_GRANTED) {
                        replyProxy.postMessage(
                            JSONObject().put("ok", true).put("requestId", requestId)
                                .put("permission", "POST_NOTIFICATIONS").put("granted", true).put("required", true).toString()
                        )
                    } else if (pendingNotificationPermissionReply != null) {
                        throw IllegalStateException("A notification permission request is already in progress.")
                    } else {
                        pendingNotificationPermissionReply = replyProxy
                        pendingNotificationPermissionRequestId = requestId
                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                    true
                }
                "getDeviceSigningPublicKey" -> {
                    val key = deviceSigningKeyStore.createOrGetPublicKey()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId).put(
                            "publicKey",
                            JSONObject().put("kty", key.kty).put("crv", key.crv).put("x", key.x).put("y", key.y)
                        ).toString()
                    )
                    true
                }
                "getDeviceMemoryExchangePublicKey" -> {
                    val key = deviceMemoryExchangeKeyStore.createOrGetPublicKey()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId).put(
                            "publicKey",
                            JSONObject().put("kty", key.kty).put("crv", key.crv).put("x", key.x).put("y", key.y)
                        ).toString()
                    )
                    true
                }
                "hasInstalledDeviceMemoryKey" -> {
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    val installed = deviceMemoryExchangeKeyStore.hasInstalledMemoryKey(
                        ownerUid, deviceId, keyVersion
                    )
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("installed", installed).toString()
                    )
                    true
                }
                "createInitialDeviceMemoryKey" -> {
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    AlertDialog.Builder(this)
                        .setTitle("Create Jerry's encrypted memory key?")
                        .setMessage(
                            "This creates a new encryption key for Jerry memory on this device. " +
                                "The key stays inside Android's protected storage. It is not uploaded or shared. " +
                                "Only continue if you initiated this setup."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Initial memory-key creation was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Create key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val created = deviceMemoryExchangeKeyStore.createInitialMemoryDataKey(
                                    ownerUid, deviceId, keyVersion
                                )
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("created", created).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Initial memory-key creation failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Initial memory-key creation was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "wrapMemoryKeyForApprovedDevice" -> {
                    val recipient = message.optJSONObject("recipientPublicKey")
                        ?: throw IllegalArgumentException("Recipient public exchange key is required.")
                    val recipientKey = DeviceMemoryExchangeKeyStore.PublicJwk(
                        kty = recipient.optString("kty"),
                        crv = recipient.optString("crv"),
                        x = recipient.optString("x"),
                        y = recipient.optString("y"),
                    )
                    val ownerUid = message.optString("ownerUid")
                    val senderDeviceId = message.optString("senderDeviceId")
                    val recipientDeviceId = message.optString("recipientDeviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    AlertDialog.Builder(this)
                        .setTitle("Share Jerry's memory key?")
                        .setMessage(
                            "This will create an encrypted key envelope for approved device " +
                                recipientDeviceId + ". The server checks that both devices are owner-approved. " +
                                "The memory key itself is never sent to the server. Continue only if you recognize this device."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Memory-key sharing was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Share key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val envelope = deviceMemoryExchangeKeyStore.wrapInstalledMemoryKeyForDevice(
                                    ownerUid, senderDeviceId, recipientDeviceId, keyVersion, recipientKey
                                )
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("envelope", envelope).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Memory-key envelope creation failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Memory-key sharing was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "unwrapDeviceMemoryKeyEnvelope" -> {
                    val envelope = message.optJSONObject("envelope")
                        ?: throw IllegalArgumentException("Memory key envelope is required.")
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    val installed = deviceMemoryExchangeKeyStore.unwrapAndStoreMemoryKey(
                        envelope.toString(), ownerUid, deviceId, keyVersion
                    )
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("installed", installed).toString()
                    )
                    true
                }
                "createOwnerMemoryRecoveryEnvelope" -> {
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    AlertDialog.Builder(this)
                        .setTitle("Create an offline Jerry recovery key?")
                        .setMessage(
                            "Jerry will create a random 256-bit recovery key for your encrypted memory. " +
                                "It will be shown once so you can store it offline. Anyone with this key and your account access " +
                                "may restore your memory key. If you lose it and every trusted device, encrypted memory cannot be recovered. " +
                                "Jerry and the cloud server will not receive the recovery key. Do not save it in screenshots or chat."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Owner memory recovery setup was cancelled.").toString()
                            )
                        }
                        .setPositiveButton("Create recovery key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val result = deviceMemoryExchangeKeyStore.createOwnerRecoveryEnvelope(
                                    ownerUid, deviceId, keyVersion
                                )
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("recoveryKey", result.getString("recoveryKey"))
                                        .put("recoveryEnvelope", result.getJSONObject("envelope")).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Owner recovery envelope creation failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Owner memory recovery setup was cancelled.").toString()
                            )
                        }
                        .show()
                    true
                }
                "restoreOwnerMemoryRecoveryEnvelope" -> {
                    val envelope = message.optJSONObject("recoveryEnvelope")
                        ?: throw IllegalArgumentException("Owner recovery envelope is required.")
                    val recoveryKey = message.optString("recoveryKey")
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    AlertDialog.Builder(this)
                        .setTitle("Restore Jerry's encrypted memory key?")
                        .setMessage(
                            "This will use the recovery key you entered to restore encrypted memory for this owner account " +
                                "onto this Android device. The recovery key is processed locally and is not sent to Jerry's server. " +
                                "Continue only if you initiated this recovery."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Owner memory-key recovery was cancelled.").toString()
                            )
                        }
                        .setPositiveButton("Restore memory key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val restored = deviceMemoryExchangeKeyStore.restoreMemoryKeyFromOwnerRecoveryEnvelope(
                                    envelope.toString(), recoveryKey, ownerUid, deviceId, keyVersion
                                )
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("installed", restored).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Owner memory-key recovery failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Owner memory-key recovery was cancelled.").toString()
                            )
                        }
                        .show()
                    true
                }
                "encryptMemoryRecordPayload" -> {
                    val result = deviceMemoryExchangeKeyStore.encryptMemoryRecordPayload(
                        message.optString("ownerUid"),
                        message.optString("deviceId"),
                        message.optInt("keyVersion", -1),
                        message.optString("recordId"),
                        message.optInt("revision", -1),
                        message.optString("plaintextJson"),
                    )
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("iv", result.iv).put("ciphertext", result.ciphertext).toString()
                    )
                    true
                }
                "decryptMemoryRecordPayload" -> {
                    val plaintext = deviceMemoryExchangeKeyStore.decryptMemoryRecordPayload(
                        message.optString("ownerUid"),
                        message.optString("deviceId"),
                        message.optInt("keyVersion", -1),
                        message.optString("recordId"),
                        message.optInt("revision", -1),
                        message.optString("iv"),
                        message.optString("ciphertext"),
                    )
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("plaintextJson", plaintext).toString()
                    )
                    true
                }
                "deleteDeviceMemoryExchangeKey" -> {
                    AlertDialog.Builder(this)
                        .setTitle("Delete this device's memory key?")
                        .setMessage(
                            "This permanently removes this device's protected memory exchange key. " +
                                "Existing Jerry memory-key envelopes for this device may become unreadable. " +
                                "Continue only if you understand that this device may lose access to encrypted memory."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Memory exchange key deletion was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Delete key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                deviceMemoryExchangeKeyStore.deleteKey()
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Memory exchange key deletion failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Memory exchange key deletion was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "signFirstDeviceBootstrapChallenge" -> {
                    val challenge = message.optJSONObject("challenge")
                        ?: throw IllegalArgumentException("First-device bootstrap challenge is required.")
                    val registrationId = challenge.optString("targetRegistrationId")
                    val deviceId = challenge.optString("approverDeviceId")
                    require(registrationId.matches(Regex("[A-Za-z0-9_-]{16,128}")) &&
                        deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) {
                        "First-device identity is invalid."
                    }
                    AlertDialog.Builder(this)
                        .setTitle("Trust this as Jerry's first owner device?")
                        .setMessage(
                            "No other Jerry owner device is currently trusted. This will make this Android installation the first trusted owner device. " +
                                "Device ID: " + deviceId + ". Registration: " + registrationId + ". " +
                                "Only continue if you personally initiated this setup."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "First-device trust was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Trust this device") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val result = deviceSigningKeyStore.signApprovalChallenge(challenge.toString())
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("proof", result).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "First-device bootstrap signing failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "First-device trust was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "signDeviceApprovalChallenge" -> {
                    val challenge = message.optJSONObject("challenge")
                        ?: throw IllegalArgumentException("Approval challenge is required.")
                    val targetRegistrationId = challenge.optString("targetRegistrationId")
                    require(targetRegistrationId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) {
                        "Target device registration is invalid."
                    }
                    AlertDialog.Builder(this)
                        .setTitle("Approve another Jerry device?")
                        .setMessage(
                            "A new device is requesting access to your Jerry account. " +
                                "Approve registration " + targetRegistrationId + "? " +
                                "Only continue if you initiated this enrollment."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device approval was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Approve device") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                val result = deviceSigningKeyStore.signApprovalChallenge(challenge.toString())
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("proof", result).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Device approval signing failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device approval was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "signDeviceMemoryRequestChallenge" -> {
                    val challenge = message.optJSONObject("challenge")
                        ?: throw IllegalArgumentException("Memory request challenge is required.")
                    val method = challenge.optString("method")
                    val targetPath = challenge.optString("path")
                    val collectionRead = method == "GET" && targetPath == "/api/memory/encrypted"
                    val recordRead = method == "GET" &&
                        targetPath.matches(Regex("/api/memory/encrypted/[A-Za-z0-9_-]{16,128}"))
                    val keyEnvelopeRead = method == "GET" &&
                        targetPath.matches(Regex("/api/memory/key-envelopes/[1-9][0-9]{0,8}"))
                    val isWrite = method == "POST" || method == "PUT"
                    val deviceRevocation = method == "POST" && targetPath.matches(Regex("/api/devices/[A-Za-z0-9_-]{16,128}/revoke"))
                    val emergencyStopRecovery = method == "POST" && targetPath == "/api/security/emergency-stop"
                    val allowedWrite = (method == "POST" &&
                        (targetPath == "/api/memory/encrypted" || targetPath == "/api/memory/key-envelopes" || deviceRevocation || emergencyStopRecovery)) ||
                        (method == "PUT" &&
                            targetPath.matches(Regex("/api/memory/encrypted/[A-Za-z0-9_-]{16,128}")))
                    require(collectionRead || recordRead || keyEnvelopeRead || allowedWrite) {
                        "Only approved encrypted-memory, device-security, and emergency-stop recovery requests can be signed."
                    }
                    val signAndReply = {
                        try {
                            val proof = deviceSigningKeyStore.signMemoryRequestChallenge(challenge.toString())
                            replyProxy.postMessage(
                                JSONObject().put("ok", true).put("requestId", requestId)
                                    .put("proof", proof).toString()
                            )
                        } catch (error: Exception) {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", error.message ?: "Memory request signing failed.").toString()
                            )
                        }
                    }
                    if (isWrite) {
                        AlertDialog.Builder(this)
                            .setTitle(
                                when {
                                    emergencyStopRecovery -> "Confirm Jerry execution recovery?"
                                    deviceRevocation -> "Confirm Jerry device revocation?"
                                    else -> "Authorize Jerry memory change?"
                                }
                            )
                            .setMessage(
                                if (emergencyStopRecovery) {
                                    "You are authorizing a signed, one-time request to resume Jerry cloud execution. " +
                                        "This does not itself unlock the Android device's local emergency stop. " +
                                        "Continue only if you deliberately initiated recovery."
                                } else if (deviceRevocation) {
                                    "Jerry is requesting to revoke trusted device registration " +
                                        targetPath.removePrefix("/api/devices/").removeSuffix("/revoke") +
                                        ". Its future signed requests and key-envelope access will be blocked. Encrypted memory records will be preserved. This cannot remotely erase data or keys already on that device. Only continue if you initiated this action."
                                } else {
                                    "Jerry is requesting to " + method + " encrypted memory.\\n\\n" +
                                        "Target: " + targetPath + "\\n\\n" +
                                        "Only approve if you initiated this memory change."
                                }
                            )
                            .setNegativeButton("Cancel") { dialog, _ ->
                                dialog.dismiss()
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", "Memory request signing was cancelled by the owner.").toString()
                                )
                            }
                            .setPositiveButton("Authorize") { dialog, _ ->
                                dialog.dismiss()
                                signAndReply()
                            }
                            .setOnCancelListener {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", "Memory request signing was cancelled by the owner.").toString()
                                )
                            }
                            .show()
                    } else {
                        signAndReply()
                    }
                    true
                }
                "deleteDeviceSigningKey" -> {
                    deviceSigningKeyStore.deleteKey()
                    replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId).toString())
                    true
                }
                else -> false
            }
        } catch (error: Exception) {
            replyProxy.postMessage(
                JSONObject().put("ok", false).put("requestId", requestId).put(
                    "error",
                    error.message ?: "Native device signing operation failed."
                ).toString()
            )
            true
        }
    }

    private fun replyToNative(
        replyProxy: JavaScriptReplyProxy,
        requestId: String,
        ok: Boolean,
        error: String? = null,
        accepted: Boolean = false
    ) {
        try {
            val response = JSONObject().put("ok", ok).put("requestId", requestId).put("accepted", accepted)
            if (error != null) response.put("error", error)
            replyProxy.postMessage(response.toString())
        } catch (_: Exception) { }
    }

    private fun acceptPendingInvite(callSid: String, replyProxy: JavaScriptReplyProxy, requestId: String) {
        val invite = PendingJerryCallInvites.find(callSid)
        if (invite == null) {
            replyToNative(replyProxy, requestId, false, "This incoming call has expired or was cancelled.")
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            replyToNative(replyProxy, requestId, false, "Microphone permission is required to answer.")
            return
        }
        try {
            emergencyStopController.withDispatchAllowed {
                val call = invite.accept(this, object : Call.Listener {
                    override fun onRinging(call: Call) { dispatchCallState(callSid, "connecting") }
                    override fun onConnected(call: Call) { dispatchCallState(callSid, "connected") }
                    override fun onConnectFailure(call: Call, callException: CallException) {
                        activeVoiceCall = null
                        PendingJerryCallInvites.remove(callSid)
                        dispatchCallState(callSid, "failed")
                    }
                    override fun onDisconnected(call: Call, callException: CallException?) {
                        if (activeVoiceCall === call) activeVoiceCall = null
                        PendingJerryCallInvites.remove(callSid)
                        dispatchCallState(callSid, "disconnected")
                    }
                    override fun onReconnecting(call: Call, callException: CallException) {
                        dispatchCallState(callSid, "reconnecting")
                    }
                    override fun onReconnected(call: Call) { dispatchCallState(callSid, "connected") }
                })
                // Publish the handle before releasing the stop lock so stop can disconnect it.
                activeVoiceCall = call
                PendingJerryCallInvites.remove(callSid)
                NotificationManagerCompat.from(this).cancel(JerryTwilioMessagingService.INCOMING_CALL_NOTIFICATION_ID)
            }
            dispatchCallState(callSid, "connecting")
            replyToNative(replyProxy, requestId, true, accepted = true)
        } catch (_: SecurityException) {
            replyToNative(replyProxy, requestId, false, "Android microphone permission is required to answer.")
        } catch (_: Exception) {
            replyToNative(replyProxy, requestId, false, "Jerry could not accept this incoming call.")
        }
    }

    private fun dispatchCallState(callSid: String, state: String) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val detail = JSONObject().put("callSid", callSid).put("state", state)
        webView.post {
            val clearPending = state == "rejected" || state == "disconnected" || state == "failed" || state == "cancelled"
            val clearScript = if (clearPending) "window.__jerryPendingIncomingCall=null;" else ""
            webView.evaluateJavascript(
                clearScript + "window.dispatchEvent(new CustomEvent('jerry-native-call-state',{detail:$detail}))",
                null
            )
        }
    }

    private fun dispatchIncomingCallEvent(callSid: String, cancelled: Boolean = false) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val detail = JSONObject().put("callSid", callSid).put("cancelled", cancelled)
        webView.post {
            webView.evaluateJavascript(
                "window.__jerryPendingIncomingCall=$detail;window.dispatchEvent(new CustomEvent('jerry-native-incoming-call',{detail:$detail}))",
                null
            )
        }
    }

    private fun dispatchPendingIncomingCall() {
        PendingJerryCallInvites.current()?.let { dispatchIncomingCallEvent(it.callSid) }
    }

    private fun dispatchNativeAuthResult(idToken: String, isReauthentication: Boolean) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val quotedToken = JSONObject.quote(idToken)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-auth-result',{detail:{idToken:$quotedToken,mode:'${if (isReauthentication) "reauthenticate" else "sign-in"}'}}))",
                null
            )
        }
    }

    private fun dispatchNativeAuthError(isReauthentication: Boolean) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-auth-error',{detail:{message:'Google authentication was cancelled or unavailable.',mode:'${if (isReauthentication) "reauthenticate" else "sign-in"}'}}))",
                null
            )
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("localhost")
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            // The app loads bundled assets through WebViewAssetLoader; content:// access is unnecessary.
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.safeBrowsingEnabled = true
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                    val line = "${message.message()} (${message.sourceId()}:${message.lineNumber()})"
                    if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e("JerryWebView", line)
                    else Log.d("JerryWebView", line)
                    return true
                }

                override fun onPermissionRequest(request: PermissionRequest) {
                    val origin = request.origin
                    val trustedLocalOrigin = origin.scheme == "https" &&
                        origin.host == "localhost" && (origin.port == -1 || origin.port == 443)
                    val audioOnly = request.resources.isNotEmpty() &&
                        request.resources.all { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }

                    if (!trustedLocalOrigin || !audioOnly) {
                        request.deny()
                        return
                    }

                    if (ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                    ) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                        return
                    }

                    pendingAudioPermission?.deny()
                    pendingAudioPermission = request
                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (pendingAudioPermission === request) pendingAudioPermission = null
                }
            }
            webViewClient = object : android.webkit.WebViewClient() {
                override fun onReceivedError(
                    view: WebView,
                    request: android.webkit.WebResourceRequest,
                    error: android.webkit.WebResourceError
                ) {
                    Log.e("JerryWebView", "Load error ${error.errorCode} for ${request.url}: ${error.description}")
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: android.webkit.WebResourceRequest,
                    errorResponse: android.webkit.WebResourceResponse
                ) {
                    Log.e("JerryWebView", "HTTP ${errorResponse.statusCode} for ${request.url}")
                }

                override fun onPageFinished(view: WebView, url: String) {
                    Log.d("JerryWebView", "Page finished: $url; title=${view.title}")

                    if (url == "https://localhost/public/index.html") {
                        dispatchPendingIncomingCall()
                        if (emergencyStopController.isStopped()) {
                            // Re-run the authenticated native-to-web cloud-stop handshake
                            // after the app mounts, including stops engaged before sign-in.
                            view.postDelayed({
                                if (!isFinishing && !isDestroyed) requestCloudEmergencyStop()
                            }, 500)
                        }
                    }
                }
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: android.webkit.WebResourceRequest
                ): android.webkit.WebResourceResponse? {
                    val response = assetLoader.shouldInterceptRequest(request.url)
                    if (request.url.host == "localhost") {
                        Log.d("JerryWebView", "Asset ${request.url.encodedPath}: ${if (response == null) "not found" else "served"}")
                    }
                    return response
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: android.webkit.WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    val trustedLocalOrigin = uri.scheme == "https" &&
                        uri.host == "localhost" && (uri.port == -1 || uri.port == 443)
                    if (trustedLocalOrigin) return false
                    if (uri.scheme == "https") {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    }
                    return true
                }
            }
        }

        // WebMessageListener enforces both the trusted origin and main-frame caller.
        // Unlike addJavascriptInterface, it does not expose a callable object to every frame.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
            webView,
            "JerryNativeAuth",
            setOf("https://localhost"),
            object : WebViewCompat.WebMessageListener {
                override fun onPostMessage(
                    view: WebView,
                    message: WebMessageCompat,
                    sourceOrigin: Uri,
                    isMainFrame: Boolean,
                    replyProxy: JavaScriptReplyProxy
                ) {
                    val trustedOrigin = sourceOrigin.scheme == "https" &&
                        sourceOrigin.host == "localhost" &&
                        (sourceOrigin.port == -1 || sourceOrigin.port == 443)
                    if (!isMainFrame || !trustedOrigin) return
                    val data = message.data ?: return
                    if (data.length > 96 * 1024) {
                        replyProxy.postMessage(
                            JSONObject().put("ok", false).put("error", "Native request exceeds the 96 KiB safety limit.").toString()
                        )
                        return
                    }
                    if (data == "signInWithGoogle") {
                        runOnUiThread { beginNativeGoogleSignIn(false) }
                    } else if (data == "reauthenticateWithGoogle") {
                        runOnUiThread { beginNativeGoogleSignIn(true) }
                    } else {
                        handleNativeDeviceSigningMessage(data, replyProxy)
                    }
                }
            }
            )
        }

        val root = FrameLayout(this)
        root.addView(webView, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ))
        emergencyStopButton = Button(this).apply {
            text = if (emergencyStopController.isStopped()) "SYNC CLOUD STOP" else "STOP JERRY"
            isEnabled = true
            contentDescription = if (emergencyStopController.isStopped())
                "Retry synchronization of the already active Jerry emergency stop"
            else "Engage Jerry's device emergency stop"
            setOnClickListener {
                if (emergencyStopController.isStopped()) requestCloudEmergencyStop()
                else engageDeviceEmergencyStop()
            }
        }
        val stopButtonParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP or Gravity.END
        ).apply {
            topMargin = (12 * resources.displayMetrics.density).toInt()
            marginEnd = (12 * resources.displayMetrics.density).toInt()
        }
        root.addView(emergencyStopButton, stopButtonParams)
        cloudRecoveryButton = Button(this).apply {
            text = "RECOVER CLOUD ONLY"
            isEnabled = true
            visibility = if (emergencyStopController.isStopped()) android.view.View.VISIBLE else android.view.View.GONE
            contentDescription = "Reauthenticate and request signed cloud recovery; Android device emergency stop remains active"
            setOnClickListener { requestCloudEmergencyStopRecovery() }
        }
        val recoveryButtonParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP or Gravity.END
        ).apply {
            topMargin = (64 * resources.displayMetrics.density).toInt()
            marginEnd = (12 * resources.displayMetrics.density).toInt()
        }
        root.addView(cloudRecoveryButton, recoveryButtonParams)
        localUnlockButton = Button(this).apply {
            text = "UNLOCK DEVICE STOP"
            isEnabled = true
            visibility = if (emergencyStopController.isStopped()) android.view.View.VISIBLE else android.view.View.GONE
            contentDescription = "Confirm Android device credential and verify Jerry cloud execution is clear before unlocking the local stop"
            setOnClickListener { beginLocalEmergencyStopRecovery() }
        }
        val localUnlockButtonParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP or Gravity.END
        ).apply {
            topMargin = (116 * resources.displayMetrics.density).toInt()
            marginEnd = (12 * resources.displayMetrics.density).toInt()
        }
        root.addView(localUnlockButton, localUnlockButtonParams)
        setContentView(root)
        webView.loadUrl("https://localhost/public/index.html")
    }

    override fun onStart() {
        super.onStart()
        if (!incomingCallReceiverRegistered) {
            val filter = IntentFilter().apply {
                addAction(JerryTwilioMessagingService.ACTION_INCOMING_CALL)
                addAction(JerryTwilioMessagingService.ACTION_INCOMING_CALL_CANCELLED)
            }
            androidx.core.content.ContextCompat.registerReceiver(
                this, incomingCallReceiver, filter, androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED
            )
            incomingCallReceiverRegistered = true
        }
        dispatchPendingIncomingCall()
    }

    override fun onStop() {
        if (incomingCallReceiverRegistered) {
            unregisterReceiver(incomingCallReceiver)
            incomingCallReceiverRegistered = false
        }
        super.onStop()
    }

    override fun onDestroy() {
        try { activeVoiceCall?.disconnect() } catch (_: Exception) { }
        activeVoiceCall = null
        pendingAudioPermission?.deny()
        pendingAudioPermission = null
        pendingNotificationPermissionReply = null
        pendingNotificationPermissionRequestId = null
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
