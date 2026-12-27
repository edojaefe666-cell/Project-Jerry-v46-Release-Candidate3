import type { Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { AuthRequest } from './authCore.ts';

type VerifyCustomerIdToken = (token: string, checkRevoked: boolean) => Promise<DecodedIdToken>;

/**
 * Separate customer identity boundary. This authenticates a verified Firebase
 * identity only; authorization to a customer/order must still be resolved from
 * a server-side owner-scoped identity binding before any data is returned.
 */
export const createRequireCustomerAuth = (verifyIdToken: VerifyCustomerIdToken) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (typeof header !== 'string' || !/^Bearer\\s+\\S+$/i.test(header)) {
      res.status(401).json({ error: 'Unauthorized: Missing customer token' });
      return;
    }
    try {
      const decoded = await verifyIdToken(header.replace(/^Bearer\\s+/i, ''), true);
      const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
      if (decoded.email_verified !== true || !email ||
          email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
        res.status(403).json({ error: 'A verified customer email identity is required.' });
        return;
      }
      req.user = decoded;
      next();
    } catch {
      res.status(401).json({ error: 'Unauthorized: Invalid customer token' });
    }
  };
