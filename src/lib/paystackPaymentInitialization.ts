export interface PaystackInitializationResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

/**
 * Initialize a customer payment for an existing server-created NGN order.
 * The caller must supply the order's stored amount/reference and an email
 * resolved from the authenticated owner's database record.
 */
export async function initializePaystackTransaction(input: {
  amountKobo: number;
  email: string;
  reference: string;
  secretKey: string;
  fetchImpl?: typeof fetch;
}): Promise<PaystackInitializationResult> {
  if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0 ||
      typeof input.email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || input.email.length > 254 ||
      typeof input.reference !== 'string' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(input.reference) ||
      typeof input.secretKey !== 'string' || !input.secretKey.trim() ||
      input.secretKey.length > 512) {
    throw new Error('Paystack initialization requires a valid stored order and owner email.');
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.secretKey}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: 'NGN',
      reference: input.reference,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* best-effort cleanup */ }
    throw new Error(`Paystack initialization returned HTTP ${response.status}.`);
  }
  const body: any = await response.json();
  const data = body?.data;
  if (body?.status !== true || !data ||
      data.reference !== input.reference ||
      typeof data.access_code !== 'string' ||
      !/^[A-Za-z0-9_-]{8,256}$/.test(data.access_code) ||
      typeof data.authorization_url !== 'string') {
    throw new Error('Paystack returned an invalid payment initialization response.');
  }

  let authorizationUrl: URL;
  try { authorizationUrl = new URL(data.authorization_url); } catch {
    throw new Error('Paystack returned an invalid authorization URL.');
  }
  if (authorizationUrl.protocol !== 'https:' ||
      !['checkout.paystack.com', 'paystack.com'].includes(authorizationUrl.hostname) ||
      authorizationUrl.username || authorizationUrl.password) {
    throw new Error('Paystack returned an untrusted authorization URL.');
  }

  return {
    authorizationUrl: authorizationUrl.toString(),
    accessCode: data.access_code,
    reference: data.reference,
  };
}
