package com.projectjerry.android.security

/**
 * Local emergency-stop latch. This controller has no network, AI, or cloud dependency.
 * Every native dispatch path must call requireExecutionAllowed() before starting work.
 */
enum class EmergencyStopStatus { RUNNING, STOPPED, LOCKED }

data class EmergencyStopSnapshot(
    val status: EmergencyStopStatus,
    val sequence: Long,
    val changedAtEpochMillis: Long,
    val reason: String?
) {
    val blocksExecution: Boolean
        get() = status != EmergencyStopStatus.RUNNING
}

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

class EmergencyStopController(
    private val store: EmergencyStopStore,
    private val nowMillis: () -> Long = { System.currentTimeMillis() }
) {
    private val lock = Any()

    @Volatile
    private var current: EmergencyStopSnapshot = restoreInitialState()

    fun snapshot(): EmergencyStopSnapshot = current

    fun isBlocked(): Boolean = current.blocksExecution

    fun requireExecutionAllowed() {
        val state = current
        check(!state.blocksExecution) {
            if (state.status == EmergencyStopStatus.LOCKED) {
                "Jerry emergency-stop state cannot be verified; execution is locked."
            } else {
                "Jerry emergency stop is engaged; external execution is disabled."
            }
        }
    }

    fun engage(reason: String = "Owner activated emergency stop"): EmergencyStopSnapshot =
        synchronized(lock) {
            if (current.status == EmergencyStopStatus.STOPPED) return@synchronized current
            val timestamp = safeNow()
            val sequence = if (current.sequence == Long.MAX_VALUE) Long.MAX_VALUE else current.sequence + 1
            val normalizedReason = reason.trim().take(MAX_REASON_LENGTH)
                .ifBlank { "Owner activated emergency stop" }
            val record = EmergencyStopRecord(true, sequence, timestamp, normalizedReason)
            // Block this process before touching storage. The encrypted store writes its
            // independent durable latch first, so a later encryption failure stays stopped.
            current = EmergencyStopSnapshot(
                EmergencyStopStatus.STOPPED, sequence, timestamp, normalizedReason
            )
            persistOrLock(record)
        }

    /** Release is impossible without an explicit confirmation from the native owner UI. */
    fun release(ownerConfirmed: Boolean): EmergencyStopSnapshot = synchronized(lock) {
        require(ownerConfirmed) { "Explicit owner confirmation is required to release emergency stop." }
        releaseLocked()
    }

    /**
     * Atomically compare the exact local STOP generation and release it under the
     * same controller lock. A concurrent newer STOP therefore either wins first
     * (and makes this return null) or runs after release and re-engages STOP.
     */
    fun releaseIfSequence(
        ownerConfirmed: Boolean,
        expectedSequence: Long
    ): EmergencyStopSnapshot? = synchronized(lock) {
        require(ownerConfirmed) { "Explicit owner confirmation is required to release emergency stop." }
        if (expectedSequence !in 1 until Long.MAX_VALUE ||
            current.status != EmergencyStopStatus.STOPPED ||
            current.sequence != expectedSequence
        ) return@synchronized null
        releaseLocked()
    }

    private fun releaseLocked(): EmergencyStopSnapshot {
        check(current.status == EmergencyStopStatus.STOPPED) {
            "Jerry emergency stop is not in a releasable state."
        }
        check(current.sequence < Long.MAX_VALUE) {
            "Jerry emergency-stop generation is exhausted; owner resume is locked."
        }
        val timestamp = safeNow()
        val sequence = current.sequence + 1
        val record = EmergencyStopRecord(false, sequence, timestamp, "Owner explicitly resumed Jerry")
        return persistOrLock(record)
    }

    private fun restoreInitialState(): EmergencyStopSnapshot {
        return try {
            val record = store.read() ?: return runningSnapshot()
            if (record.sequence < 0 || record.changedAtEpochMillis < 0 ||
                record.reason.length > MAX_REASON_LENGTH
            ) {
                lockedSnapshot()
            } else {
                EmergencyStopSnapshot(
                    if (record.engaged) EmergencyStopStatus.STOPPED else EmergencyStopStatus.RUNNING,
                    record.sequence,
                    record.changedAtEpochMillis,
                    record.reason.takeIf { it.isNotBlank() }
                )
            }
        } catch (_: Exception) {
            lockedSnapshot()
        }
    }

    private fun persistOrLock(record: EmergencyStopRecord): EmergencyStopSnapshot {
        return try {
            store.write(record)
            EmergencyStopSnapshot(
                if (record.engaged) EmergencyStopStatus.STOPPED else EmergencyStopStatus.RUNNING,
                record.sequence,
                record.changedAtEpochMillis,
                record.reason
            ).also { current = it }
        } catch (error: Exception) {
            current = EmergencyStopSnapshot(
                EmergencyStopStatus.LOCKED,
                record.sequence,
                record.changedAtEpochMillis,
                "Emergency-stop persistence failed; execution remains blocked"
            )
            throw IllegalStateException(
                "Emergency-stop state could not be safely persisted; Jerry remains locked for this process.",
                error
            )
        }
    }

    private fun safeNow(): Long = nowMillis().also {
        require(it >= 0) { "Emergency-stop clock must not be negative." }
    }

    private fun runningSnapshot() = EmergencyStopSnapshot(EmergencyStopStatus.RUNNING, 0, 0, null)
    private fun lockedSnapshot() = EmergencyStopSnapshot(
        EmergencyStopStatus.LOCKED, 0, 0,
        "Emergency-stop state is unreadable; execution is locked"
    )

    companion object {
        const val MAX_REASON_LENGTH = 160
    }
}
