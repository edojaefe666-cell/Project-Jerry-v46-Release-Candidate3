import type { GscBrand, GscOfferType, GscSalesModel } from './globalSalesCommand.ts';

export type GscCommerceOfferStatus = 'draft' | 'pending_owner_approval' | 'approved' | 'paused';

export interface GscCommerceOffer {
  id: string;
  brand: GscBrand;
  offerType: GscOfferType;
  salesModel: GscSalesModel;
  title: string;
  status: GscCommerceOfferStatus;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  eligibleCountries: readonly string[];
  termsVersion: string;
  termsText: string;
  ownerApprovalRef?: string;
}

export interface VerifiedCheckoutCountry {
  countryCode: string;
  source: 'verified_provider_profile' | 'verified_billing_profile';
  verifiedAt: string;
}

/**
 * Resolves a checkout offer exclusively from the server-owned catalog.
 * Country eligibility requires a separately verified country signal; a
 * client-supplied country code or the GSC worldwide market flag is not enough.
 */
export function resolveGscCheckoutOffer(input: {
  offers: readonly GscCommerceOffer[];
  offerId: string;
  verifiedCountry: VerifiedCheckoutCountry;
  now?: number;
}): GscCommerceOffer {
  if (!input || !Array.isArray(input.offers) || !input.offerId?.trim()) {
    throw new Error('A server catalog and offer ID are required.');
  }
  const matches = input.offers.filter((offer) => offer.id === input.offerId);
  if (matches.length !== 1) throw new Error('Offer was not found or is ambiguous in the server catalog.');
  const offer = matches[0];
  if (!['personal', 'company'].includes(offer.brand) ||
      !['digital_product', 'software', 'productized_service'].includes(offer.offerType) ||
      !['direct_digital', 'affiliate', 'reseller', 'dropshipping'].includes(offer.salesModel)) {
    throw new Error('Offer brand, type or sales model is unsupported.');
  }
  if (offer.status !== 'approved' || !offer.ownerApprovalRef?.trim() || offer.ownerApprovalRef.length > 256) {
    throw new Error('Offer is not owner-approved for checkout.');
  }
  if (!offer.title?.trim() || !offer.termsVersion?.trim() ||
      typeof offer.termsText !== 'string' || offer.termsText.trim().length < 20 || offer.termsText.trim().length > 20000) {
    throw new Error('Offer title, version and readable buyer-facing terms are required.');
  }
  if (!/^[1-9][0-9]*$/.test(offer.amountMinorUnits) ||
      !Number.isSafeInteger(Number(offer.amountMinorUnits))) {
    throw new Error('Catalog price must be a positive safe integer in minor currency units.');
  }
  if (offer.currency !== 'USD' && offer.currency !== 'NGN') {
    throw new Error('Only explicitly supported USD or NGN offers can be checked out.');
  }
  if (!Array.isArray(offer.eligibleCountries) || offer.eligibleCountries.length === 0 ||
      offer.eligibleCountries.some((country: string) => !/^[A-Z]{2}$/.test(country)) ||
      new Set(offer.eligibleCountries).size !== offer.eligibleCountries.length) {
    throw new Error('Offer must have a valid, explicit country eligibility allowlist.');
  }
  const country = input.verifiedCountry;
  if (!country || !/^[A-Z]{2}$/.test(country.countryCode) ||
      !['verified_provider_profile', 'verified_billing_profile'].includes(country.source)) {
    throw new Error('A verified customer country is required; client-declared location is insufficient.');
  }
  const now = input.now ?? Date.now();
  const verifiedAt = Date.parse(country.verifiedAt);
  if (!Number.isFinite(now) || !Number.isFinite(verifiedAt) ||
      verifiedAt > now || now - verifiedAt > 30 * 24 * 60 * 60 * 1000) {
    throw new Error('Verified customer country evidence is missing, future-dated or stale.');
  }
  if (!offer.eligibleCountries.includes(country.countryCode)) {
    throw new Error('Offer is not enabled for the verified customer country.');
  }
  return Object.freeze({ ...offer, eligibleCountries: [...offer.eligibleCountries] });
}
