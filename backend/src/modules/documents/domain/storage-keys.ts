// Pure domain — where a document's bytes live. No I/O.

const EXTENSION_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Where the browser uploads to. Nothing under this prefix is ever served. */
export function quarantineKey(facilityId: string, documentId: string, version: number): string {
  return `quarantine/${facilityId}/${documentId}/v${version}`;
}

/**
 * ARCHITECTURE.md §9.2. Facility first so a bucket policy or lifecycle rule can
 * be written per tenant; the hash in the name makes integrity checks trivial.
 */
export function durableKey(p: {
  facilityId: string;
  caseId: string;
  documentId: string;
  version: number;
  sha256: string;
  mimeType: string;
}): string {
  const ext = EXTENSION_BY_MIME[p.mimeType] ?? 'bin';
  return `${p.facilityId}/${p.caseId}/${p.documentId}/v${p.version}/${p.sha256}.${ext}`;
}
