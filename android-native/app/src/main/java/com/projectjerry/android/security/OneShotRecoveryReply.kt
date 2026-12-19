package com.projectjerry.android.security

import java.util.concurrent.atomic.AtomicBoolean

/**
 * Ensures a native asynchronous bridge request receives at most one terminal
 * response even when confirmation, cancellation, and Activity teardown race.
 */
class OneShotRecoveryReply<T>(private val deliver: (T) -> Unit) {
    private val completed = AtomicBoolean(false)

    fun send(value: T): Boolean {
        if (!completed.compareAndSet(false, true)) return false
        runCatching { deliver(value) }
        return true
    }

    fun hasCompleted(): Boolean = completed.get()
}
