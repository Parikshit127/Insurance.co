import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { EligibilityRepository } from '../infrastructure/eligibility.repository';
import { CasesService } from '../../cases/application/cases.service';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { NotFoundError } from '../../../common/errors/domain.error';
import { RecordEligibilityCheckInput, EligibilitySummary } from '@insurance-os/contracts';

function toSummary(row: {
  id: string;
  channel: string;
  requestedAt: Date;
  respondedAt: Date | null;
  isEligible: boolean | null;
  confidence: string | null;
  expectedCoverageMin: Decimal | null;
  expectedCoverageMax: Decimal | null;
  warnings: unknown;
}): EligibilitySummary {
  return {
    id: row.id,
    channel: row.channel as EligibilitySummary['channel'],
    requestedAt: row.requestedAt.toISOString(),
    respondedAt: row.respondedAt ? row.respondedAt.toISOString() : null,
    isEligible: row.isEligible,
    confidence: row.confidence as EligibilitySummary['confidence'],
    expectedCoverageMin: row.expectedCoverageMin ? row.expectedCoverageMin.toString() : null,
    expectedCoverageMax: row.expectedCoverageMax ? row.expectedCoverageMax.toString() : null,
    warnings: Array.isArray(row.warnings) ? (row.warnings as string[]) : [],
  };
}

@Injectable()
export class EligibilityService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: EligibilityRepository,
    private readonly outbox: OutboxService,
    private readonly cases: CasesService,
  ) {}

  async record(caseId: string, input: RecordEligibilityCheckInput, ctx: RequestContext): Promise<EligibilitySummary> {
    const created = await this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findCaseForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });

      const act = actingIn(ctx, found.facilityId, 'eligibility:create');

      const row = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId,
        channel: 'MANUAL',
        respondedAt: new Date(),
        isEligible: input.isEligible,
        confidence: input.confidence,
        expectedCoverageMin: input.expectedCoverageMin ? new Decimal(input.expectedCoverageMin) : null,
        expectedCoverageMax: input.expectedCoverageMax ? new Decimal(input.expectedCoverageMax) : null,
        warnings: input.warnings,
        rawResponse: input.notes ? { notes: input.notes } : undefined,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'EligibilityCheck',
        aggregateId: row.id,
        type: 'eligibility.recorded',
        payload: { caseId, isEligible: input.isEligible },
        traceId: ctx.traceId,
      });

      return { row, caseState: found.state };
    });

    // Separate transaction: CasesService.transition owns its own case-row lock
    // and case-event write. Not atomic with the eligibility insert above — an
    // acceptable pragmatic-MVP tradeoff (see build_approach_pragmatic_mvp memory);
    // revisit if this ever needs to be all-or-nothing.
    if (created.caseState === 'REGISTERED' && input.isEligible) {
      await this.cases.transition(caseId, { toState: 'ELIGIBILITY_VERIFIED', reason: 'Eligibility confirmed' }, ctx);
    }

    return toSummary(created.row);
  }

  async list(caseId: string, ctx: RequestContext): Promise<EligibilitySummary[]> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.listForCase(tx, caseId);
      return rows.map(toSummary);
    });
  }
}
