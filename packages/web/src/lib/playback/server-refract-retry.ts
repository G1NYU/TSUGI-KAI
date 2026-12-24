/** A transient renderer/native timeout need not lose an otherwise authorized
 * viewing. Native receipts make a replay of the exact request idempotent. */
export async function retryServerRefract<T>(request: () => Promise<T>, retryable: (error: unknown) => boolean): Promise<T> {
  try { return await request(); }
  catch (error) {
    if (!retryable(error)) throw error;
    await new Promise(resolve => setTimeout(resolve, 300));
    return request();
  }
}
