import { Injectable } from '@nestjs/common';
import { Tx } from '../postgres/rls-context';
import { Prisma } from '@prisma/client';

export interface EmitOutboxEventInput {
  facilityId: string;
  aggregateType: string;
  aggregateId: string;
  type: string;
  payload: Record<string, unknown>;
  traceId?: string;
}

@Injectable()
export class OutboxService {
  async emit(tx: Tx, input: EmitOutboxEventInput): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        facilityId: input.facilityId,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        type: input.type,
        payload: input.payload as Prisma.InputJsonValue,
        traceId: input.traceId,
      },
    });
  }
}
