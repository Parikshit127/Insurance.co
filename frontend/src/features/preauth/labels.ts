export const LINE_OF_TREATMENT_LABEL: Record<string, string> = {
  MEDICAL: 'Medical management',
  SURGICAL: 'Surgical management',
  INTENSIVE_CARE: 'Intensive care',
  INVESTIGATION: 'Investigation',
  NON_ALLOPATHIC: 'Non-allopathic treatment',
};

export const CHRONIC_CONDITION_LABEL: Record<string, string> = {
  DIABETES: 'Diabetes',
  HEART_DISEASE: 'Heart disease',
  HYPERTENSION: 'Hypertension',
  HYPERLIPIDEMIA: 'Hyperlipidemia',
  OSTEOARTHRITIS: 'Osteoarthritis',
  ASTHMA_COPD: 'Asthma / COPD / Bronchitis',
  CANCER: 'Cancer',
  ALCOHOL_DRUG_ABUSE: 'Alcohol or drug abuse',
  HIV_STD: 'HIV or STD related ailment',
};

export const ROOM_TYPE_LABEL: Record<string, string> = {
  GENERAL_WARD: 'General ward',
  SEMI_PRIVATE: 'Semi-private (twin sharing)',
  PRIVATE: 'Private (single)',
  DELUXE: 'Deluxe',
  ICU: 'ICU',
  DAY_CARE: 'Day care',
};

export const ADMISSION_TYPE_LABEL: Record<string, string> = {
  PLANNED: 'Planned',
  EMERGENCY: 'Emergency',
  DAY_CARE: 'Day care',
};

export const DECISION_LABEL: Record<string, string> = {
  APPROVED: 'Approved',
  PARTIALLY_APPROVED: 'Partially approved',
  QUERIED: 'Queried',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export const QUERY_CATEGORY_LABEL: Record<string, string> = {
  DOCUMENT_REQUEST: 'Document needed',
  CLINICAL_JUSTIFICATION: 'Clinical justification',
  BILLING_CLARIFICATION: 'Billing clarification',
  POLICY_ELIGIBILITY: 'Policy / eligibility',
  CODING_CHALLENGE: 'Coding',
  OTHER: 'Other',
};

export const RELATIONSHIP_LABEL: Record<string, string> = {
  SELF: 'Self', SPOUSE: 'Spouse', CHILD: 'Child', PARENT: 'Parent', OTHER: 'Other',
};
