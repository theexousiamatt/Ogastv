import { sql } from '@payloadcms/db-postgres';
import type { Payload, PayloadRequest } from 'payload';

/** Serialize updates to the same event or YouTube source across server instances. */
export async function withBroadcastLock<T>(
  cms: Payload,
  keys: string | string[],
  operation: (req: Partial<PayloadRequest>) => Promise<T>,
): Promise<T> {
  const transactionID = await cms.db.beginTransaction();
  if (transactionID == null) throw new Error('Broadcast transaction unavailable');
  try {
    const transaction = cms.db.sessions?.[transactionID]?.db as Pick<typeof cms.db.drizzle, "execute"> | undefined;
    if (!transaction) throw new Error('Broadcast transaction unavailable');
    for (const key of [keys].flat()) {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'ogastv-broadcast:' + key}, 0))`);
    }
    const result = await operation({ transactionID });
    await cms.db.commitTransaction(transactionID);
    return result;
  } catch (error) {
    await cms.db.rollbackTransaction(transactionID);
    throw error;
  }
}
