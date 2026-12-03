package com.projectjerry.android.security

/**
 * Device-local emergency stop. The store must be durable and authenticated.
 * Missing, malformed, or unreadable state is interpreted as STOPPED.
 *
 * This gate protects only dispatchers that explicitly call requireDispatchAllowed()
 * or wrap their final dispatch in withDispatchAllowed().
 */
interface EmergencyStopStateStore {
    fun read(): String?
    fun write(value: String)
}

class EmergencyStopActiveException : IllegalStateException(
    "Jerry emergency stop is active; external dispatch is blocked."
)

/**
 * Process-wide fail-safe latch shared by Activity and background service instances.
 * There is deliberately no public reset or resume operation. The only recovery
 * entry point is an internal method called by MainActivity after Android system
 * credential confirmation and a fresh authoritative cloud-state check.
 */
internal class EmergencyStopProcessLatch {
    internal val lock = Any()
    @Volatile internal var stopped = false

    companion object {
        val shared = EmergencyStopProcessLatch()
    }
}

class EmergencyStopController internal constructor(
    private val store: EmergencyStopStateStore,
    private val processLatch: EmergencyStopProcessLatch = EmergencyStopProcessLatch.shared
) {
    fun isStopped(): Boolean = synchronized(processLatch.lock) {
        processLatch.stopped || readStateIsStopped()
    }

    /** Engage immediately and latch STOPPED before attempting durable persistence. */
    fun engage() = synchronized(processLatch.lock) {
        processLatch.stopped = true
        store.write(STOPPED_MARKER)
    }

    /**
     * Hold the same lock used by engage() across the final synchronous dispatch step.
     * This closes the check-then-act race between a stop request and a dispatcher.
     * Callers must keep [action] short and must not perform network waits inside it.
     */
    fun <T> withDispatchAllowed(action: () -> T): T = synchronized(processLatch.lock) {
        if (processLatch.stopped || readStateIsStopped()) throw EmergencyStopActiveException()
        action()
    }

    /**
     * Clear the device latch only after MainActivity has independently confirmed
     * Android's system device credential and a fresh, authoritative cloud status.
     * Persist ACTIVE before clearing the process latch; persistence failure stays stopped.
     */
    internal fun activateAfterVerifiedCloudRecovery(cloudEpoch: Long) = synchronized(processLatch.lock) {
        require(cloudEpoch > 0L) { "A verified cloud execution epoch is required." }
        store.write(ACTIVE_MARKER)
        processLatch.stopped = false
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

    private companion object {
        const val ACTIVE_MARKER = "ACTIVE_V1"
        const val STOPPED_MARKER = "STOPPED_V1"
    }
}
