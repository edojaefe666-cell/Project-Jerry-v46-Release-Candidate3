import type { Application, RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';

export interface GscCustomerIdentityStore {
  bindVerifiedIdentity(firebaseUid: string, verifiedEmail: string): Promise<{ customerId: string; linkedAt: string }>;
  resolveCustomerId(firebaseUid: string): Promise<string | null>;
}

export interface GscCustomerOrdersRepository {
  listCustomerOrders(customerId: string): Promise<unknown[]>;
  getCustomerOrder(customerId: string, orderId: string): Promise<unknown | null>;
  acceptCustomerDelivery(orderId: string, firebaseUid: string, requestKey: string): Promise<unknown>;
  acceptCustomerTerms(orderId: string, firebaseUid: string, requestKey: string): Promise<unknown>;
  getCustomerDeliveryArtifact(customerId: string, orderId: string): Promise<{ artifactId: string; artifactVersion: number; artifactSha256: string } | null>;
}

export interface GscCustomerCommerceRouteDependencies {
  app: Pick<Application, 'get' | 'post'>;
  authenticate: RequestHandler;
  requireExecutionEnabled: RequestHandler;
  rateLimit: (key: string, limit: number, windowMs: number) => RequestHandler;
  getConfiguration: () => { ownerUid?: string; emailHmacSecret: string };
  createIdentityStore: (ownerUid: string, emailHmacSecret: string) => GscCustomerIdentityStore;
  createOrdersRepository: (ownerUid: string, emailHmacSecret: string) => GscCustomerOrdersRepository;
  retrieveDeliveryArtifact: (ownerUid: string, evidence: { artifactId: string; artifactVersion: number; artifactSha256: string }) => Promise<{ fileName: string; contentType: string; bytes: Uint8Array } | null>;
  initializeCustomerCheckout: (input: { ownerUid: string; customerId: string; firebaseUid: string; customerEmail: string; orderId: string; requestKey: string }) => Promise<{ orderId: string; checkoutUrl: string; status: 'checkout_pending'; reused: boolean }>;
}

/** Register customer identity and order endpoints with production dependencies injected. */
export function registerGscCustomerCommerceRoutes(deps: GscCustomerCommerceRouteDependencies): void {
  const { app, authenticate, rateLimit, getConfiguration, createIdentityStore, createOrdersRepository } = deps;

  app.post(
    '/api/gsc/customer/identity/claim',
    authenticate,
    rateLimit('gsc-customer-identity-claim', 5, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32) {
        res.status(503).json({ error: 'Customer identity linking is not configured.' });
        return;
      }
      const firebaseUid = req.user?.uid;
      const verifiedEmail = req.user?.email;
      if (!firebaseUid || !verifiedEmail || req.user?.email_verified !== true) {
        res.status(403).json({ error: 'A verified customer identity is required.' });
        return;
      }
      try {
        const binding = await createIdentityStore(ownerUid, emailHmacSecret).bindVerifiedIdentity(firebaseUid, verifiedEmail);
        res.status(200).json({ status: 'identity_linked', customerId: binding.customerId, linkedAt: binding.linkedAt });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/does not match exactly one registered customer/i.test(message)) {
          res.status(404).json({ error: 'No matching customer account was found.' });
          return;
        }
        if (/already bound and cannot be silently reassigned/i.test(message)) {
          res.status(409).json({ error: 'This customer identity is already linked and cannot be reassigned.' });
          return;
        }
        console.error('GSC customer identity linking failed:', error);
        res.status(503).json({ error: 'Customer identity linking is temporarily unavailable.' });
      }
    },
  );

  app.get(
    '/api/gsc/customer/orders',
    authenticate,
    rateLimit('gsc-customer-orders-read', 60, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid) {
        res.status(503).json({ error: 'Customer order access is not configured.' });
        return;
      }
      try {
        const customerId = await createIdentityStore(ownerUid, emailHmacSecret).resolveCustomerId(firebaseUid);
        if (!customerId) {
          res.status(404).json({ error: 'No linked customer account was found.' });
          return;
        }
        const orders = await createOrdersRepository(ownerUid, emailHmacSecret).listCustomerOrders(customerId);
        res.status(200).json({ orders });
      } catch (error) {
        console.error('GSC customer order list failed:', error);
        res.status(503).json({ error: 'Customer orders are temporarily unavailable.' });
      }
    },
  );

  app.get(
    '/api/gsc/customer/orders/:orderId',
    authenticate,
    rateLimit('gsc-customer-order-read', 60, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid) {
        res.status(503).json({ error: 'Customer order access is not configured.' });
        return;
      }
      if (!orderId || orderId.length > 80) {
        res.status(400).json({ error: 'A valid order ID is required.' });
        return;
      }
      try {
        const identityStore = createIdentityStore(ownerUid, emailHmacSecret);
        const customerId = await identityStore.resolveCustomerId(firebaseUid);
        if (!customerId) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        const order = await createOrdersRepository(ownerUid, emailHmacSecret).getCustomerOrder(customerId, orderId);
        if (!order) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        res.status(200).json({ order });
      } catch (error) {
        console.error('GSC customer order read failed:', error);
        res.status(503).json({ error: 'Customer order is temporarily unavailable.' });
      }
    },
  );

  app.get(
    '/api/gsc/customer/orders/:orderId/artifact',
    authenticate,
    rateLimit('gsc-customer-order-artifact-read', 10, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid) {
        res.status(503).json({ error: 'Customer artifact access is not configured.' });
        return;
      }
      if (!orderId || orderId.length > 80) {
        res.status(400).json({ error: 'A valid order ID is required.' });
        return;
      }
      try {
        const identityStore = createIdentityStore(ownerUid, emailHmacSecret);
        const customerId = await identityStore.resolveCustomerId(firebaseUid);
        if (!customerId) {
          res.status(404).json({ error: 'Artifact was not found.' });
          return;
        }
        const repository = createOrdersRepository(ownerUid, emailHmacSecret);
        const evidence = await repository.getCustomerDeliveryArtifact(customerId, orderId);
        if (!evidence) {
          res.status(404).json({ error: 'Artifact was not found.' });
          return;
        }
        if (evidence.artifactVersion !== 1 || !/^[a-f0-9]{64}$/i.test(evidence.artifactSha256)) {
          res.status(404).json({ error: 'Artifact was not found.' });
          return;
        }
        const artifact = await deps.retrieveDeliveryArtifact(ownerUid, evidence);
        if (!artifact) {
          res.status(404).json({ error: 'Artifact was not found.' });
          return;
        }
        const safeName = artifact.fileName.replace(/[\\/"\r\n\u0000-\u001f\u007f]/g, '_').slice(0, 180) || 'delivery-artifact';
        res.setHeader('Content-Type', artifact.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        res.setHeader('Content-Length', String(artifact.bytes.byteLength));
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(Buffer.from(artifact.bytes));
      } catch (error) {
        console.error('GSC customer artifact retrieval failed:', error);
        res.status(503).json({ error: 'Customer artifact is temporarily unavailable.' });
      }
    },
  );

  app.post(
    '/api/gsc/customer/orders/:orderId/checkout',
    authenticate,
    deps.requireExecutionEnabled,
    rateLimit('gsc-customer-checkout', 5, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      const customerEmail = req.user?.email?.trim().toLowerCase();
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      const requestKey = typeof req.body?.requestKey === 'string' ? req.body.requestKey.trim() : '';
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid || !customerEmail) {
        res.status(503).json({ error: 'Customer checkout is not configured.' });
        return;
      }
      if (req.user?.email_verified !== true) {
        res.status(403).json({ error: 'A verified customer email is required for checkout.' });
        return;
      }
      if (!orderId || orderId.length > 80 || requestKey.length < 8 || requestKey.length > 128) {
        res.status(400).json({ error: 'A valid order ID and checkout request key are required.' });
        return;
      }
      try {
        const customerId = await createIdentityStore(ownerUid, emailHmacSecret).resolveCustomerId(firebaseUid);
        if (!customerId) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        const checkout = await deps.initializeCustomerCheckout({
          ownerUid, customerId, firebaseUid, customerEmail, orderId, requestKey,
        });
        res.status(checkout.reused ? 200 : 201).json({ checkout });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/not found|not bound to this customer/i.test(message)) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        if (/not eligible|terms|country|idempotency|already in progress|reconciliation|different payment intent|not owner-approved/i.test(message)) {
          res.status(409).json({ error: 'The order is not eligible for checkout or requires reconciliation.' });
          return;
        }
        console.error('GSC customer checkout failed:', error);
        res.status(503).json({ error: 'Customer checkout could not be confirmed; check payment status before retrying.' });
      }
    },
  );

  app.post(
    '/api/gsc/customer/orders/:orderId/terms-acceptance',
    authenticate,
    rateLimit('gsc-customer-terms-acceptance', 10, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      const requestKey = typeof req.body?.requestKey === 'string' ? req.body.requestKey.trim() : '';
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid) {
        res.status(503).json({ error: 'Customer terms acceptance is not configured.' });
        return;
      }
      if (!orderId || orderId.length > 80 || requestKey.length < 8 || requestKey.length > 128) {
        res.status(400).json({ error: 'A valid order ID and terms acceptance request key are required.' });
        return;
      }
      try {
        const acceptance = await createOrdersRepository(ownerUid, emailHmacSecret).acceptCustomerTerms(orderId, firebaseUid, requestKey);
        res.status(200).json({ acceptance, checkoutAuthorized: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/not found/i.test(message)) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        if (/not eligible|already accepted|immutable offer terms artifact/i.test(message)) {
          res.status(409).json({ error: 'The order cannot accept these terms in its current state.' });
          return;
        }
        console.error('GSC customer terms acceptance failed:', error);
        res.status(503).json({ error: 'Customer terms acceptance is temporarily unavailable.' });
      }
    },
  );

  app.post(
    '/api/gsc/customer/orders/:orderId/accept',
    authenticate,
    rateLimit('gsc-customer-order-accept', 10, 15 * 60 * 1000),
    async (req: AuthRequest, res) => {
      const { ownerUid, emailHmacSecret } = getConfiguration();
      const firebaseUid = req.user?.uid;
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      const requestKey = typeof req.body?.requestKey === 'string' ? req.body.requestKey.trim() : '';
      if (!ownerUid || Buffer.byteLength(emailHmacSecret, 'utf8') < 32 || !firebaseUid) {
        res.status(503).json({ error: 'Customer acceptance is not configured.' });
        return;
      }
      if (!orderId || orderId.length > 80 || requestKey.length < 8 || requestKey.length > 128) {
        res.status(400).json({ error: 'A valid order ID and acceptance request key are required.' });
        return;
      }
      try {
        const acceptance = await createOrdersRepository(ownerUid, emailHmacSecret).acceptCustomerDelivery(orderId, firebaseUid, requestKey);
        res.status(200).json({ acceptance });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/not found/i.test(message)) {
          res.status(404).json({ error: 'Order was not found.' });
          return;
        }
        if (/delivered order|request key|immutable delivered artifact/i.test(message)) {
          res.status(409).json({ error: 'The order cannot be accepted with this request.' });
          return;
        }
        console.error('GSC customer delivery acceptance failed:', error);
        res.status(503).json({ error: 'Customer acceptance is temporarily unavailable.' });
      }
    },
  );
}
