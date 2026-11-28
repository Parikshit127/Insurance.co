import { quarantineKey, durableKey } from '../domain/storage-keys';

describe('document storage keys', () => {
  it('keeps uploads under a quarantine prefix that no durable key can share', () => {
    const q = quarantineKey('fac_1', 'doc_1', 1);
    const d = durableKey({ facilityId: 'fac_1', caseId: 'case_1', documentId: 'doc_1', version: 1, sha256: 'abc', mimeType: 'application/pdf' });
    expect(q.startsWith('quarantine/')).toBe(true);
    expect(d.startsWith('quarantine/')).toBe(false);
  });

  it('puts the facility first and the hash in the filename', () => {
    expect(
      durableKey({ facilityId: 'fac_1', caseId: 'case_1', documentId: 'doc_1', version: 2, sha256: 'abc123', mimeType: 'image/jpeg' }),
    ).toBe('fac_1/case_1/doc_1/v2/abc123.jpg');
  });

  it('falls back to .bin for a type it does not know rather than trusting a client extension', () => {
    expect(
      durableKey({ facilityId: 'f', caseId: 'c', documentId: 'd', version: 1, sha256: 'h', mimeType: 'application/x-msdownload' }),
    ).toBe('f/c/d/v1/h.bin');
  });
});
