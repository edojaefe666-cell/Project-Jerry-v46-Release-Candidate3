import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { INITIAL_JERRY_STATE } from './src/lib/seedData';
import { auditSelfProgrammedCode } from './src/lib/jerryEngine';
import { runIsolatedSelfUpgradeTests } from './src/lib/isolatedSelfUpgradeRunner.ts';
import { btcToSatoshis } from './src/lib/btcUnits.ts';
import { validateIncomingBitcoinPayment } from './src/lib/bitcoinSettlement.ts';
import { resolveSettlementApprovalStatus } from './src/lib/settlementApproval.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createNeonStoragePresignedUrl } from './src/lib/neonStorageSigning.ts';
import { matchesPrivateStorageContentType } from './src/lib/privateFileValidation.ts';
import { getStorageObjectForUser, listStorageObjectsForUser, recordStorageObjectForUser } from './src/db/storageStore.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { SecurityStore } from './src/lib/securityStore.ts';
import {
  createSharedApproval, listSharedApprovals, decideSharedApproval,
  reserveSharedApproval, finalizeSharedApprovalReservation, releaseSharedApprovalReservation,
  createSharedContact, listSharedContacts, setSharedContactStatus,    requireExecutionEnabled,
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    async (req: AuthRequest, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'A non-empty file body is required.' });
          return;
        }
        const contentType = String(req.header('x-jerry-file-type') ?? '').trim().toLowerCase();
        if (!allowedStorageContentTypes.has(contentType) || !matchesPrivateStorageContentType(req.body, contentType)) {
          res.status(415).json({ error: 'The file content does not match a supported file type.' });
          return;
        }
        const objectId = randomUUID();
        const objectKey = `${storageOwnerPrefix(req.user!.uid)}${objectId}`;
        const signed = createNeonStoragePresignedUrl({
          method: 'PUT',
          bucket: storageBucket,
          objectKey,
          contentType,
          expiresInSeconds: 120,
        });
        const uploaded = await fetch(signed.url, {
          method: 'PUT',
          headers: signed.headers,
          body: new Uint8Array(req.body),
          signal: AbortSignal.timeout(20_000),
        });
        if (!uploaded.ok) {
          res.status(502).json({ error: 'Private file storage rejected the upload.' });
          return;
        }
        const metadata = await recordStorageObjectForUser(
          req.user!.uid,
          req.user!.email ?? 'owner@jerry.local',
          { id: objectId, objectKey, contentType, byteSize: req.body.length },
        );
        res.status(201).json({ ...metadata, stored: true });
      } catch {
        res.status(503).json({ error: 'Private file storage is unavailable; the upload was not confirmed.' });
      }