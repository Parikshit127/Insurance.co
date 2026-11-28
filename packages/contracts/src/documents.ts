import { z } from 'zod';
import { DocumentType } from './common';

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

export const UPLOAD_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const UploadMimeType = z.enum(UPLOAD_MIME_TYPES);
export type UploadMimeType = z.infer<typeof UploadMimeType>;

export const RequestPresignInput = z.object({
  caseId:    z.string().cuid(),
  type:      DocumentType,
  filename:  z.string().min(1).max(255),
  mimeType:  UploadMimeType,
  sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES),
});
export type RequestPresignInput = z.infer<typeof RequestPresignInput>;

export const PresignResponse = z.object({
  documentId: z.string(),
  uploadUrl:  z.string().url(),
  expiresAt:  z.string().datetime(),
});
export type PresignResponse = z.infer<typeof PresignResponse>;

export const ScanState = z.enum(['PENDING', 'CLEAN', 'INFECTED', 'FAILED']);
export type ScanState = z.infer<typeof ScanState>;

export const ExtractionState = z.enum(['PENDING', 'EXTRACTED', 'NEEDS_REVIEW', 'REVIEWED', 'FAILED']);
export type ExtractionState = z.infer<typeof ExtractionState>;

export const DocumentSummary = z.object({
  id:              z.string(),
  caseId:          z.string().nullable(),
  type:            DocumentType,
  title:           z.string().nullable(),
  currentVersion:  z.number().int(),
  scanState:       ScanState,
  extractionState: ExtractionState,
  mimeType:        z.string().nullable(),
  sizeBytes:       z.number().int().nullable(),
  uploadedById:    z.string().nullable(),
  createdAt:       z.string().datetime(),
});
export type DocumentSummary = z.infer<typeof DocumentSummary>;

export const DocumentUrlResponse = z.object({
  url:       z.string().url(),
  expiresAt: z.string().datetime(),
});
export type DocumentUrlResponse = z.infer<typeof DocumentUrlResponse>;
