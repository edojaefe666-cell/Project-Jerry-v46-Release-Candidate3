package com.projectjerry.android.ui

import android.Manifest
import android.content.Intent
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.net.Uri
import android.view.Gravity
import android.util.Log
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebResourceResponse
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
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
import com.projectjerry.android.security.DeviceSigningKeyStore
import com.projectjerry.android.security.DeviceMemoryExchangeKeyStore
import com.projectjerry.android.security.EmergencyStopController
import com.projectjerry.android.security.EmergencyStopStatus
import com.projectjerry.android.security.EncryptedEmergencyStopStore
import com.projectjerry.android.security.EmergencyStopRetryPolicy
import com.projectjerry.android.security.EmergencyStopResumePolicy
import com.projectjerry.android.security.isAllowedEmergencyStopSyncRequest
import com.projectjerry.android.security.confirmsEmergencyStopServerState
import com.projectjerry.android.security.confirmsEmergencyStopServerEpoch
import com.projectjerry.android.security.matchesEmergencyStopRequestId
import com.projectjerry.android.security.confirmsEmergencyStopResumeReadback
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.URL
import java.util.UUID
import javax.net.ssl.HttpsURLConnection
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Hosts the bundled Jerry React application. Cloud API calls use the HTTPS
 * VITE_API_BASE_URL compiled into the web bundle; no API secret is stored here.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var emergencyStopButton: Button
    private val emergencyStopController by lazy {
        EmergencyStopController(EncryptedEmergencyStopStore(applicationContext))
    }
    private val credentialManager by lazy { CredentialManager.create(this) }
    private val authRequestInProgress = AtomicBoolean(false)
    private val deviceSigningKeyStore by lazy { DeviceSigningKeyStore() }
    private val deviceMemoryExchangeKeyStore by lazy { DeviceMemoryExchangeKeyStore(applicationContext) }
    private val stopSyncPreferences by lazy { getSharedPreferences("jerry_stop_sync_v1", Context.MODE_PRIVATE) }
    private var stopSyncNetworkCallback: ConnectivityManager.NetworkCallback? = null
    private var pendingResumeRequestId: String? = null
    private var activeStopSyncRequestId: String? = null
    private var activeStopSyncReason: String? = null
    // Prevent overlapping native HTTPS submissions for the same action/request within this Activity.
    private val emergencyStopSyncInFlight = ConcurrentHashMap.newKeySet<String>()
    private val stopSyncRetryHandler = Handler(Looper.getMainLooper())
    private var stopSyncRetryAttempt = 0
    private val stopSyncRetryRunnable = Runnable { dispatchPendingStopSync() }
    private var pendingAudioPermission: PermissionRequest? = null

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

    private fun beginNativeGoogleSignIn() {
        if (emergencyStopController.isBlocked()) {
            dispatchNativeAuthError()
            return
        }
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
                        if (emergencyStopController.isBlocked()) {
                            dispatchNativeAuthError()
                            return
                        }
                        val credential = result.credential
                        if (credential is CustomCredential &&
                            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                        ) {
                            try {
                                val idToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                                dispatchNativeAuthResult(idToken)
                            } catch (_: Exception) {
                                dispatchNativeAuthError()
                            }
                        } else {
                            dispatchNativeAuthError()
                        }
                    }

                    override fun onError(e: GetCredentialException) {
                        authRequestInProgress.set(false)
                        dispatchNativeAuthError()
                    }
                }
            )
        } catch (_: Exception) {
            authRequestInProgress.set(false)
            dispatchNativeAuthError()
        }
    }

    /** Reauthenticate an already signed-in Firebase Google user; never start a new Firebase session. */
    private fun beginNativeGoogleReauthentication() {
        if (emergencyStopController.isBlocked()) {
            dispatchNativeReauthError()
            return
        }
        if (isFinishing || isDestroyed || !authRequestInProgress.compareAndSet(false, true)) {
            dispatchNativeReauthError()
            return
        }

        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(true)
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
                        if (emergencyStopController.isBlocked()) {
                            dispatchNativeReauthError()
                            return
                        }
                        val credential = result.credential
                        if (credential is CustomCredential &&
                            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                        ) {
                            try {
                                val idToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                                dispatchNativeReauthResult(idToken)
                            } catch (_: Exception) {
                                dispatchNativeReauthError()
                            }
                        } else {
                            dispatchNativeReauthError()
                        }
                    }

                    override fun onError(e: GetCredentialException) {
                        authRequestInProgress.set(false)
                        dispatchNativeReauthError()
                    }
                }
            )
        } catch (_: Exception) {
            authRequestInProgress.set(false)
            dispatchNativeReauthError()
        }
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
                "emergencyStopBridgeReady" -> {
                    runOnUiThread { dispatchPendingStopSync() }
                    replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId).toString())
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
                "createInitialDeviceMemoryKey" -> {
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    emergencyStopController.requireExecutionAllowed()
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
                                emergencyStopController.requireExecutionAllowed()
                                val created = deviceMemoryExchangeKeyStore.createInitialMemoryDataKey(
                                    ownerUid, deviceId, keyVersion
                                )
                                emergencyStopController.requireExecutionAllowed()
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
                    emergencyStopController.requireExecutionAllowed()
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
                                emergencyStopController.requireExecutionAllowed()
                                val envelope = deviceMemoryExchangeKeyStore.wrapInstalledMemoryKeyForDevice(
                                    ownerUid, senderDeviceId, recipientDeviceId, keyVersion, recipientKey
                                )
                                emergencyStopController.requireExecutionAllowed()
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
                    emergencyStopController.requireExecutionAllowed()
                    val envelope = message.optJSONObject("envelope")
                        ?: throw IllegalArgumentException("Memory key envelope is required.")
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val keyVersion = message.optInt("keyVersion", -1)
                    val installed = deviceMemoryExchangeKeyStore.unwrapAndStoreMemoryKey(
                        envelope.toString(), ownerUid, deviceId, keyVersion
                    )
                    emergencyStopController.requireExecutionAllowed()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("installed", installed).toString()
                    )
                    true
                }
                "encryptMemoryRecordPayload" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val result = deviceMemoryExchangeKeyStore.encryptMemoryRecordPayload(
                        message.optString("ownerUid"),
                        message.optString("deviceId"),
                        message.optInt("keyVersion", -1),
                        message.optString("recordId"),
                        message.optInt("revision", -1),
                        message.optString("plaintextJson"),
                    )
                    emergencyStopController.requireExecutionAllowed()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("iv", result.iv).put("ciphertext", result.ciphertext).toString()
                    )
                    true
                }
                "decryptMemoryRecordPayload" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val plaintext = deviceMemoryExchangeKeyStore.decryptMemoryRecordPayload(
                        message.optString("ownerUid"),
                        message.optString("deviceId"),
                        message.optInt("keyVersion", -1),
                        message.optString("recordId"),
                        message.optInt("revision", -1),
                        message.optString("iv"),
                        message.optString("ciphertext"),
                    )
                    emergencyStopController.requireExecutionAllowed()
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
                    emergencyStopController.requireExecutionAllowed()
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
                                emergencyStopController.requireExecutionAllowed()
                                val result = deviceSigningKeyStore.signApprovalChallenge(challenge.toString())
                                emergencyStopController.requireExecutionAllowed()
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
                "signDeviceMemoryRequestChallenge" -> {
                    emergencyStopController.requireExecutionAllowed()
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
                    val allowedWrite = (method == "POST" &&
                        (targetPath == "/api/memory/encrypted" || targetPath == "/api/memory/key-envelopes")) ||
                        (method == "PUT" &&
                            targetPath.matches(Regex("/api/memory/encrypted/[A-Za-z0-9_-]{16,128}")))
                    require(collectionRead || recordRead || keyEnvelopeRead || allowedWrite) {
                        "Only encrypted-memory and device key-envelope requests can be signed."
                    }
                    val signAndReply = {
                        try {
                            emergencyStopController.requireExecutionAllowed()
                            val proof = deviceSigningKeyStore.signMemoryRequestChallenge(challenge.toString())
                            emergencyStopController.requireExecutionAllowed()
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
                            .setTitle("Authorize Jerry memory change?")
                            .setMessage(
                                "Jerry is requesting to " + method + " encrypted memory.\\n\\n" +
                                    "Target: " + targetPath + "\\n\\n" +
                                    "Only approve if you initiated this memory change."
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
                "signDeviceSessionCheck" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val result = deviceSigningKeyStore.signDeviceSessionCheck(ownerUid, deviceId)
                    // Recheck immediately before releasing the signed proof to the WebView.
                    emergencyStopController.requireExecutionAllowed()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("proof", result.getJSONObject("proof"))
                            .put("proofHeader", result.getString("proofHeader"))
                            .toString()
                    )
                    true
                }
                "signDeviceRequestBodyCheck" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val result = deviceSigningKeyStore.signDeviceRequestBodyCheck(ownerUid, deviceId)
                    // Recheck immediately before returning the exact signed body to the WebView.
                    emergencyStopController.requireExecutionAllowed()
                    replyProxy.postMessage(
                        JSONObject().put("ok", true).put("requestId", requestId)
                            .put("body", result.getString("body"))
                            .put("proofHeader", result.getString("proofHeader"))
                            .toString()
                    )
                    true
                }
                "signApprovalDecisionRequest" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val approvalId = message.optString("approvalId")
                    val decision = message.optString("decision")
                    require(ownerUid.isNotBlank() && ownerUid.length <= 160) { "Owner identity is invalid." }
                    require(deviceId.matches(Regex("[A-Za-z0-9_-]{16,128}"))) { "Registered device ID is invalid." }
                    require(approvalId.matches(Regex("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))) {
                        "Approval ID is invalid."
                    }
                    require(decision == "approved" || decision == "rejected") {
                        "Approval decision must be approved or rejected."
                    }
                    val title = if (decision == "approved") "Approve this Jerry action?" else "Reject this Jerry action?"
                    val actionLabel = if (decision == "approved") "Approve action" else "Reject action"
                    AlertDialog.Builder(this)
                        .setTitle(title)
                        .setMessage(
                            "You are about to $decision approval $approvalId. " +
                                "This decision changes the owner's authorization record. Continue only if you initiated this decision."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Approval decision signing was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton(actionLabel) { dialog, _ ->
                            dialog.dismiss()
                            try {
                                emergencyStopController.requireExecutionAllowed()
                                val result = deviceSigningKeyStore.signApprovalDecisionRequest(
                                    ownerUid, deviceId, approvalId, decision,
                                )
                                // Recheck immediately before releasing the signed request.
                                emergencyStopController.requireExecutionAllowed()
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("body", result.getString("body"))
                                        .put("proofHeader", result.getString("proofHeader")).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Approval decision signing failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Approval decision signing was cancelled by the owner.").toString()
                            )
                        }
                        .show()
                    true
                }
                "signDeviceRevocation" -> {
                    emergencyStopController.requireExecutionAllowed()
                    val ownerUid = message.optString("ownerUid")
                    val deviceId = message.optString("deviceId")
                    val registrationId = message.optString("registrationId")
                    AlertDialog.Builder(this)
                        .setTitle("Revoke this Jerry device?")
                        .setMessage(
                            "This will block future device-bound requests from registration " +
                                registrationId + ". The device must be enrolled and approved again to regain access."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device revocation was cancelled.").toString()
                            )
                        }
                        .setPositiveButton("Revoke device") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                emergencyStopController.requireExecutionAllowed()
                                val result = deviceSigningKeyStore.signDeviceRevocation(ownerUid, deviceId, registrationId)
                                emergencyStopController.requireExecutionAllowed()
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId)
                                        .put("proofHeader", result.getString("proofHeader")).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Device revocation signing failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device revocation was cancelled.").toString()
                            )
                        }
                        .show()
                    true
                }
                "signDeviceApprovalChallenge" -> {
                    emergencyStopController.requireExecutionAllowed()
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
                                emergencyStopController.requireExecutionAllowed()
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
                "submitEmergencyStopSyncToken" -> {
                    val action = message.optString("action")
                    require(action == "stop" || action == "resume") { "Emergency-stop sync action is invalid." }
                    val token = message.optString("idToken")
                    val tokenParts = token.split('.')
                    require(token.length in 100..8192 && tokenParts.size == 3 &&
                        tokenParts.all { it.matches(Regex("[A-Za-z0-9_-]+")) }) {
                        "A valid Firebase ID token is required for owner-authenticated stop synchronization."
                    }
                    if (action == "stop") {
                        require(emergencyStopController.isBlocked() && requestId == activeStopSyncRequestId) {
                            "No matching native stop-sync request is pending."
                        }
                    } else {
                        require(emergencyStopController.snapshot().status == EmergencyStopStatus.STOPPED &&
                            requestId == pendingResumeRequestId) {
                            "No matching owner-confirmed native resume request is pending."
                        }
                    }
                    val reason = message.optString("reason").take(1000).ifBlank {
                        if (action == "stop") "Owner activated native emergency stop" else "Owner confirmed native emergency-stop resume"
                    }
                    val syncKey = "$action:$requestId"
                    if (!emergencyStopSyncInFlight.add(syncKey)) {
                        replyProxy.postMessage(
                            JSONObject().put("ok", true).put("requestId", requestId)
                                .put("accepted", true).put("duplicate", true).toString()
                        )
                        return true
                    }
                    try {
                        Thread {
                            val serverConfirmed = postEmergencyStopToOwnerBackend(action, reason, requestId, token)
                            runOnUiThread {
                                try {
                            // The Activity may have been destroyed while the native HTTPS
                            // request was in flight. Leave durable pending markers untouched;
                            // the next Activity instance will replay STOP or recover RESUME.
                            if (isFinishing || isDestroyed) return@runOnUiThread
                            if (action == "stop") {
                                if (requestId != activeStopSyncRequestId) return@runOnUiThread
                                if (serverConfirmed) {
                                    // Keep the server STOP generation: RESUME must present
                                    // this exact epoch even after pending STOP metadata is cleared.
                                    val completionState = EmergencyStopResumePolicy.stopSyncCompletionState(
                                        stopSyncPreferences.getLong("server_shared_stop_epoch", -1L),
                                        emergencyStopController.snapshot().sequence
                                    )
                                    val cleared = completionState != null && stopSyncPreferences.edit()
                                        .clear()
                                        .putLong("server_shared_stop_epoch", completionState.serverEpoch)
                                        .putLong("server_stop_confirmed_sequence", completionState.confirmedStopSequence)
                                        .putBoolean("resume_pending", false)
                                        .commit()
                                    if (cleared) {
                                        activeStopSyncRequestId = null
                                        activeStopSyncReason = null
                                        stopSyncRetryAttempt = 0
                                        stopSyncPreferences.edit().remove("retry_attempt").commit()
                                        stopSyncRetryHandler.removeCallbacks(stopSyncRetryRunnable)
                                        dispatchNativeStopSyncComplete()
                                        refreshEmergencyStopButton()
                                        Toast.makeText(this, "Jerry's shared server stop is confirmed.", Toast.LENGTH_LONG).show()
                                    } else {
                                        scheduleStopSyncRetry()
                                        Toast.makeText(this, "Server stop is confirmed; local sync-marker cleanup will retry.", Toast.LENGTH_LONG).show()
                                    }
                                } else {
                                    scheduleStopSyncRetry()
                                    refreshEmergencyStopButton()
                                    Toast.makeText(this, "Jerry remains stopped locally; server sync is pending retry.", Toast.LENGTH_LONG).show()
                                }
                            } else {
                                if (requestId != pendingResumeRequestId) return@runOnUiThread
                                pendingResumeRequestId = null
                                if (serverConfirmed) {
                                    val capturedLocalSequence = stopSyncPreferences.getLong("resume_expected_local_sequence", -1L)
                                    try {
                                        emergencyStopController.releaseIfSequence(
                                            ownerConfirmed = true,
                                            expectedSequence = capturedLocalSequence
                                        ) ?: throw IllegalStateException(
                                            "A newer local STOP superseded this owner-confirmed RESUME."
                                        )
                                        // Do not leave the process running if durable recovery-marker cleanup fails.
                                        // On the next launch, the same marker also forces local STOP restoration.
                                        val resumeMarkerCleared = stopSyncPreferences.edit()
                                            .putBoolean("resume_pending", false)
                                            .remove("resume_expected_epoch")
                                            .remove("resume_expected_local_sequence")
                                            .commit()
                                        if (resumeMarkerCleared &&
                                            emergencyStopController.snapshot().status == EmergencyStopStatus.RUNNING
                                        ) {
                                            Toast.makeText(this, "Jerry resumed after server owner confirmation.", Toast.LENGTH_LONG).show()
                                        } else {
                                            if (emergencyStopController.snapshot().status == EmergencyStopStatus.RUNNING) {
                                                emergencyStopController.engage("Resume recovery-marker cleanup failed; fail-closed STOP restored")
                                            }
                                            Toast.makeText(this, "Jerry remains stopped or locked. Resume recovery could not be safely completed.", Toast.LENGTH_LONG).show()
                                            persistAndDispatchStopSync("Resume recovery-marker cleanup failed; shared STOP re-engagement required")
                                        }
                                    } catch (_: Exception) {
                                        Toast.makeText(this, "Local resume was not safely completed. Jerry remains stopped or locked; re-engaging the shared server stop.", Toast.LENGTH_LONG).show()
                                        persistAndDispatchStopSync("Local emergency-stop release failed; shared stop re-engagement required")
                                    }
                                } else {
                                    Toast.makeText(this, "Jerry remains stopped. Server resume was not confirmed; reasserting the shared STOP.", Toast.LENGTH_LONG).show()
                                    // A rejected or uncertain RESUME must never leave cloud execution
                                    // enabled while this phone remains stopped. Reassert STOP through
                                    // the normal authenticated, durable retry path.
                                    persistAndDispatchStopSync("Owner resume was not confirmed; shared STOP re-engagement required")
                                }
                                refreshEmergencyStopButton()
                            }
                                } finally {
                                    emergencyStopSyncInFlight.remove(syncKey)
                                }
                            }
                        }.start()
                    } catch (_: RuntimeException) {
                        emergencyStopSyncInFlight.remove(syncKey)
                        runOnUiThread {
                            if (action == "stop") {
                                scheduleStopSyncRetry()
                                refreshEmergencyStopButton()
                            } else if (requestId == pendingResumeRequestId) {
                                pendingResumeRequestId = null
                                Toast.makeText(this, "Resume could not be dispatched. Jerry remains stopped; shared STOP will be reconfirmed.", Toast.LENGTH_LONG).show()
                                persistAndDispatchStopSync("Native resume dispatch failed; shared STOP reconfirmation required")
                            }
                        }
                    }
                    replyProxy.postMessage(JSONObject().put("ok", true).put("requestId", requestId).put("accepted", true).toString())
                    true
                }
                "emergencyStopSyncUnavailable" -> {
                    when (message.optString("action")) {
                        "stop" -> if (requestId == activeStopSyncRequestId) scheduleStopSyncRetry()
                        "resume" -> if (requestId == pendingResumeRequestId) {
                            pendingResumeRequestId = null
                            runOnUiThread {
                                Toast.makeText(this, "Owner sign-in is required. Jerry remains stopped; shared STOP will be reconfirmed.", Toast.LENGTH_LONG).show()
                                persistAndDispatchStopSync("Owner resume could not be authenticated; shared STOP reconfirmation required")
                            }
                        }
                    }
                    true
                }
                "deleteDeviceSigningKey" -> {
                    // A trusted WebView message is not owner authorization for a
                    // destructive device-identity operation. Require native UI approval.
                    emergencyStopController.requireExecutionAllowed()
                    AlertDialog.Builder(this)
                        .setTitle("Remove this device's Jerry identity?")
                        .setMessage(
                            "This permanently deletes this device's private signing key. " +
                                "This device will need to be enrolled again before it can approve another device. " +
                                "Continue only if you initiated this action."
                        )
                        .setNegativeButton("Cancel") { dialog, _ ->
                            dialog.dismiss()
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device identity removal was cancelled by the owner.").toString()
                            )
                        }
                        .setPositiveButton("Remove key") { dialog, _ ->
                            dialog.dismiss()
                            try {
                                // Recheck the emergency stop at the point of the
                                // destructive operation, not only when showing UI.
                                emergencyStopController.requireExecutionAllowed()
                                deviceSigningKeyStore.deleteKey()
                                replyProxy.postMessage(
                                    JSONObject().put("ok", true).put("requestId", requestId).toString()
                                )
                            } catch (error: Exception) {
                                replyProxy.postMessage(
                                    JSONObject().put("ok", false).put("requestId", requestId)
                                        .put("error", error.message ?: "Device identity removal failed.").toString()
                                )
                            }
                        }
                        .setOnCancelListener {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("requestId", requestId)
                                    .put("error", "Device identity removal was cancelled by the owner.").toString()
                            )
                        }
                        .show()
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

    private fun dispatchNativeAuthResult(idToken: String) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val quotedToken = JSONObject.quote(idToken)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-auth-result',{detail:{idToken:$quotedToken}}))",
                null
            )
        }
    }

    private fun dispatchNativeAuthError() {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-auth-error',{detail:{message:'Google sign-in was cancelled or unavailable.'}}))",
                null
            )
        }
    }

    private fun dispatchNativeReauthResult(idToken: String) {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        val quotedToken = JSONObject.quote(idToken)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-reauth-result',{detail:{idToken:$quotedToken}}))",
                null
            )
        }
    }

    private fun dispatchNativeReauthError() {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('jerry-native-reauth-error',{detail:{message:'Google reauthentication was cancelled or unavailable.'}}))",
                null
            )
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        stopSyncRetryAttempt = stopSyncPreferences.getInt("retry_attempt", 0).coerceAtLeast(0)

        // A crash can occur after local release but before resume_pending is cleared.
        // Restore STOP before constructing the WebView or exposing any remote UI.
        val interruptedResume = stopSyncPreferences.getBoolean("resume_pending", false)
        if (EmergencyStopResumePolicy.shouldReengageAfterInterruptedResume(
                interruptedResume,
                emergencyStopController.snapshot().status != EmergencyStopStatus.RUNNING
            )
        ) {
            emergencyStopController.engage("Interrupted owner resume recovered at app startup")
        }
        // RESUME may already have committed on the server before the app crashed.
        // Restoring only the phone's latch would leave the shared execution gate open.
        // Persist a fresh STOP request before the WebView is created; bridge-ready replay
        // will deliver it once authenticated web content is available.
        if (EmergencyStopResumePolicy.shouldQueueServerStopAfterInterruptedResume(
                interruptedResume,
                stopSyncPreferences.getBoolean("pending_stop", false)
            )
        ) {
            persistAndDispatchStopSync("Interrupted owner resume recovered; shared server STOP must be reconfirmed")
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("localhost")
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            tag = "jerry_web_view"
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
                override fun onProgressChanged(view: WebView, newProgress: Int) {
                    Log.i("JerryWebView", "progress=$newProgress url=${view.url}")
                    super.onProgressChanged(view, newProgress)
                }

                override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean {
                    Log.w(
                        "JerryWebView",
                        "console level=${message.messageLevel()} line=${message.lineNumber()} source=${message.sourceId()} message=${message.message()}"
                    )
                    return super.onConsoleMessage(message)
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
            webViewClient = object : WebViewClientCompat() {
                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    Log.i("JerryWebView", "page-start url=$url")
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    Log.i("JerryWebView", "page-finished url=$url title=${view.title}")
                    view.postDelayed({ dispatchPendingStopSync() }, 500)
                }

                override fun onRenderProcessGone(
                    view: WebView,
                    detail: android.webkit.RenderProcessGoneDetail
                ): Boolean {
                    Log.e(
                        "JerryWebView",
                        "renderer-gone didCrash=${detail.didCrash()} priorityAtExit=${detail.rendererPriorityAtExit()}"
                    )
                    return false
                }

                override fun shouldInterceptRequest(
                    view: WebView,
                    request: android.webkit.WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url
                    val trustedLocalOrigin = uri.scheme == "https" &&
                        uri.host == "localhost" && (uri.port == -1 || uri.port == 443)
                    if (trustedLocalOrigin) {
                        val response = assetLoader.shouldInterceptRequest(uri)
                        val assetPath = uri.encodedPath ?: ""
                        if (request.isForMainFrame || assetPath.endsWith(".js") ||
                            assetPath.endsWith(".css") || assetPath.endsWith(".json")) {
                            Log.i(
                                "JerryWebView",
                                "asset-request path=$assetPath mainFrame=${request.isForMainFrame} " +
                                    "method=${request.method} response=${response != null} " +
                                    "mime=${response?.mimeType ?: "missing"} status=${response?.statusCode ?: 0}"
                            )
                        }
                        return response
                    }
                    if (emergencyStopController.isBlocked()) {
                        return WebResourceResponse(
                            "text/plain",
                            "UTF-8",
                            503,
                            "Jerry emergency stop",
                            mapOf("Cache-Control" to "no-store"),
                            ByteArrayInputStream("Jerry emergency stop is engaged.".toByteArray(Charsets.UTF_8))
                        )
                    }
                    return null
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: android.webkit.WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    val trustedLocalOrigin = uri.scheme == "https" &&
                        uri.host == "localhost" && (uri.port == -1 || uri.port == 443)
                    if (trustedLocalOrigin) return false
                    if (emergencyStopController.isBlocked()) return true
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
                            JSONObject().put("ok", false).put("error", "Native request is too large.").toString()
                        )
                        return
                    }
                    if (data == "signInWithGoogle") {
                        if (emergencyStopController.isBlocked()) {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("error", "Jerry emergency stop is engaged.").toString()
                            )
                        } else {
                            runOnUiThread { beginNativeGoogleSignIn() }
                        }
                    } else if (data == "reauthenticateWithGoogle") {
                        if (emergencyStopController.isBlocked()) {
                            replyProxy.postMessage(
                                JSONObject().put("ok", false).put("error", "Jerry emergency stop is engaged.").toString()
                            )
                        } else {
                            runOnUiThread { beginNativeGoogleReauthentication() }
                        }
                    } else {
                        handleNativeDeviceSigningMessage(data, replyProxy)
                    }
                }
            }
            )
        }

        val root = FrameLayout(this)
        root.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        emergencyStopButton = Button(this).apply {
            tag = "jerry_emergency_stop_control"
            setTextColor(Color.WHITE)
            textSize = 12f
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setOnClickListener { onEmergencyStopButtonPressed() }
        }
        val stopButtonLayout = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP or Gravity.END
        ).apply {
            val margin = dp(12)
            setMargins(margin, margin, margin, margin)
        }
        root.addView(emergencyStopButton, stopButtonLayout)
        setContentView(root)
        registerStopSyncNetworkCallback()
        refreshEmergencyStopButton()
        webView.loadUrl("https://localhost/public/index.html")
    }

    private fun registerStopSyncNetworkCallback() {
        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                val resetPersisted = stopSyncPreferences.edit().remove("retry_attempt").commit()
                if (resetPersisted) {
                    stopSyncRetryAttempt = 0
                    stopSyncRetryHandler.removeCallbacks(stopSyncRetryRunnable)
                } else {
                    Toast.makeText(this@MainActivity, "Network is available; Jerry will retry, but the saved retry counter could not be reset.", Toast.LENGTH_LONG).show()
                }
                dispatchPendingStopSync()
            }
        }
        try {
            manager.registerNetworkCallback(NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), callback)
            stopSyncNetworkCallback = callback
        } catch (_: Exception) { /* pending intent retries on the next Activity launch */ }
    }

    private fun persistAndDispatchStopSync(reason: String) {
        val requestId = UUID.randomUUID().toString()
        stopSyncRetryHandler.removeCallbacks(stopSyncRetryRunnable)
        activeStopSyncRequestId = requestId
        activeStopSyncReason = reason
        // Commit the fresh STOP marker and retry reset together so a process
        // restart cannot restore an old backoff counter for a new STOP request.
        val saved = stopSyncPreferences.edit()
            .putBoolean("pending_stop", true)
            .putString("reason", reason)
            .putString("request_id", requestId)
            .putLong("stop_sequence", emergencyStopController.snapshot().sequence)
            // Preserve an interrupted-resume marker until the shared STOP is confirmed.
            .putInt("retry_attempt", 0)
            .commit()
        if (saved) stopSyncRetryAttempt = 0
        if (saved) {
            dispatchPendingStopSync()
        } else {
            Toast.makeText(this, "Jerry is stopped locally; durable remote-sync retry could not be saved.", Toast.LENGTH_LONG).show()
            // Still make an immediate best-effort server stop even if local sync metadata storage failed.
            val quotedReason = JSONObject.quote(reason)
            val quotedId = JSONObject.quote(requestId)
            if (::webView.isInitialized) {
                webView.post {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-sync-request',{detail:{reason:$quotedReason,requestId:$quotedId}}))",
                        null
                    )
                }
            }
        }
    }

    private fun scheduleStopSyncRetry() {
        if (isFinishing || isDestroyed || !isStopSyncPending()) return
        val delayMillis = EmergencyStopRetryPolicy.delayMillis(stopSyncRetryAttempt)
        val nextAttempt = EmergencyStopRetryPolicy.nextAttempt(stopSyncRetryAttempt)
        // Keep the in-process retry moving if storage fails, but only claim
        // process-restart durability when the synchronous preference commit succeeds.
        if (stopSyncPreferences.edit().putInt("retry_attempt", nextAttempt).commit()) {
            stopSyncRetryAttempt = nextAttempt
        } else {
            stopSyncRetryAttempt = nextAttempt
            Toast.makeText(this, "Jerry remains stopped; retry timing could not be saved across an app restart.", Toast.LENGTH_LONG).show()
        }
        stopSyncRetryHandler.removeCallbacks(stopSyncRetryRunnable)
        stopSyncRetryHandler.postDelayed(stopSyncRetryRunnable, delayMillis)
    }

    private fun isStopSyncPending(): Boolean =
        activeStopSyncRequestId != null || stopSyncPreferences.getBoolean("pending_stop", false)

    private fun dispatchPendingStopSync() {
        if (!::webView.isInitialized || isFinishing || isDestroyed ||
            (!stopSyncPreferences.getBoolean("pending_stop", false) && activeStopSyncRequestId == null)) return
        val reason = stopSyncPreferences.getString("reason", null) ?: activeStopSyncReason ?: "Owner activated native emergency stop"
        var requestId = stopSyncPreferences.getString("request_id", null) ?: activeStopSyncRequestId
        if (requestId == null) {
            requestId = UUID.randomUUID().toString()
            activeStopSyncRequestId = requestId
            activeStopSyncReason = reason
            if (!stopSyncPreferences.edit().putString("request_id", requestId).commit()) {
                val fallbackReason = JSONObject.quote(reason)
                val fallbackId = JSONObject.quote(requestId)
                webView.post {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-sync-request',{detail:{reason:$fallbackReason,requestId:$fallbackId}}))",
                        null
                    )
                }
                return
            }
        }
        activeStopSyncRequestId = requestId
        activeStopSyncReason = reason
        val quoted = JSONObject.quote(reason)
        val quotedId = JSONObject.quote(requestId)
        webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-sync-request',{detail:{reason:$quoted,requestId:$quotedId}}))", null) }
    }

    private fun dispatchNativeStopSyncComplete() {
        if (!::webView.isInitialized || isFinishing || isDestroyed) return
        webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-sync-complete'))", null) }
    }

    private fun postEmergencyStopToOwnerBackend(action: String, reason: String, requestId: String, idToken: String): Boolean {
        val origin = com.projectjerry.android.BuildConfig.BACKEND_ORIGIN
        val endpoint = "$origin/api/security/emergency-stop"
        if (!isAllowedEmergencyStopSyncRequest("POST", endpoint, origin)) return false
        var connection: HttpsURLConnection? = null
        return try {
            connection = URL(endpoint).openConnection() as HttpsURLConnection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10_000
            connection.readTimeout = 15_000
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer $idToken")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")
            val body = JSONObject().put("action", action).put("reason", reason).put("requestId", requestId)
            if (action == "resume") {
                // Use the exact STOP generation captured when the owner confirmed
                // RESUME, never a newer epoch that may arrive while this worker waits.
                val expectedEpoch = stopSyncPreferences.getLong("resume_expected_epoch", -1L)
                if (expectedEpoch < 1L) return false
                body.put("expectedEpoch", expectedEpoch)
                body.put("confirmation", "RESUME_JERRY_EXECUTION")
            }
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val responseStream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = responseStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: "{}"
            if (status !in 200..299) return false
            val payload = JSONObject(responseText)
            if (!matchesEmergencyStopRequestId(requestId, payload.optString("requestId", null))) return false
            val shared = payload.optJSONObject("sharedControl") ?: return false
            val sharedStopped = if (shared.has("stopped")) shared.opt("stopped") as? Boolean else null
            val executionBlocked = if (payload.has("executionBlocked")) payload.opt("executionBlocked") as? Boolean else null
            val sharedEpoch = EmergencyStopResumePolicy.parsePositiveServerEpoch(
                if (shared.has("epoch")) shared.opt("epoch") else null
            )
            val expectedResumeEpoch = if (action == "resume") {
                stopSyncPreferences.getLong("resume_expected_epoch", -1L)
            } else null
            val confirmed = confirmsEmergencyStopServerState(action, status, sharedStopped, executionBlocked) &&
                confirmsEmergencyStopServerEpoch(action, sharedEpoch, expectedResumeEpoch)
            if (action == "stop" && confirmed) {
                val responseEpoch = sharedEpoch ?: return false
                val epochSaved = synchronized(stopSyncPreferences) {
                    val currentEpoch = stopSyncPreferences.getLong("server_shared_stop_epoch", -1L)
                    val newestEpoch = EmergencyStopResumePolicy.newestConfirmedServerEpoch(currentEpoch, responseEpoch)
                        ?: return@synchronized false
                    stopSyncPreferences.edit().putLong("server_shared_stop_epoch", newestEpoch).commit()
                }
                if (!epochSaved) return false
            }
            // A POST response is a transaction-time snapshot. A newer STOP may commit
            // before this response reaches the phone, so never release the local latch
            // for RESUME until a second authenticated GET confirms the same generation
            // is still the current shared state.
            if (action == "resume" && confirmed) {
                val expectedEpoch = expectedResumeEpoch ?: return false
                if (!confirmCurrentSharedResumeState(origin, idToken, expectedEpoch)) return false
            }
            confirmed
        } catch (_: Exception) {
            false
        } finally {
            connection?.disconnect()
        }
    }


    private fun confirmCurrentSharedResumeState(origin: String, idToken: String, expectedEpoch: Long): Boolean {
        if (expectedEpoch !in 1 until Long.MAX_VALUE - 1L) return false
        var verification: HttpsURLConnection? = null
        return try {
            val endpoint = "${origin.trimEnd('/')}/api/security/emergency-stop"
            if (!isAllowedEmergencyStopSyncRequest("GET", endpoint, origin)) return false
            verification = URL(endpoint).openConnection() as HttpsURLConnection
            verification.instanceFollowRedirects = false
            verification.connectTimeout = 10_000
            verification.readTimeout = 15_000
            verification.requestMethod = "GET"
            verification.setRequestProperty("Authorization", "Bearer $idToken")
            verification.setRequestProperty("Accept", "application/json")
            val status = verification.responseCode
            if (status !in 200..299) return false
            val responseText = verification.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            val payload = JSONObject(responseText)
            val shared = payload.optJSONObject("sharedControl") ?: return false
            val sharedStopped = if (shared.has("stopped")) shared.opt("stopped") as? Boolean else null
            val executionBlocked = if (payload.has("executionBlocked")) payload.opt("executionBlocked") as? Boolean else null
            val currentEpoch = EmergencyStopResumePolicy.parsePositiveServerEpoch(
                if (shared.has("epoch")) shared.opt("epoch") else null
            )
            confirmsEmergencyStopResumeReadback(
                status, sharedStopped, executionBlocked, currentEpoch, expectedEpoch
            )
        } catch (_: Exception) {
            false
        } finally {
            verification?.disconnect()
        }
    }

    private fun dispatchNativeResumeRequest() {
        if (!::webView.isInitialized || isFinishing || isDestroyed) {
            Toast.makeText(this, "Open Jerry while online to confirm server resume. Jerry remains stopped.", Toast.LENGTH_LONG).show()
            return
        }
        val localStopSequence = emergencyStopController.snapshot().sequence
        val confirmedStopSequence = stopSyncPreferences.getLong("server_stop_confirmed_sequence", -1L)
        val confirmedServerEpoch = EmergencyStopResumePolicy.captureConfirmedResumeEpoch(
            stopSyncPreferences.getLong("server_shared_stop_epoch", -1L)
        ) ?: -1L
        val resumePending = stopSyncPreferences.getBoolean("resume_pending", false)
        if (!EmergencyStopResumePolicy.canRequestResume(localStopSequence, confirmedStopSequence, resumePending) ||
            confirmedServerEpoch < 1L || confirmedServerEpoch == Long.MAX_VALUE
        ) {
            persistAndDispatchStopSync("Reconfirm the shared server STOP generation before owner resume")
            Toast.makeText(this, "Jerry remains stopped. The shared server STOP must be reconfirmed before resume.", Toast.LENGTH_LONG).show()
            return
        }
        // Atomically bind this owner-confirmed RESUME to the exact STOP epoch.
        // A later STOP response cannot silently broaden the owner's confirmation.
        if (!stopSyncPreferences.edit()
                .putBoolean("resume_pending", true)
                .putLong("resume_expected_epoch", confirmedServerEpoch)
                .putLong("resume_expected_local_sequence", localStopSequence)
                .commit()
        ) {
            Toast.makeText(this, "Jerry remains stopped. Resume was not sent because its recovery marker could not be saved.", Toast.LENGTH_LONG).show()
            return
        }
        val requestId = UUID.randomUUID().toString()
        pendingResumeRequestId = requestId
        val quotedId = JSONObject.quote(requestId)
        webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('jerry-native-emergency-stop-resume-request',{detail:{requestId:$quotedId}}))", null) }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    /** Native owner control remains available even when the web UI or network is unavailable. */
    private fun onEmergencyStopButtonPressed() {
        when (emergencyStopController.snapshot().status) {
            EmergencyStopStatus.RUNNING -> {
                try {
                    emergencyStopController.engage("Owner pressed the native STOP JERRY control")
                    Toast.makeText(this, "Jerry stopped locally. Server synchronization is pending.", Toast.LENGTH_LONG).show()
                } catch (_: Exception) {
                    Toast.makeText(this, "Jerry is locked. Stop persistence could not be verified; server stop will still be attempted.", Toast.LENGTH_LONG).show()
                } finally {
                    persistAndDispatchStopSync("Owner pressed the native STOP JERRY control")
                    webView.stopLoading()
                    refreshEmergencyStopButton()
                }
            }
            EmergencyStopStatus.STOPPED -> {
                if (stopSyncPreferences.getBoolean("resume_pending", false) || pendingResumeRequestId != null) {
                    AlertDialog.Builder(this)
                        .setTitle("Resume confirmation pending")
                        .setMessage("Jerry remains stopped while the owner-confirmed server response is checked. Do not submit another Resume request.")
                        .setPositiveButton("Keep stopped", null)
                        .show()
                    return
                }
                if (isStopSyncPending()) {
                    AlertDialog.Builder(this)
                        .setTitle("Server stop still syncing")
                        .setMessage("Jerry is stopped on this phone. The shared server stop has not yet been confirmed. Keep Jerry stopped until synchronization succeeds.")
                        .setPositiveButton("Keep stopped", null)
                        .show()
                    return
                }
                AlertDialog.Builder(this)
                    .setTitle("Resume Jerry?")
                    .setMessage("The emergency stop is active. Resume only if you are the owner and intend to re-enable Jerry's app connections and actions.")
                    .setNegativeButton("Keep stopped") { dialog, _ -> dialog.dismiss() }
                    .setPositiveButton("Resume Jerry") { dialog, _ ->
                        dialog.dismiss()
                        try {
                            dispatchNativeResumeRequest()
                            Toast.makeText(this, "Requesting authenticated server resume. Jerry remains stopped until confirmed.", Toast.LENGTH_LONG).show()
                        } catch (_: Exception) {
                            Toast.makeText(this, "Jerry remains locked. Stop state could not be safely released.", Toast.LENGTH_LONG).show()
                        }
                        refreshEmergencyStopButton()
                    }
                    .show()
            }
            EmergencyStopStatus.LOCKED -> {
                AlertDialog.Builder(this)
                    .setTitle("Jerry is locked")
                    .setMessage("The emergency-stop state cannot be verified. All app-originated remote requests remain blocked. Do not clear app data or reinstall until the owner recovery procedure is completed.")
                    .setPositiveButton("Close", null)
                    .show()
            }
        }
    }

    private fun refreshEmergencyStopButton() {
        if (!::emergencyStopButton.isInitialized) return
        when (emergencyStopController.snapshot().status) {
            EmergencyStopStatus.RUNNING -> {
                emergencyStopButton.text = "STOP JERRY"
                emergencyStopButton.setBackgroundColor(Color.rgb(176, 0, 32))
                emergencyStopButton.isEnabled = true
                emergencyStopButton.contentDescription = "Engage Jerry emergency stop"
            }
            EmergencyStopStatus.STOPPED -> {
                val resumePending = stopSyncPreferences.getBoolean("resume_pending", false) ||
                    pendingResumeRequestId != null
                val syncPending = isStopSyncPending()
                emergencyStopButton.text = when {
                    resumePending -> "RESUME PENDING • STOPPED"
                    syncPending -> "STOPPED • SYNCING"
                    else -> "JERRY STOPPED"
                }
                emergencyStopButton.setBackgroundColor(Color.rgb(92, 0, 16))
                emergencyStopButton.isEnabled = true
                emergencyStopButton.contentDescription = when {
                    resumePending -> "Jerry remains stopped while owner-confirmed server resume is pending."
                    syncPending -> "Jerry is stopped locally; shared server stop synchronization is pending."
                    else -> "Jerry is stopped. Tap for owner-confirmed resume."
                }
            }
            EmergencyStopStatus.LOCKED -> {
                emergencyStopButton.text = "JERRY LOCKED"
                emergencyStopButton.setBackgroundColor(Color.DKGRAY)
                emergencyStopButton.isEnabled = true
                emergencyStopButton.contentDescription = "Jerry is locked because emergency-stop state cannot be verified."
            }
        }
    }

    override fun onDestroy() {
        pendingAudioPermission?.deny()
        pendingAudioPermission = null
        stopSyncRetryHandler.removeCallbacks(stopSyncRetryRunnable)
        try {
            val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            stopSyncNetworkCallback?.let { manager.unregisterNetworkCallback(it) }
        } catch (_: Exception) { /* callback may already be unregistered */ }
        stopSyncNetworkCallback = null
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
