import { z } from 'zod';
import { Money } from './common';
import { CaseSummary, PayerRef } from './cases';

/** A calendar date with no time or zone — date of birth, discharge date. */
export const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
export type DateOnly = z.infer<typeof DateOnly>;

export const Gender = z.enum(['MALE', 'FEMALE', 'OTHER']);
export type Gender = z.infer<typeof Gender>;

export const Relationship = z.enum(['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER']);
export type Relationship = z.infer<typeof Relationship>;

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional());

export const InsuranceInput = z.object({
  payerId:       z.string().cuid(),
  policyNumber:  z.string().trim().min(2).max(60),
  memberId:      z.string().trim().min(2).max(60),
  holderName:    optionalText(200),
  relationship:  Relationship.default('SELF'),
  employeeId:    optionalText(60),
  corporateName: optionalText(200),
  sumInsured:    z.preprocess((v) => (v === '' ? undefined : v), Money.optional()),
});
export type InsuranceInput = z.infer<typeof InsuranceInput>;

export const RegisterPatientInput = z.object({
  fullName:    z.string().trim().min(2).max(200),
  gender:      Gender,
  dateOfBirth: z.preprocess((v) => (v === '' ? undefined : v), DateOnly.optional()),
  phone:       z.string().trim().regex(/^[0-9+ -]{7,15}$/, 'invalid phone number'),
  email:       z.preprocess((v) => (v === '' ? undefined : v), z.string().email().optional()),
  address:     optionalText(500),
  /** The hospital's own patient number. Generated when left blank. */
  uhid:        optionalText(40),
  insurance:   InsuranceInput,
});
export type RegisterPatientInput = z.infer<typeof RegisterPatientInput>;

export const PatientInsurance = z.object({
  id:            z.string(),            // the member row — what a pre-auth request points at
  payer:         PayerRef,
  policyNumber:  z.string(),
  memberId:      z.string(),
  holderName:    z.string().nullable(),
  relationship:  z.string().nullable(),
  employeeId:    z.string().nullable(),
  corporateName: z.string().nullable(),
  sumInsured:    Money.nullable(),
});
export type PatientInsurance = z.infer<typeof PatientInsurance>;

export const PatientListItem = z.object({
  id:           z.string(),
  uhid:         z.string(),
  fullName:     z.string(),
  gender:       z.string().nullable(),
  dateOfBirth:  DateOnly.nullable(),
  phone:        z.string().nullable(),
  payerName:    z.string().nullable(),
  policyNumber: z.string().nullable(),
  caseCount:    z.number().int(),
  createdAt:    z.string().datetime(),
});
export type PatientListItem = z.infer<typeof PatientListItem>;

export const PatientProfile = z.object({
  id:          z.string(),
  uhid:        z.string(),
  fullName:    z.string(),
  gender:      z.string().nullable(),
  dateOfBirth: DateOnly.nullable(),
  phone:       z.string().nullable(),
  email:       z.string().nullable(),
  address:     z.string().nullable(),
  createdAt:   z.string().datetime(),
  insurance:   PatientInsurance.array(),
  cases:       CaseSummary.array(),
});
export type PatientProfile = z.infer<typeof PatientProfile>;

/** Opens a case for a registered patient with no pre-auth on record — a claim raised directly. */
export const OpenClaimCaseInput = z.object({
  insuranceId: z.string().cuid(),
  mode:        z.enum(['CASHLESS', 'REIMBURSEMENT']).default('CASHLESS'),
});
export type OpenClaimCaseInput = z.infer<typeof OpenClaimCaseInput>;

export const ListPatientsQuery = z.object({
  search: z.string().trim().max(100).optional(),
});
export type ListPatientsQuery = z.infer<typeof ListPatientsQuery>;
