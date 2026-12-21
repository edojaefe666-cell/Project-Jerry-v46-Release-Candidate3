import { readSharedExecutionControl, type SharedExecutionControl } from './executionControl.ts';
import type { GscSeoEmergencyStopController } from '../lib/gscSeoCrawlAuthorization.ts';

export interface GscSeoStopControlReader {
  read(): Promise<Pick<SharedExecutionControl,'stopped'|'epoch'>>;
}

/**
 * Bridges Jerry's durable shared STOP epoch into an AbortSignal for an active
 * public-page request. Polling observes a committed STOP even if the worker
 * process itself is otherwise busy; any epoch change aborts the request.
 */
export function createGscSeoEmergencyStopController(options: {
  readControl?: () => Promise<Pick<SharedExecutionControl,'stopped'|'epoch'>>;
  pollIntervalMs?: number;
} = {}): GscSeoEmergencyStopController {
  const read=options.readControl ?? (()=>readSharedExecutionControl());
  const poll=options.pollIntervalMs ?? 250;
  if (!Number.isSafeInteger(poll) || poll < 50 || poll > 5_000) {
    throw new Error('Emergency-stop poll interval must be between 50 and 5000 milliseconds.');
  }
  return {
    async acquire(ownerUid: string) {
      if (typeof ownerUid!=='string' || !ownerUid.trim()) {
        throw new Error('Emergency-stop controller requires an authenticated owner UID.');
      }
      const initial=await read();
      if (!Number.isSafeInteger(initial.epoch) || initial.epoch<1) {
        throw new Error('Shared emergency-stop epoch is invalid; crawl denied.');
      }
      const controller=new AbortController();
      if (initial.stopped) {
        controller.abort(new Error('Jerry shared emergency stop is engaged.'));
        return {engaged:true,signal:controller.signal,release:async()=>undefined};
      }
      let released=false;
      let checking=false;
      const timer=setInterval(async()=>{
        if (released || checking || controller.signal.aborted) return;
        checking=true;
        try {
          const current=await read();
          if (current.stopped || current.epoch!==initial.epoch) {
            controller.abort(new Error('Jerry shared emergency stop or epoch change detected.'));
          }
        } catch {
          // A failed control-plane read is fail-closed for an active request.
          controller.abort(new Error('Jerry shared emergency-stop control is unavailable.'));
        } finally {
          checking=false;
          if (controller.signal.aborted) clearInterval(timer);
        }
      },poll);
      timer.unref?.();
      return {
        engaged:false,
        signal:controller.signal,
        release:async()=>{
          if (released) return;
          released=true;
          clearInterval(timer);
        }
      };
    }
  };
}
