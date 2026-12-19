/** Convert only a caller-classified not-found response into absence; preserve all other failures. */
export async function returnNullOnNotFound<T>(
  request: () => Promise<T>,
  isNotFound: (error: unknown) => boolean,
): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}
