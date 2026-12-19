package com.projectjerry.android.security

/**
 * Owns the cancellation callbacks for recovery confirmations currently shown
 * by MainActivity. Teardown drains the registry before invoking callbacks so
 * callbacks may safely remove themselves while cancellation is in progress.
 */
class PendingRecoveryDialogRegistry {
    private val pending = linkedMapOf<String, () -> Unit>()

    @Synchronized
    fun contains(requestId: String): Boolean = pending.containsKey(requestId)

    @Synchronized
    fun register(requestId: String, cancel: () -> Unit): Boolean {
        if (pending.containsKey(requestId)) return false
        pending[requestId] = cancel
        return true
    }

    @Synchronized
    fun remove(requestId: String) {
        pending.remove(requestId)
    }

    fun cancelAll() {
        val cancellations = synchronized(this) {
            pending.values.toList().also { pending.clear() }
        }
        cancellations.forEach { cancel -> runCatching { cancel() } }
    }
}
