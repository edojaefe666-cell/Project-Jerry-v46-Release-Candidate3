package com.projectjerry.android.security

/**
 * Durable encrypted emergency-stop record used by EncryptedEmergencyStopStore.
 * The record model remains separate from the current process-wide STOP gate.
 */
data class EmergencyStopRecord(
    val engaged: Boolean,
    val sequence: Long,
    val changedAtEpochMillis: Long,
    val reason: String
)

interface EmergencyStopStore {
    fun read(): EmergencyStopRecord?
    fun write(record: EmergencyStopRecord)
}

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
 * There is deliberately no reset or resume operation. Local recovery remains
 * disabled until native code verifies a short-lived server signature bound to
 * the owner, registered device, one-time nonce, and Android Keystore proof.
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
        const val MAX_REASON_LENGTH = 160
        private const val ACTIVE_MARKER = "ACTIVE_V1"
        const val STOPPED_MARKER = "STOPPED_V1"
    }
}
