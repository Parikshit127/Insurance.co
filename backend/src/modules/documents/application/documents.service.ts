import { Inject, Injectable } from '@nestjs/common';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { ObjectStorageService } from '../../../infrastructure/storage/storage.service';
import { DOCUMENT_SCANNER, DocumentScanner } from '../../../infrastructure/storage/scanner';
import { CasesService } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { AuditService } from '../../audit/application/audit.service';
import { DocumentsRepository, DocumentWithCurrent } from '../infrastructure/documents.repository';
import { quarantineKey, durableKey } from '../domain/storage-keys';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import {
  RequestPresignInput,
  PresignResponse,
  DocumentSummary,
  DocumentUrlResponse,
  MAX_DOCUMENT_BYTES,
  UPLOAD_MIME_TYPES,
} from '@insurance-os/contracts';

function toSummary(d: DocumentWithCurrent): DocumentSummary {
  const current = d.versions[0];
  return {
    id: d.id,
    caseId: d.caseId,
    type: d.type,
    title: d.title,
    currentVersion: d.currentVersion,
    scanState: d.scanState,
    extractionState: d.extractionState,
    mimeType: current?.mimeType ?? null,
    sizeBytes: current?.sizeBytes ?? null,
    uploadedById: d.uploadedById,
    createdAt: d.createdAt.toISOString(),
  };
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: DocumentsRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly storage: ObjectStorageService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(DOCUMENT_SCANNER) private readonly scanner: DocumentScanner,
  ) {}

  /** Step 1: reserve the document and hand the browser a URL to upload straight to storage. */
  async presign(input: RequestPresignInput, ctx: RequestContext): Promise<PresignResponse> {
    const document = await this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findById(tx, input.caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId: input.caseId });
      const act = actingIn(ctx, found.facilityId, 'document:upload');

      return this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId: found.id,
        type: input.type,
        title: input.filename,
        uploadedById: act.userId,
      });
    });

    const upload = await this.storage.presignUpload(
      quarantineKey(document.facilityId, document.id, document.currentVersion),
      input.mimeType,
    );

    return { documentId: document.id, uploadUrl: upload.url, expiresAt: upload.expiresAt.toISOString() };
  }

  /**
   * Step 2, after the browser's upload finishes: verify what actually landed,
   * hash it, scan it, and only then move it out of quarantine and record the
   * version. What the client claimed at presign is not trusted here — size and
   * type are re-read from storage.
   *
   * INTERIM: this runs inside the request. It moves to the `documents` queue
   * (ARCHITECTURE.md §9.1) once the outbox drainer and workers exist.
   */
  async complete(documentId: string, ctx: RequestContext): Promise<DocumentSummary> {
    const { document, act } = await this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findById(tx, documentId);
      if (!found) throw new NotFoundError('DOCUMENT_NOT_FOUND', { documentId });
      return { document: found, act: actingIn(ctx, found.facilityId, 'document:upload') };
    });

    // Already completed (a retried request) — the stored result stands.
    if (document.versions.length > 0) return toSummary(document);
    if (!document.caseId) throw new ValidationError('DOCUMENT_HAS_NO_CASE', { documentId });
    const caseId = document.caseId;

    const version = document.currentVersion;
    const fromKey = quarantineKey(document.facilityId, document.id, version);

    const head = await this.storage.head(fromKey);
    if (!head) throw new ConflictError('DOCUMENT_NOT_UPLOADED', { documentId });

    const rejection =
      head.sizeBytes > MAX_DOCUMENT_BYTES ? 'DOCUMENT_TOO_LARGE'
      : head.sizeBytes === 0 ? 'DOCUMENT_EMPTY'
      : !(UPLOAD_MIME_TYPES as readonly string[]).includes(head.mimeType) ? 'DOCUMENT_TYPE_NOT_ALLOWED'
      : null;
    if (rejection) {
      await this.reject(document, act, 'FAILED', rejection);
      throw new ValidationError(rejection, { documentId, sizeBytes: head.sizeBytes, mimeType: head.mimeType });
    }

    const scan = await this.scanner.scan(fromKey);
    if (!scan.clean) {
      await this.reject(document, act, 'INFECTED', scan.detail ?? 'malware detected');
      throw new ValidationError('DOCUMENT_INFECTED', { documentId });
    }

    const sha256 = await this.storage.sha256(fromKey);
    const storageKey = durableKey({
      facilityId: document.facilityId,
      caseId,
      documentId: document.id,
      version,
      sha256,
      mimeType: head.mimeType,
    });
    await this.storage.move(fromKey, storageKey);

    const updated = await this.rls.run(act, async (tx) => {
      await this.repo.createVersion(tx, {
        facilityId: act.facilityId,
        documentId: document.id,
        version,
        storageKey,
        sha256,
        sizeBytes: head.sizeBytes,
        mimeType: head.mimeType,
        scanState: 'CLEAN',
        scanDetail: `${this.scanner.name}: ${scan.detail ?? 'clean'}`,
        uploadedById: act.userId,
      });
      const row = await this.repo.setScanState(tx, document.id, 'CLEAN');

      await this.cases.appendEvent(tx, act, caseId, {
        type: 'DOCUMENT_UPLOADED',
        payload: { documentId: document.id, documentType: document.type, title: document.title, sha256 },
      });

      await this.audit.append(tx, act, {
        action: 'UPLOAD',
        resourceType: 'Document',
        resourceId: document.id,
        caseId,
        changes: { type: document.type, version, sha256, sizeBytes: head.sizeBytes, scanner: this.scanner.name },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'Document',
        aggregateId: document.id,
        type: 'document.uploaded',
        payload: { documentId: document.id, caseId, version, documentType: document.type, mimeType: head.mimeType },
        traceId: ctx.traceId,
      });

      return row;
    });

    return toSummary(updated);
  }

  private async reject(
    document: DocumentWithCurrent,
    act: RequestContext,
    scanState: 'FAILED' | 'INFECTED',
    reason: string,
  ): Promise<void> {
    await this.storage.remove(quarantineKey(document.facilityId, document.id, document.currentVersion));
    await this.rls.run(act, async (tx) => {
      await this.repo.setScanState(tx, document.id, scanState);
      await this.audit.append(tx, act, {
        action: 'UPLOAD_REJECTED',
        resourceType: 'Document',
        resourceId: document.id,
        caseId: document.caseId ?? undefined,
        reason,
      });
    });
  }

  async listForCase(caseId: string, ctx: RequestContext): Promise<DocumentSummary[]> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.listForCase(tx, caseId);
      return rows.map(toSummary);
    });
  }

  /**
   * A 60-second link to the current version. Never a public URL, never a file
   * that has not come out of quarantine clean, and every issue is audited —
   * who looked at which clinical document is a DPDP question.
   */
  async viewUrl(documentId: string, ctx: RequestContext): Promise<DocumentUrlResponse> {
    const { document, current } = await this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findById(tx, documentId);
      if (!found) throw new NotFoundError('DOCUMENT_NOT_FOUND', { documentId });
      const scoped = actingIn(ctx, found.facilityId, 'document:read');

      const version = found.versions[0];
      if (!version || found.scanState !== 'CLEAN' || version.scanState !== 'CLEAN') {
        throw new ConflictError('DOCUMENT_NOT_AVAILABLE', { documentId, scanState: found.scanState });
      }

      await this.audit.append(tx, scoped, {
        action: 'VIEW',
        resourceType: 'Document',
        resourceId: found.id,
        caseId: found.caseId ?? undefined,
        changes: { version: found.currentVersion },
      });
      return { document: found, current: version };
    });

    const link = await this.storage.presignDownload(current.storageKey, document.title ?? undefined);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }
}
