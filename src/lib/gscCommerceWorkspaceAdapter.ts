import { listGscCommerceOffers } from './gscCommerceOffersClient';
import { listGscCommerceProspects } from './gscCommerceProspectsClient';
import { listGscCommerceCustomers, listGscCommerceOrders } from './gscCommerceSalesClient';
import type { CommerceWorkspaceApi } from './commerceWorkspace';

/**
 * Production adapter for the shared Jerry commerce API.
 * Every platform shell should use this same server-backed boundary rather
 * than maintaining platform-specific customer or financial stores.
 */
export const gscCommerceWorkspaceApi: CommerceWorkspaceApi = {
  listOffers: async () => {
    const result = await listGscCommerceOffers();
    return { offers: result.offers };
  },
  listProspects: async () => {
    const result = await listGscCommerceProspects();
    return { prospects: result.prospects, outboundMessagingEnabled: false };
  },
  listCustomers: listGscCommerceCustomers,
  listOrders: listGscCommerceOrders,
};
