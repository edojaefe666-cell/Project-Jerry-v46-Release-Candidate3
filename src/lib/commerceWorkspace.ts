/**
 * Platform-neutral commercial workspace contract.
 *
 * Web, Android, iOS, macOS and Windows shells should adapt their UI to this
 * shared snapshot and inject the same authenticated API operations. This
 * module deliberately owns no network, storage, credentials or financial
 * authority; the server remains authoritative.
 */
export type WorkspaceLoadState = 'ready' | 'partial' | 'unavailable';

export interface WorkspaceOffer {
  id: string;
  brand: 'personal' | 'company';
  offerType: 'digital_product' | 'software' | 'productized_service';
  salesModel: 'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping';
  title: string;
  status: 'draft' | 'pending_owner_approval' | 'approved' | 'paused';
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: string[];
  termsVersion: string;
  /** Buyer-visible offer terms are retained when the commercial API supplies them. */
  termsText?: string | null;
  ownerApprovalRef?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkspaceProspect {
  id: string;
  sourceType: 'public_web' | 'inbound' | 'referral' | 'interview' | 'partner' | 'community';
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  confidenceScore: number;
  countryCode: string;
  customerSegment: string;
  buyerProblem: string;
  stage: 'researched' | 'qualified' | 'engaged' | 'opportunity' | 'disqualified';
  contactPermissionStatus: 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';
  suppressed: boolean;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceCustomer {
  id: string;
  displayName: string;
  countryCode: string;
  createdAt: string;
}

export interface WorkspaceOrder {
  id: string;
  status: 'proposal_draft' | 'proposal_approved' | 'awaiting_payment' | 'paid' |
    'in_fulfillment' | 'delivered' | 'accepted' | 'cancelled' | 'refunded';
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  termsVersion: string;
  createdAt: string;
}

export interface CommerceWorkspaceApi {
  listOffers(): Promise<{ offers: WorkspaceOffer[] }>;
  listProspects(): Promise<{ prospects: WorkspaceProspect[]; outboundMessagingEnabled: false }>;
  listCustomers(): Promise<{ customers: WorkspaceCustomer[] }>;
  listOrders(): Promise<{ orders: WorkspaceOrder[] }>;
}

export interface CommerceWorkspaceSnapshot {
  state: WorkspaceLoadState;
  offers: WorkspaceOffer[];
  prospects: WorkspaceProspect[];
  customers: WorkspaceCustomer[];
  orders: WorkspaceOrder[];
  failedSections: Array<'offers' | 'prospects' | 'customers' | 'orders'>;
  safeguards: {
    outboundMessagingEnabled: false;
    checkoutEnabled: false;
    paymentActionsAuthorized: false;
    withdrawalsAuthorized: false;
  };
  loadedAt: string;
}

/**
 * Loads a consistent UI snapshot from the shared service boundary.
 * Individual section failures are surfaced; they are never silently
 * represented as empty customer or revenue data.
 */
export async function loadCommerceWorkspace(
  api: CommerceWorkspaceApi,
  now: () => Date = () => new Date(),
): Promise<CommerceWorkspaceSnapshot> {
  const sections = await Promise.allSettled([
    api.listOffers(),
    api.listProspects(),
    api.listCustomers(),
    api.listOrders(),
  ] as const);

  const failedSections: CommerceWorkspaceSnapshot['failedSections'] = [];
  const [offersResult, prospectsResult, customersResult, ordersResult] = sections;

  const offers = offersResult.status === 'fulfilled' && Array.isArray(offersResult.value.offers)
    ? offersResult.value.offers
    : (failedSections.push('offers'), []);
  // Fail closed if the service ever reports outbound messaging as enabled.
  // A type declaration alone cannot constrain an untrusted HTTP response.
  const prospects = prospectsResult.status === 'fulfilled' &&
    prospectsResult.value.outboundMessagingEnabled === false &&
    Array.isArray(prospectsResult.value.prospects)
    ? prospectsResult.value.prospects
    : (failedSections.push('prospects'), []);
  const customers = customersResult.status === 'fulfilled' && Array.isArray(customersResult.value.customers)
    ? customersResult.value.customers
    : (failedSections.push('customers'), []);
  const orders = ordersResult.status === 'fulfilled' && Array.isArray(ordersResult.value.orders)
    ? ordersResult.value.orders
    : (failedSections.push('orders'), []);

  const state: WorkspaceLoadState = failedSections.length === 0
    ? 'ready'
    : failedSections.length === 4 ? 'unavailable' : 'partial';

  return {
    state,
    offers,
    prospects,
    customers,
    orders,
    failedSections,
    safeguards: {
      outboundMessagingEnabled: false,
      checkoutEnabled: false,
      paymentActionsAuthorized: false,
      withdrawalsAuthorized: false,
    },
    loadedAt: now().toISOString(),
  };
}

/** A prospect can be surfaced for owner review without implying permission to contact. */
export function canQueueProspectForOwnerReview(prospect: WorkspaceProspect): boolean {
  return !prospect.suppressed && prospect.stage !== 'disqualified';
}

/** Contact requires an explicit permission state and an unsuppressed record. */
export function canContactProspect(prospect: WorkspaceProspect): boolean {
  return !prospect.suppressed &&
    (prospect.contactPermissionStatus === 'opted_in' ||
      prospect.contactPermissionStatus === 'public_business_contact');
}
