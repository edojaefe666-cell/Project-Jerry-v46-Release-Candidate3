package com.projectjerry.android.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.net.Uri
import android.view.Gravity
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
import com.projectjerry.android.security.EmergencyStopController
import com.projectjerry.android.security.EmergencyStopStatus
import com.projectjerry.android.security.EncryptedEmergencyStopStore
import org.json.JSONObject
import java.io.ByteArrayInputStream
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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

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
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: android.webkit.WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url
                    val trustedLocalOrigin = uri.scheme == "https" &&
                        uri.host == "localhost" && (uri.port == -1 || uri.port == 443)
                    if (trustedLocalOrigin) return assetLoader.shouldInterceptRequest(uri)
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
                    if (data.length > 16 * 1024) {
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
        refreshEmergencyStopButton()
        webView.loadUrl("https://localhost/public/index.html")
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    /** Native owner control remains available even when the web UI or network is unavailable. */
    private fun onEmergencyStopButtonPressed() {
        when (emergencyStopController.snapshot().status) {
            EmergencyStopStatus.RUNNING -> {
                try {
                    emergencyStopController.engage("Owner pressed the native STOP JERRY control")
                    Toast.makeText(this, "Jerry stopped. External app requests are blocked.", Toast.LENGTH_LONG).show()
                } catch (_: Exception) {
                    Toast.makeText(this, "Jerry is locked. Stop persistence could not be verified.", Toast.LENGTH_LONG).show()
                } finally {
                    webView.stopLoading()
                    refreshEmergencyStopButton()
                }
            }
            EmergencyStopStatus.STOPPED -> {
                AlertDialog.Builder(this)
                    .setTitle("Resume Jerry?")
                    .setMessage("The emergency stop is active. Resume only if you are the owner and intend to re-enable Jerry's app connections and actions.")
                    .setNegativeButton("Keep stopped") { dialog, _ -> dialog.dismiss() }
                    .setPositiveButton("Resume Jerry") { dialog, _ ->
                        dialog.dismiss()
                        try {
                            emergencyStopController.release(ownerConfirmed = true)
                            Toast.makeText(this, "Jerry resumed by owner confirmation.", Toast.LENGTH_LONG).show()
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
                emergencyStopButton.text = "JERRY STOPPED"
                emergencyStopButton.setBackgroundColor(Color.rgb(92, 0, 16))
                emergencyStopButton.isEnabled = true
                emergencyStopButton.contentDescription = "Jerry is stopped. Tap for owner-confirmed resume."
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
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
