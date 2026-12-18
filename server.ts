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
  createSharedContact, listSharedContacts, setSharedContactStatus,