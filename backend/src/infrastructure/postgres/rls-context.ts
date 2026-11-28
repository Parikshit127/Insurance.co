import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from './prisma.service';
import { RequestContext } from '../../common/types/request-context';

export type Tx = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

@Injectable()
export class RlsContext {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs `fn` inside a transaction with tenant context set.
   * Enforces row level security at the DB boundary per §5.4.
   */
  async run<T>(ctx: RequestContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        // Set PostgreSQL session variables for RLS policies
        const facilityIdsStr = ctx.facilityIds.join(',');
        await tx.$executeRaw`SELECT set_config('app.facility_ids', ${facilityIdsStr}, true)`;
        await tx.$executeRaw`SELECT set_config('app.user_id', ${ctx.userId}, true)`;
        await tx.$executeRaw`SELECT set_config('app.role', ${ctx.primaryRole}, true)`;

        return fn(tx as unknown as Tx);
      },
      {
        timeout: 15_000,
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  /**
   * Runs `fn` with only `app.user_id` set, no facility context. Exists for the
   * one legitimate chicken-and-egg case: resolving which facilities a user is
   * scoped to in the first place (identity bootstrap), before a RequestContext
   * exists. `02_rls.sql`'s `user_role_scope` policy allows a user to always read
   * their own scope rows via `user_id = current_setting('app.user_id', true)`.
   * Not for anything else — every other query goes through `run()`.
   */
  async runAsUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
        return fn(tx as unknown as Tx);
      },
      {
        timeout: 15_000,
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }
}
