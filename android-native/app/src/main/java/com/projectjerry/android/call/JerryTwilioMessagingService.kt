package com.projectjerry.android.call

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.projectjerry.android.ui.MainActivity
import com.projectjerry.android.security.EmergencyStopController
import com.projectjerry.android.security.EmergencyStopActiveException
import com.projectjerry.android.security.AndroidKeystoreEmergencyStopStateStore
import com.twilio.voice.CallException
import com.twilio.voice.CallInvite
import com.twilio.voice.CancelledCallInvite
import com.twilio.voice.MessageListener
import com.twilio.voice.Voice

/**
 * Receives Twilio Voice FCM data. This stage only retains a pending invite and
 * notifies the owner to open Jerry; it deliberately does not answer or reject.
 */
class JerryTwilioMessagingService : FirebaseMessagingService() {
    private val emergencyStopController by lazy {
        EmergencyStopController(AndroidKeystoreEmergencyStopStateStore(applicationContext))
    }

    override fun onNewToken(token: String) {
        // A changed FCM token invalidates the prior Twilio device binding.
        // Re-registration requires a fresh owner-authenticated backend token.
        getSharedPreferences(VOICE_REGISTRATION_PREFS, MODE_PRIVATE)
            .edit().putBoolean(VOICE_REGISTRATION_STALE, true).apply()
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data.isEmpty()) return
        try {
            Voice.handleMessage(applicationContext, message.data, object : MessageListener {
                override fun onCallInvite(callInvite: CallInvite) {
                    // Atomically gate queueing and notification against a concurrent stop.
                    try {
                        emergencyStopController.withDispatchAllowed {
                            PendingJerryCallInvites.put(callInvite)
                            sendBroadcast(
                                Intent(ACTION_INCOMING_CALL).setPackage(packageName)
                                    .putExtra(EXTRA_CALL_SID, callInvite.callSid)
                            )
                            showIncomingCallNotice()
                        }
                    } catch (_: EmergencyStopActiveException) {
                        // Rejecting an invite is cleanup/risk reduction, never new work.
                        try { callInvite.reject(applicationContext) } catch (_: Exception) { }
                    }
                }

                override fun onCancelledCallInvite(
                    cancelledCallInvite: CancelledCallInvite,
                    callException: CallException?
                ) {
                    PendingJerryCallInvites.remove(cancelledCallInvite.callSid)
                    sendBroadcast(
                        Intent(ACTION_INCOMING_CALL_CANCELLED).setPackage(packageName)
                            .putExtra(EXTRA_CALL_SID, cancelledCallInvite.callSid)
                    )
                    NotificationManagerCompat.from(this@JerryTwilioMessagingService)
                        .cancel(INCOMING_CALL_NOTIFICATION_ID)
                }
            })
        } catch (_: Exception) {
            // Fail closed: malformed or unexpected pushes do not trigger call control.
        }
    }

    private fun showIncomingCallNotice() {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    INCOMING_CALL_CHANNEL_ID,
                    "Jerry incoming calls",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply { description = "Alerts for incoming calls to Jerry" }
            )
        }
        val openJerry = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            INCOMING_CALL_NOTIFICATION_ID,
            openJerry,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, INCOMING_CALL_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle("Incoming call to Jerry")
            .setContentText("Open Jerry to review the call.")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()
        try {
            NotificationManagerCompat.from(this)
                .notify(INCOMING_CALL_NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // Android 13+: notification permission may not yet have been granted.
        }
    }

    companion object {
        const val ACTION_INCOMING_CALL = "com.projectjerry.android.action.INCOMING_CALL"
        const val ACTION_INCOMING_CALL_CANCELLED = "com.projectjerry.android.action.INCOMING_CALL_CANCELLED"
        const val EXTRA_CALL_SID = "callSid"
        const val INCOMING_CALL_CHANNEL_ID = "jerry_incoming_calls"
        const val INCOMING_CALL_NOTIFICATION_ID = 72130
        const val VOICE_REGISTRATION_PREFS = "jerry_voice_registration"
        const val VOICE_REGISTRATION_STALE = "fcm_token_registration_stale"
    }
}

/**
 * Holds the SDK invite object alive until the owner accepts/rejects it, or
 * Twilio reports cancellation. Process death clears it; no serialized invite
 * or sensitive caller metadata is written to disk.
 */
object PendingJerryCallInvites {
    private val invites = LinkedHashMap<String, CallInvite>()

    @Synchronized
    fun put(invite: CallInvite) {
        invites[invite.callSid] = invite
    }

    @Synchronized
    fun current(): CallInvite? = invites.values.lastOrNull()

    @Synchronized
    fun find(callSid: String): CallInvite? = invites[callSid]

    @Synchronized
    fun remove(callSid: String) {
        invites.remove(callSid)
    }

    /** Atomically detach every pending invite so stop can reject them outside this lock. */
    @Synchronized
    fun drainAll(): List<CallInvite> {
        val pending = invites.values.toList()
        invites.clear()
        return pending
    }
}
