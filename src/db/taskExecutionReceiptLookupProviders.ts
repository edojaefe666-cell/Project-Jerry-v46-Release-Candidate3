import { TaskExecutionReceiptLookupProviderRegistry } from './taskExecutionReceiptLookupProviderRegistry.ts';

/** Server composition point. Intentionally empty until a read-only adapter is reviewed and explicitly registered. */
export const taskExecutionReceiptLookupProviders=new TaskExecutionReceiptLookupProviderRegistry();
