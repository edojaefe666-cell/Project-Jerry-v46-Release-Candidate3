export function validateSeoPublishingSiteIdentifier(value: unknown): string {
  if (typeof value !== 'string') throw new Error('A provider site/account identifier is required.');
  const site = value.trim();
  if (!site || site.length > 512 || /[\u0000-\u001f\u007f]/.test(site)) {
    throw new Error('A bounded provider site/account identifier is required.');
  }
  return site;
}

export function normalizeSeoPublishingScopes(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100 ||
      value.some(scope => typeof scope !== 'string' || !/^[a-zA-Z0-9:_./-]{1,128}$/.test(scope))) {
    throw new Error('Provider scopes must be a bounded list of valid scope identifiers.');
  }
  return [...new Set(value as string[])].sort();
}

export function validateSeoPublishingVaultReference(value: unknown): string {
  if (typeof value !== 'string') throw new Error('A secure token-vault reference is required.');
  const ref = value.trim();
  if (!/^vault:[a-zA-Z0-9/_:.@-]{8,512}$/.test(ref)) {
    throw new Error('A secure token-vault reference is required; raw provider tokens are never accepted.');
  }
  return ref;
}
