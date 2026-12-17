import type { SignedProviderReceipt } from './taskExecutionTrustedReceipt.ts';

/** Read-only query for a provider's status of an already-dispatched execution. */
export interface TaskExecutionReceiptLookupRequest {
  executionId:string;
  idempotencyKey:string;
  action:string;
  externalReference?:string;
  signal:AbortSignal;
}

/** The provider must return its original signed receipt; unsigned status text is not evidence. */
export interface TaskExecutionReceiptLookupResult {
  receipt:SignedProviderReceipt;
  signatureHex:string;
}

export interface TaskExecutionReceiptLookupProvider {
  /** Must be read-only, must not create/replay a transaction, and must preserve provider-native request identity. */
  lookupReceipt(request:TaskExecutionReceiptLookupRequest):Promise<TaskExecutionReceiptLookupResult|null>;
}

export interface RegisteredTaskExecutionReceiptLookupProvider {
  name:string;
  actions:readonly string[];
  provider:TaskExecutionReceiptLookupProvider;
}

/**
 * Explicit allowlist for read-only provider receipt lookups. Empty by default.
 * This registry does not execute tasks, hold credentials, establish trust roots,
 * or treat an unsigned response as proof.
 */
export class TaskExecutionReceiptLookupProviderRegistry {
  private readonly providers=new Map<string,RegisteredTaskExecutionReceiptLookupProvider>();

  register(entry:RegisteredTaskExecutionReceiptLookupProvider):void {
    if(!entry || typeof entry.name!=='string' || !entry.name.trim() ||
       entry.name!==entry.name.trim() || entry.name.length>128 ||
       !entry.provider || typeof entry.provider.lookupReceipt!=='function' ||
       !Array.isArray(entry.actions) || entry.actions.length===0 ||
       entry.actions.some(action=>typeof action!=='string' || !action.trim() || action.length>128) ||
       new Set(entry.actions).size!==entry.actions.length) {
      throw new Error('Receipt lookup provider registration is invalid.');
    }
    if(this.providers.has(entry.name)) throw new Error('Receipt lookup provider is already registered.');
    this.providers.set(entry.name,Object.freeze({
      name:entry.name,actions:Object.freeze([...entry.actions]),provider:entry.provider,
    }));
  }

  resolve(name:string,action:string):TaskExecutionReceiptLookupProvider|null {
    const entry=this.providers.get(name);
    return entry && entry.actions.includes(action) ? entry.provider : null;
  }

  resolveAction(action:string):RegisteredTaskExecutionReceiptLookupProvider|null {
    const matches=[...this.providers.values()].filter(entry=>entry.actions.includes(action));
    return matches.length===1 ? matches[0] : null;
  }

  listNames():string[] { return [...this.providers.keys()].sort(); }
  listUnambiguousActions():string[] {
    const counts=new Map<string,number>();
    for(const entry of this.providers.values()) for(const action of entry.actions) counts.set(action,(counts.get(action)??0)+1);
    return [...counts].filter(([,count])=>count===1).map(([action])=>action).sort();
  }
}
