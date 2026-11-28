import { Job, UnrecoverableError } from 'bullmq';
import { RequestContext, systemContext } from '../../common/types/request-context';

export interface BaseJobData {
  facilityId?: string;
  actor?: string;
  traceId?: string;
  [key: string]: unknown;
}

export abstract class BaseProcessor<T extends BaseJobData> {
  async process(job: Job<T>): Promise<void> {
    if (!job.data.facilityId) {
      throw new UnrecoverableError('Job missing mandatory facilityId');
    }

    const ctx = systemContext(job.data.facilityId, (job.data.actor as string) ?? 'system', job.data.traceId);
    return this.handle(job, ctx);
  }

  protected abstract handle(job: Job<T>, ctx: RequestContext): Promise<void>;
}
