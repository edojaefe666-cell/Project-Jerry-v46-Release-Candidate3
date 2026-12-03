package com.projectjerry.android.security

/**
 * Device-local emergency stop. The store must be durable and authenticated.
 * Missing, malformed, or unreadable state is interpreted as STOPPED.
 *
 * This gate protects only dispatchers that explicitly call requireDispatchAllowed().
 * It is not a substitute for OS-level security or a remote/cloud kill switch.
 */
interface EmergencyStopStateStore {
    fun read(): String?
    fun write(value: String)
}

class EmergencyStopActiveException : IllegalStateException(
    "Jerry emergency stop is active; external dispatch is blocked."
)

class EmergencyStopController(
    private val store: EmergencyStopStateStore
) {
    private val lock = Any()

    fun isStopped(): Boolean = synchronized(lock) {
        try {
            store.read() != ACTIVE_MARKER
        } catch (_: Exception) {
            true
        }
    }

    /** Engage immediately and persist before returning. */
    fun engage() = synchronized(lock) {
        store.write(STOPPED_MARKER)
    }

    /**
     * Resume is intentionally a separate owner-authenticated operation.
     * AI or background callers must never be given this capability.
     */
    fun resumeAfterOwnerReauthentication(ownerReauthenticated: Boolean): Boolean =
        synchronized(lock) {
            if (!ownerReauthenticated) return@synchronized false
            store.write(ACTIVE_MARKER)
            true
        }

    /** Call both before enqueueing and immediately before executing external work. */
    fun requireDispatchAllowed() {
        if (isStopped()) throw EmergencyStopActiveException()
    }

    companion object {
        private const val ACTIVE_MARKER = "ACTIVE_V1"
        private const val STOPPED_MARKER = "STOPPED_V1"
    }
}
