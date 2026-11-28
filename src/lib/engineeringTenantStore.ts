import { createHash } from 'node:crypto';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';

export interface EngineeringTenantStoreOptions {
  workspaceRoot: string;
  dataRoot: string;
}

/**
 * Creates one durable SQLite control plane and workspace root per authenticated
 * owner. Owner IDs are never used as filesystem path segments; only a SHA-256
 * digest is used. Deployments must mount persistent storage at these roots.
 */
export function createEngineeringTenantStore(options: EngineeringTenantStoreOptions) {
  const workspaceRoot = path.resolve(options.workspaceRoot);
  const dataRoot = path.resolve(options.dataRoot);
  const instances = new Map<string, EngineeringControlPlane>();

  return (ownerUid: string): EngineeringControlPlane => {
    if (typeof ownerUid !== 'string' || ownerUid.trim().length < 1 || ownerUid.length > 256) {
      throw new Error('A valid authenticated owner is required for engineering storage.');
    }
    const digest = createHash('sha256').update(ownerUid, 'utf8').digest('hex');
    const cached = instances.get(digest);
    if (cached) return cached;
    const ownerWorkspace = path.join(workspaceRoot, digest);
    const ownerData = path.join(dataRoot, digest);
    const controlPlane = new EngineeringControlPlane(
      path.join(ownerData, 'engineering.sqlite'),
      ownerWorkspace,
    );
    instances.set(digest, controlPlane);
    return controlPlane;
  };
}

export function defaultEngineeringTenantStore() {
  return createEngineeringTenantStore({
    workspaceRoot: process.env.JERRY_ENGINEERING_ROOT ?? path.resolve(process.cwd(), 'data/engineering-workspaces'),
    dataRoot: process.env.JERRY_ENGINEERING_DATA_ROOT ?? path.resolve(process.cwd(), 'data/engineering-control-plane'),
  });
}
