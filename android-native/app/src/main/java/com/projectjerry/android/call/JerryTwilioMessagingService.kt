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
import com.projectjerry.android.R
import com.projectjerry.android.ui.MainActivity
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
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data.isEmpty()) return
        try {
            Voice.handleMessage(applicationContext, message.data, object : MessageListener {
                override fun onCallInvite(callInvite: CallInvite) {
                    PendingJerryCallInvites.put(callInvite)
                    showIncomingCallNotice()
                }

                override fun onCancelledCallInvite(
                    cancelledCallInvite: CancelledCallInvite,
                    callException: CallException?
                ) {
                    PendingJerryCallInvites.remove(cancelledCallInvite.callSid)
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
            .setSmallIcon(R.mipmap.ic_launcher)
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
        const val INCOMING_CALL_CHANNEL_ID = "jerry_incoming_calls"
        const val INCOMING_CALL_NOTIFICATION_ID = 72130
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
    fun remove(callSid: String) {
        invites.remove(callSid)
    }

    @Synchronized
    fun clearAll() {
        invites.clear()
    }
}
