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
    // Shared across controller instances used by Activity and background services.
    fun isStopped(): Boolean = synchronized(PROCESS_LOCK) {
        if (processStopLatched) return@synchronized true
        readStateIsStopped()
    }

    /** Engage immediately and persist before returning. */
    fun engage() = synchronized(PROCESS_LOCK) {
        processStopLatched = true
        store.write(STOPPED_MARKER)
    }

    /**
     * Resume is intentionally a separate owner-authenticated operation.
     * AI or background callers must never be given this capability.
     */
    fun resumeAfterOwnerReauthentication(ownerReauthenticated: Boolean): Boolean =
        synchronized(PROCESS_LOCK) {
            if (!ownerReauthenticated) return@synchronized false
            store.write(ACTIVE_MARKER)
            processStopLatched = false
            true
        }

    /**
     * Hold the same lock used by engage() across the final synchronous dispatch step.
     * This closes the check-then-act race between a stop request and a dispatcher.
     * Callers must keep [action] short and must not perform network waits inside it.
     */
    fun <T> withDispatchAllowed(action: () -> T): T = synchronized(PROCESS_LOCK) {
        if (processStopLatched || readStateIsStopped()) throw EmergencyStopActiveException()
        action()
    }

    /** Call before enqueueing; use withDispatchAllowed around the final dispatch step. */
    fun requireDispatchAllowed() {
        if (isStopped()) throw EmergencyStopActiveException()
    }

    private fun readStateIsStopped(): Boolean = try {
        store.read() != ACTIVE_MARKER
    } catch (_: Exception) {
        true
    }

    companion object {
        private val PROCESS_LOCK = Any()
        @Volatile private var processStopLatched = false
        private const val ACTIVE_MARKER = "ACTIVE_V1"
        private const val STOPPED_MARKER = "STOPPED_V1"
    }
}
