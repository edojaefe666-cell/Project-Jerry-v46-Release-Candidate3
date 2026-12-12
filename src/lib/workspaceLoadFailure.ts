export function describeWorkspaceLoadFailure(status: number, responseBody: string): string {
  if (status === 503 && responseBody.includes('Jerry emergency stop is engaged')) {
    return 'Emergency STOP is engaged on this device. The public readiness probe may succeed, but owner workspace requests remain blocked until STOP is safely cleared. No owner data was loaded.';
  }

  return 'The authenticated owner workspace could not be loaded. Check owner authorization and database readiness. No local demo data was substituted.';
}
