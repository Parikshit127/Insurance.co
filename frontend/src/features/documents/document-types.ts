import type { DocumentType, IntakeKind } from '@insurance-os/contracts';

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  PREAUTH_FORM: 'Pre-auth form',
  INSURANCE_CARD: 'Insurance card',
  ID_PROOF: 'ID proof',
  CLINICAL_NOTE: 'Doctor\u2019s notes',
  INVESTIGATION_REPORT: 'Investigation report',
  IMAGING: 'Imaging',
  PRESCRIPTION: 'Prescription',
  ESTIMATE: 'Cost estimate',
  FINAL_BILL: 'Final bill',
  INTERIM_BILL: 'Interim bill',
  DISCHARGE_SUMMARY: 'Discharge summary',
  OPERATIVE_NOTE: 'Operative note',
  PHARMACY_BILL: 'Pharmacy bill',
  IMPLANT_INVOICE: 'Implant invoice',
  IMPLANT_STICKER: 'Implant sticker',
  AUTHORISATION_LETTER: 'Insurer\u2019s approval letter',
  QUERY_LETTER: 'Insurer\u2019s query letter',
  SETTLEMENT_LETTER: 'Settlement letter',
  POLICY_DOCUMENT: 'Policy document',
  CONSENT_FORM: 'Consent form',
  PAYER_CORRESPONDENCE: 'Insurer correspondence',
  PAYMENT_ADVICE: 'Payment advice',
  OTHER: 'Other',
};

/** What a coordinator is offered, most likely first. The first entry is the default for a new file. */
export const DOCUMENT_TYPES_FOR_KIND: Record<IntakeKind, DocumentType[]> = {
  PREAUTH: ['PREAUTH_FORM', 'INSURANCE_CARD', 'ID_PROOF', 'CLINICAL_NOTE', 'INVESTIGATION_REPORT', 'ESTIMATE', 'OTHER'],
  CLAIM: [
    'FINAL_BILL', 'DISCHARGE_SUMMARY', 'INVESTIGATION_REPORT', 'IMPLANT_INVOICE', 'PHARMACY_BILL',
    'AUTHORISATION_LETTER', 'INSURANCE_CARD', 'ID_PROOF', 'OTHER',
  ],
};
