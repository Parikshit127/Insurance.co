import { Injectable } from '@nestjs/common';
import { Tx } from './rls-context';

/**
 * Gap-free per-facility counters. `next` runs inside the caller's transaction,
 * so a rolled-back write does not consume a number, and the row lock the
 * upsert takes serialises concurrent callers on the same (facility, key).
 */
@Injectable()
export class NumberingService {
  async next(tx: Tx, facilityId: string, key: string): Promise<number> {
    const row = await tx.numberSequence.upsert({
      where: { facilityId_key: { facilityId, key } },
      create: { facilityId, key, value: 1 },
      update: { value: { increment: 1 } },
    });
    return row.value;
  }

  /** e.g. INS-2026-000042 — the year is part of the key, so numbering restarts each January. */
  async nextReference(tx: Tx, facilityId: string, prefix: string, at = new Date()): Promise<string> {
    const year = at.getFullYear();
    const n = await this.next(tx, facilityId, `${prefix}:${year}`);
    return `${prefix}-${year}-${String(n).padStart(6, '0')}`;
  }
}
