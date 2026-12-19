/** Resolve an ID token only if the Firebase identity is still the one that initiated the request. */
export async function getIdentityBoundIdToken(
  user: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> },
  getCurrentUid: () => string | null | undefined,
  forceRefresh = false,
): Promise<string> {
  const token = await user.getIdToken(forceRefresh);
  if (getCurrentUid() !== user.uid) {
    throw new Error('The signed-in owner changed while the identity token was being refreshed.');
  }
  return token;
}
