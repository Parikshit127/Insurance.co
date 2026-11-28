import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { PaymentsRepository, PaymentWithTx } from '../infrastructure/payments.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError } from '../../../common/errors/domain.error';
import { PaymentView, RecordPaymentInput } from '@insurance-os/contracts';

function toView(p: PaymentWithTx): PaymentView {
  const t = p.transactions[0];
  const received = p.receivedAmount ?? new Decimal(0);
  const short = p.expectedAmount ? p.expectedAmount.minus(received) : null;
  return {
    id: p.id,
    receivedAmount: received.toFixed(2),
    paidOn: t?.valueDate ? t.valueDate.toISOString().slice(0, 10) : null,
    utr: t?.utr?.utr ?? null,
    shortBy: short && short.gt(0) ? short.toFixed(2) : null,
  };
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: PaymentsRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async listForCase(caseId: string, ctx: RequestContext): Promise<PaymentView[]> {
    return this.rls.run(ctx, async (tx) => (await this.repo.listForCase(tx, caseId)).map(toView));
  }

  /**
   * A bank credit against an approved claim, recorded by hand. A credit below
   * the approved amount is kept as SHORT_PAID with the shortfall visible — it
   * is not rounded away, and the case is not quietly treated as settled in full.
   * No matching engine: one UTR, one case.
   */
  async record(caseId: string, input: RecordPaymentInput, ctx: RequestContext): Promise<PaymentView> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:process');
      if (found.state !== 'PAYMENT_PENDING') throw new ConflictError('CASE_NOT_AWAITING_PAYMENT', { state: found.state });
      if (await this.repo.findUtr(tx, act.facilityId, input.utr)) throw new ConflictError('UTR_ALREADY_RECORDED', { utr: input.utr });

      const amount = new Decimal(input.amount);
      const expected = found.approvedAmount ?? amount;
      const paidOn = new Date(`${input.paidOn}T00:00:00.000Z`);
      const claim = await this.repo.latestClaimId(tx, caseId);

      const utr = await this.repo.createUtr(tx, {
        facilityId: act.facilityId,
        utr: input.utr,
        amount,
        creditedAt: paidOn,
        payerIdGuess: found.payerId,
        isMatched: true,
      });
      const payment = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId,
        claimId: claim?.id,
        payerId: found.payerId,
        state: amount.lt(expected) ? 'SHORT_PAID' : 'CREDITED',
        expectedAmount: expected,
        receivedAmount: amount,
        receivedAt: new Date(),
        transactions: { create: { facilityId: act.facilityId, amount, valueDate: paidOn, utrId: utr.id } },
      });

      await this.casesRepo.update(tx, caseId, { settledAmount: amount, receivedAmount: amount });
      await this.cases.transitionInTx(tx, act, caseId, 'PAID', `Payment received, UTR ${input.utr}`, 'claim:process');

      await this.audit.append(tx, act, {
        action: 'RECORD_PAYMENT',
        resourceType: 'Payment',
        resourceId: payment.id,
        caseId,
        changes: { amount: amount.toFixed(2), utr: input.utr, paidOn: input.paidOn, expected: expected.toFixed(2) },
      });
      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'Payment',
        aggregateId: payment.id,
        type: 'payment.received',
        payload: { caseId, amount: amount.toFixed(2), utr: input.utr },
        traceId: ctx.traceId,
      });

      return toView(payment);
    });
  }
}
