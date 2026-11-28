import { z } from 'zod';
import { Money, AuthDecision, SubmissionState, Channel } from './common';
import { DateOnly } from './patients';

export const PreAuthItemInput = z.object({
  code:        z.string().optional(),
  description: z.string().min(1),
  quantity:    z.coerce.number().positive().default(1),
  unitRate:    Money.optional(),
  amount:      Money,
});
export type PreAuthItemInput = z.infer<typeof PreAuthItemInput>;

export const SubmitPreAuthInput = z.object({
  caseId:          z.string().cuid(),
  requestedAmount: Money,
  items:           PreAuthItemInput.array().min(1),
  // Document linkage waits on the upload pipeline (virus scan + S3, deferred —
  // see PHASE-0-1-BUILD.md P0-19). Accepted for forward compatibility, not yet
  // persisted as PreAuthDocument rows.
  documentIds:     z.string().cuid().array().default([]),
  channel:         Channel.optional(),
});
export type SubmitPreAuthInput = z.infer<typeof SubmitPreAuthInput>;

export const PreAuthSummary = z.object({
  id:              z.string(),
  referenceNo:     z.string(),
  payerReferenceNo: z.string().nullable(),
  state:           SubmissionState,
  channel:         Channel.nullable(),
  requestedAmount: Money,
  submittedAt:     z.string().datetime().nullable(),
  acknowledgedAt:  z.string().datetime().nullable(),
  latestDecision:  AuthDecision.nullable(),
  approvedAmount:  Money.nullable(),
});
export type PreAuthSummary = z.infer<typeof PreAuthSummary>;

// ─── The pre-auth request form, filled on the hospital portal ────────────────
// Mirrors the standard cashless request form: treating doctor, clinical
// picture, admission, and the cost estimate.

export const AdmissionType = z.enum(['PLANNED', 'EMERGENCY', 'DAY_CARE']);
export type AdmissionType = z.infer<typeof AdmissionType>;

export const LINES_OF_TREATMENT = ['MEDICAL', 'SURGICAL', 'INTENSIVE_CARE', 'INVESTIGATION', 'NON_ALLOPATHIC'] as const;
export const LineOfTreatment = z.enum(LINES_OF_TREATMENT);
export type LineOfTreatment = z.infer<typeof LineOfTreatment>;

export const CHRONIC_CONDITIONS = [
  'DIABETES', 'HEART_DISEASE', 'HYPERTENSION', 'HYPERLIPIDEMIA', 'OSTEOARTHRITIS',
  'ASTHMA_COPD', 'CANCER', 'ALCOHOL_DRUG_ABUSE', 'HIV_STD',
] as const;
export const ChronicCondition = z.enum(CHRONIC_CONDITIONS);
export type ChronicCondition = z.infer<typeof ChronicCondition>;

export const ROOM_TYPES = ['GENERAL_WARD', 'SEMI_PRIVATE', 'PRIVATE', 'DELUXE', 'ICU', 'DAY_CARE'] as const;
export const RoomType = z.enum(ROOM_TYPES);
export type RoomType = z.infer<typeof RoomType>;

/** The cost heads of the estimate, in form order. Room rent is per day; the rest are totals. */
export const PREAUTH_COST_HEADS = [
  'ROOM_RENT', 'INVESTIGATIONS', 'ICU_CHARGES', 'OT_CHARGES', 'PROFESSIONAL_FEES',
  'MEDICINES_CONSUMABLES_IMPLANTS', 'OTHER_EXPENSES', 'PACKAGE_CHARGES',
] as const;
export type PreAuthCostHead = (typeof PREAUTH_COST_HEADS)[number];

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) => z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
const optDate = z.preprocess(blankToUndefined, DateOnly.optional());
const optCount = z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(50).optional());
const amount = z.preprocess((v) => (blankToUndefined(v) === undefined ? '0' : v), Money);

export const PreAuthCosts = z.object({
  roomRentPerDay:               amount,
  investigations:               amount,
  icuCharges:                   amount,
  otCharges:                    amount,
  professionalFees:             amount,
  medicinesConsumablesImplants: amount,
  otherExpenses:                amount,
  packageCharges:               amount,
});
export type PreAuthCosts = z.infer<typeof PreAuthCosts>;

export const PreAuthFormInput = z
  .object({
    /** Which of the patient's insurance records this request is made under. */
    insuranceId: z.string().cuid(),

    doctorName:           text(200),
    doctorRegistrationNo: optText(60),
    doctorContact:        optText(20),

    presentingComplaints:  text(2000),
    clinicalFindings:      optText(2000),
    ailmentDurationDays:   z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(36500).optional()),
    firstConsultationDate: optDate,
    pastHistory:           optText(2000),
    provisionalDiagnosis:  text(500),
    icd10Code:             optText(20),
    lineOfTreatment:       LineOfTreatment.array().min(1, 'choose at least one'),
    treatmentDetails:      optText(2000),
    surgeryName:           optText(300),
    icd10PcsCode:          optText(20),

    isInjury:          z.boolean().default(false),
    injuryCause:       optText(500),
    injuryDate:        optDate,
    isRoadAccident:    z.boolean().default(false),
    reportedToPolice:  z.boolean().default(false),
    firNumber:         optText(60),
    substanceInvolved: z.boolean().default(false),

    isMaternity:          z.boolean().default(false),
    gravida:              optCount,
    para:                 optCount,
    living:               optCount,
    abortion:             optCount,
    expectedDeliveryDate: optDate,

    admissionAt:       z.string().datetime({ offset: true }),
    admissionType:     AdmissionType,
    ipNumber:          optText(40),
    chronicConditions: ChronicCondition.array().default([]),
    expectedStayDays:  z.coerce.number().int().min(1).max(365),
    icuDays:           z.coerce.number().int().min(0).max(365).default(0),
    roomType:          RoomType,

    costs: PreAuthCosts,

    patientDeclarationSigned: z.literal(true, { errorMap: () => ({ message: 'the patient or attendant must sign the declaration' }) }),
    doctorDeclarationSigned:  z.literal(true, { errorMap: () => ({ message: 'the treating doctor must sign the declaration' }) }),
  })
  .superRefine((f, ctx) => {
    if (f.icuDays > f.expectedStayDays) {
      ctx.addIssue({ code: 'custom', path: ['icuDays'], message: 'ICU days cannot exceed the expected stay' });
    }
    if (f.lineOfTreatment.includes('SURGICAL') && !f.surgeryName) {
      ctx.addIssue({ code: 'custom', path: ['surgeryName'], message: 'name the surgery for a surgical line of treatment' });
    }
    if (f.isInjury && !f.injuryCause) {
      ctx.addIssue({ code: 'custom', path: ['injuryCause'], message: 'say how the injury occurred' });
    }
    if (f.reportedToPolice && !f.firNumber) {
      ctx.addIssue({ code: 'custom', path: ['firNumber'], message: 'enter the FIR number' });
    }
  });
export type PreAuthFormInput = z.infer<typeof PreAuthFormInput>;

export const PreAuthItemView = z.object({
  code:        z.string().nullable(),
  description: z.string(),
  quantity:    z.string(),
  unitRate:    Money.nullable(),
  amount:      Money,
});
export type PreAuthItemView = z.infer<typeof PreAuthItemView>;

export const PreAuthResponseView = z.object({
  id:             z.string(),
  decision:       AuthDecision,
  approvedAmount: Money.nullable(),
  remarks:        z.string().nullable(),
  receivedAt:     z.string().datetime(),
});
export type PreAuthResponseView = z.infer<typeof PreAuthResponseView>;

/** The stored form: the input minus what lives elsewhere (insurance, costs), dates as strings. */
export const PreAuthFormView = z.object({
  doctorName: z.string(), doctorRegistrationNo: z.string().nullable(), doctorContact: z.string().nullable(),
  presentingComplaints: z.string(), clinicalFindings: z.string().nullable(), ailmentDurationDays: z.number().nullable(),
  firstConsultationDate: z.string().nullable(), pastHistory: z.string().nullable(), provisionalDiagnosis: z.string(),
  icd10Code: z.string().nullable(), lineOfTreatment: z.string().array(), treatmentDetails: z.string().nullable(),
  surgeryName: z.string().nullable(), icd10PcsCode: z.string().nullable(),
  isInjury: z.boolean(), injuryCause: z.string().nullable(), injuryDate: z.string().nullable(), isRoadAccident: z.boolean(),
  reportedToPolice: z.boolean(), firNumber: z.string().nullable(), substanceInvolved: z.boolean(),
  isMaternity: z.boolean(), gravida: z.number().nullable(), para: z.number().nullable(), living: z.number().nullable(),
  abortion: z.number().nullable(), expectedDeliveryDate: z.string().nullable(),
  admissionAt: z.string().datetime(), admissionType: z.string(), ipNumber: z.string().nullable(),
  chronicConditions: z.string().array(), expectedStayDays: z.number(), icuDays: z.number(), roomType: z.string(),
  patientDeclarationSigned: z.boolean(), doctorDeclarationSigned: z.boolean(),
});
export type PreAuthFormView = z.infer<typeof PreAuthFormView>;

export const PreAuthDetail = PreAuthSummary.extend({
  createdAt: z.string().datetime(),
  form:      PreAuthFormView.nullable(),
  items:     PreAuthItemView.array(),
  responses: PreAuthResponseView.array(),
});
export type PreAuthDetail = z.infer<typeof PreAuthDetail>;

export const MarkPreAuthSubmittedInput = z.object({
  channel:          Channel.default('MANUAL'),
  payerReferenceNo: optText(80),
});
export type MarkPreAuthSubmittedInput = z.infer<typeof MarkPreAuthSubmittedInput>;

export const RecordPreAuthResponseInput = z
  .object({
    decision:         z.enum(['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED']),
    approvedAmount:   z.preprocess(blankToUndefined, Money.optional()),
    payerReferenceNo: optText(80),
    remarks:          optText(2000),
  })
  .superRefine((r, ctx) => {
    if (r.decision !== 'REJECTED' && !r.approvedAmount) {
      ctx.addIssue({ code: 'custom', path: ['approvedAmount'], message: 'enter the approved amount' });
    }
    if (r.decision === 'REJECTED' && !r.remarks) {
      ctx.addIssue({ code: 'custom', path: ['remarks'], message: 'record the reason for the rejection' });
    }
  });
export type RecordPreAuthResponseInput = z.infer<typeof RecordPreAuthResponseInput>;
