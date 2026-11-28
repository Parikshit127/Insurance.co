-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateEnum
CREATE TYPE "CaseState" AS ENUM ('REGISTERED', 'ELIGIBILITY_VERIFIED', 'PREAUTH_SUBMITTED', 'PREAUTH_QUERIED', 'PREAUTH_APPROVED', 'PREAUTH_REJECTED', 'TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING', 'DISCHARGED', 'CLAIM_SUBMITTED', 'CLAIM_QUERIED', 'CLAIM_APPROVED', 'CLAIM_DENIED', 'APPEAL_PENDING', 'APPEAL_DECIDED', 'ACCEPTED_AS_DENIED', 'PAYMENT_PENDING', 'PAID', 'RECOVERY_PENDING', 'RECONCILED', 'WRITTEN_OFF', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CaseMode" AS ENUM ('CASHLESS', 'REIMBURSEMENT');

-- CreateEnum
CREATE TYPE "AdmissionType" AS ENUM ('PLANNED', 'EMERGENCY', 'DAY_CARE', 'OPD');

-- CreateEnum
CREATE TYPE "PayerType" AS ENUM ('INSURER', 'TPA', 'SCHEME', 'CORPORATE', 'SELF_PAY');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('NHCX', 'PAYER_API', 'PARTNER', 'EMAIL', 'PORTAL_RPA', 'MANUAL');

-- CreateEnum
CREATE TYPE "ChannelStatus" AS ENUM ('HEALTHY', 'DEGRADED', 'DOWN', 'DISABLED');

-- CreateEnum
CREATE TYPE "SubmissionState" AS ENUM ('DRAFT', 'VALIDATING', 'READY', 'SUBMITTED', 'ACKNOWLEDGED', 'RESPONDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuthDecision" AS ENUM ('APPROVED', 'PARTIALLY_APPROVED', 'QUERIED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "QueryCategory" AS ENUM ('DOCUMENT_REQUEST', 'CLINICAL_JUSTIFICATION', 'BILLING_CLARIFICATION', 'POLICY_ELIGIBILITY', 'CODING_CHALLENGE', 'OTHER');

-- CreateEnum
CREATE TYPE "QueryState" AS ENUM ('OPEN', 'IN_PROGRESS', 'AWAITING_REVIEW', 'RESPONDED', 'CLOSED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "DenialCategory" AS ENUM ('DOCUMENTATION', 'COVERAGE', 'CODING', 'POLICY_EXCLUSION', 'TARIFF', 'MEDICAL_NECESSITY', 'PROCEDURAL', 'TIMELINESS', 'OTHER');

-- CreateEnum
CREATE TYPE "AppealState" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'UPHELD', 'PARTIALLY_UPHELD', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PaymentState" AS ENUM ('EXPECTED', 'ADVICE_RECEIVED', 'CREDITED', 'MATCHED', 'SHORT_PAID', 'UNMATCHED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ReconState" AS ENUM ('PENDING', 'MATCHED', 'VARIANCE', 'RECOVERED', 'WRITTEN_OFF');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('DISCHARGE_SUMMARY', 'OPERATIVE_NOTE', 'INVESTIGATION_REPORT', 'IMAGING', 'PRESCRIPTION', 'PHARMACY_BILL', 'FINAL_BILL', 'ESTIMATE', 'IMPLANT_INVOICE', 'IMPLANT_STICKER', 'POLICY_DOCUMENT', 'INSURANCE_CARD', 'ID_PROOF', 'CONSENT_FORM', 'PAYER_CORRESPONDENCE', 'PAYMENT_ADVICE', 'CLINICAL_NOTE', 'OTHER');

-- CreateEnum
CREATE TYPE "ScanState" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "ExtractionState" AS ENUM ('PENDING', 'EXTRACTED', 'NEEDS_REVIEW', 'REVIEWED', 'FAILED');

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('CRITICAL', 'HIGH', 'NORMAL', 'LOW');

-- CreateEnum
CREATE TYPE "SlaState" AS ENUM ('RUNNING', 'WARNING', 'ESCALATED', 'BREACHED', 'MET', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SlaKind" AS ENUM ('PREAUTH_RESPONSE', 'FINAL_AUTHORISATION', 'QUERY_RESPONSE', 'ENHANCEMENT_RESPONSE', 'CLAIM_SUBMISSION_WINDOW', 'APPEAL_WINDOW', 'CASHLESS_EVERYWHERE_INTIMATION', 'INTERNAL');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "DeliveryState" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateEnum
CREATE TYPE "RuleKind" AS ENUM ('DOCUMENT_REQUIREMENT', 'VALIDATION', 'CLASSIFICATION', 'ROUTING', 'ESCALATION');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('CLAIM_PROCESSING', 'CLINICAL_DOCUMENT_SHARING', 'PAYER_COMMUNICATION', 'ANALYTICS', 'BENCHMARKING');

-- CreateEnum
CREATE TYPE "ConsentState" AS ENUM ('GRANTED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ItemPayability" AS ENUM ('PAYABLE', 'NON_PAYABLE', 'PATIENT_BORNE', 'UNDER_REVIEW');

-- CreateEnum
CREATE TYPE "AiOutcome" AS ENUM ('ACCEPTED', 'EDITED', 'REJECTED', 'PENDING_REVIEW');

-- CreateTable
CREATE TABLE "hospital_group" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hospital_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hfr_id" TEXT,
    "rohini_id" TEXT,
    "city" TEXT,
    "state" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hospital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility" (
    "id" TEXT NOT NULL,
    "hospital_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bed_count" INTEGER,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "department" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT,

    CONSTRAINT "department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_user" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_system" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permission" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_role_scope" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "group_id" TEXT,
    "hospital_id" TEXT,
    "facility_id" TEXT,
    "department_id" TEXT,
    "granted_by" TEXT,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "user_role_scope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "uhid" TEXT NOT NULL,
    "his_patient_id" TEXT,
    "abha_number" TEXT,
    "full_name" TEXT NOT NULL,
    "date_of_birth" DATE,
    "gender" TEXT,
    "phone" TEXT,
    "address" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "ip_number" TEXT NOT NULL,
    "his_admission_id" TEXT,
    "admission_type" "AdmissionType" NOT NULL,
    "admitted_at" TIMESTAMP(3) NOT NULL,
    "discharged_at" TIMESTAMP(3),
    "ward_code" TEXT,
    "room_class" TEXT,
    "room_tariff" DECIMAL(14,2),
    "expected_los_days" INTEGER,
    "department_id" TEXT,
    "treating_doctor_id" TEXT,
    "referring_doctor_id" TEXT,

    CONSTRAINT "admission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encounter" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "admission_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "encounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnosis" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "admission_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "code_system" TEXT NOT NULL DEFAULT 'ICD-10',
    "description" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_provisional" BOOLEAN NOT NULL DEFAULT true,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnosis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procedure" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "admission_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "code_system" TEXT NOT NULL DEFAULT 'PMJAY',
    "description" TEXT NOT NULL,
    "performed_at" TIMESTAMP(3),
    "surgeon_id" TEXT,
    "is_planned" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "procedure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practitioner" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "hpr_id" TEXT,
    "full_name" TEXT NOT NULL,
    "registration_no" TEXT,
    "speciality" TEXT,
    "department_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "practitioner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_document" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "admission_id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "kind" "DocumentType" NOT NULL,
    "authored_by_id" TEXT,
    "authored_at" TIMESTAMP(3),
    "signed_at" TIMESTAMP(3),

    CONSTRAINT "clinical_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "investigation" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "admission_id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "ordered_at" TIMESTAMP(3),
    "resulted_at" TIMESTAMP(3),
    "document_id" TEXT,
    "result_summary" TEXT,

    CONSTRAINT "investigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payer" (
    "id" TEXT NOT NULL,
    "type" "PayerType" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nhcx_participant_code" TEXT,
    "irdai_reg_no" TEXT,
    "escalation_json" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "payer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurer" (
    "id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "insurer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tpa" (
    "id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "licence_no" TEXT,

    CONSTRAINT "tpa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheme" (
    "id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scheme_code" TEXT NOT NULL,
    "state" TEXT,

    CONSTRAINT "scheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate" (
    "id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group_policy_no" TEXT,

    CONSTRAINT "corporate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "policy_number" TEXT NOT NULL,
    "product_name" TEXT,
    "policy_type" TEXT,
    "sum_insured" DECIMAL(14,2),
    "start_date" DATE,
    "end_date" DATE,
    "document_id" TEXT,
    "coverage_json" JSONB NOT NULL DEFAULT '{}',
    "extraction_confidence" DECIMAL(4,3),
    "confirmed_by_id" TEXT,
    "confirmed_at" TIMESTAMP(3),

    CONSTRAINT "policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_rule" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "policy_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "applies_to" JSONB NOT NULL DEFAULT '{}',
    "value" JSONB NOT NULL DEFAULT '{}',
    "clause_ref" TEXT,
    "source_document_id" TEXT,

    CONSTRAINT "policy_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "policy_id" TEXT NOT NULL,
    "patient_id" TEXT,
    "member_id" TEXT NOT NULL,
    "employee_id" TEXT,
    "relationship" TEXT,
    "card_document_id" TEXT,

    CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coverage" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "policy_id" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL,
    "is_network_hospital" BOOLEAN,
    "sum_insured" DECIMAL(14,2),
    "available_balance" DECIMAL(14,2),
    "room_entitlement" DECIMAL(14,2),
    "co_pay_percent" DECIMAL(5,2),
    "deductible" DECIMAL(14,2),
    "source_map" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "coverage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payer_contract" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "contract_no" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "sla_json" JSONB NOT NULL DEFAULT '{}',
    "submission_window_days" INTEGER,
    "appeal_window_days" INTEGER,
    "document_id" TEXT,

    CONSTRAINT "payer_contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tariff" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "service_code" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "category" TEXT,
    "rate" DECIMAL(14,2) NOT NULL,
    "unit" TEXT,
    "room_class" TEXT,

    CONSTRAINT "tariff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "package_code" TEXT NOT NULL,
    "package_name" TEXT NOT NULL,
    "procedure_code" TEXT,
    "rate" DECIMAL(14,2) NOT NULL,
    "los_days" INTEGER,
    "inclusions" JSONB NOT NULL DEFAULT '[]',
    "exclusions" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "non_payable_item" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "contract_id" TEXT,
    "item_code" TEXT,
    "item_pattern" TEXT,
    "category" TEXT,
    "reason" TEXT,

    CONSTRAINT "non_payable_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_case" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_number" TEXT NOT NULL,
    "state" "CaseState" NOT NULL DEFAULT 'REGISTERED',
    "mode" "CaseMode" NOT NULL DEFAULT 'CASHLESS',
    "patient_id" TEXT NOT NULL,
    "admission_id" TEXT,
    "payer_id" TEXT NOT NULL,
    "policy_id" TEXT,
    "member_id" TEXT,
    "estimated_amount" DECIMAL(14,2),
    "approved_amount" DECIMAL(14,2),
    "claimed_amount" DECIMAL(14,2),
    "settled_amount" DECIMAL(14,2),
    "received_amount" DECIMAL(14,2),
    "patient_liability" DECIMAL(14,2),
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),
    "workflow_id" TEXT,

    CONSTRAINT "insurance_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_event" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" TEXT,
    "actor_role" TEXT,
    "actor_ip" TEXT,
    "from_state" "CaseState",
    "to_state" "CaseState",
    "payload" JSONB NOT NULL DEFAULT '{}',
    "reason" TEXT,
    "correlation_id" TEXT,
    "prev_hash" TEXT,
    "hash" TEXT NOT NULL,

    CONSTRAINT "case_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_assignment" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMP(3),

    CONSTRAINT "case_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_note" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eligibility_check" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),
    "is_eligible" BOOLEAN,
    "confidence" TEXT,
    "expected_coverage_min" DECIMAL(14,2),
    "expected_coverage_max" DECIMAL(14,2),
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "raw_request" JSONB,
    "raw_response" JSONB,
    "correlation_id" TEXT,

    CONSTRAINT "eligibility_check_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preauthorization" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "reference_no" TEXT NOT NULL,
    "payer_reference_no" TEXT,
    "state" "SubmissionState" NOT NULL DEFAULT 'DRAFT',
    "channel" "Channel",
    "requested_amount" DECIMAL(14,2) NOT NULL,
    "submitted_at" TIMESTAMP(3),
    "acknowledged_at" TIMESTAMP(3),
    "submitted_by_id" TEXT,
    "validation_json" JSONB NOT NULL DEFAULT '{}',
    "fhir_bundle" JSONB,
    "bundle_hash" TEXT,
    "correlation_id" TEXT,
    "api_call_id" TEXT,

    CONSTRAINT "preauthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preauth_item" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "preauth_id" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit_rate" DECIMAL(14,2),
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "preauth_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preauth_document" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "preauth_id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "version_hash" TEXT NOT NULL,

    CONSTRAINT "preauth_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preauth_response" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "preauth_id" TEXT NOT NULL,
    "decision" "AuthDecision" NOT NULL,
    "approved_amount" DECIMAL(14,2),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channel" "Channel",
    "variance_json" JSONB NOT NULL DEFAULT '[]',
    "raw_response" JSONB,

    CONSTRAINT "preauth_response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enhancement" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "parent_preauth_id" TEXT,
    "reference_no" TEXT NOT NULL,
    "state" "SubmissionState" NOT NULL DEFAULT 'DRAFT',
    "trigger_reason" TEXT,
    "additional_amount" DECIMAL(14,2) NOT NULL,
    "revised_total" DECIMAL(14,2),
    "justification" TEXT,
    "submitted_at" TIMESTAMP(3),
    "correlation_id" TEXT,

    CONSTRAINT "enhancement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enhancement_response" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "enhancement_id" TEXT NOT NULL,
    "decision" "AuthDecision" NOT NULL,
    "approved_amount" DECIMAL(14,2),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "variance_json" JSONB NOT NULL DEFAULT '[]',
    "raw_response" JSONB,

    CONSTRAINT "enhancement_response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discharge_request" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "reference_no" TEXT NOT NULL,
    "state" "SubmissionState" NOT NULL DEFAULT 'DRAFT',
    "readiness_json" JSONB NOT NULL DEFAULT '[]',
    "final_bill_amount" DECIMAL(14,2),
    "submitted_at" TIMESTAMP(3),
    "correlation_id" TEXT,

    CONSTRAINT "discharge_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "final_authorization" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "discharge_request_id" TEXT NOT NULL,
    "decision" "AuthDecision" NOT NULL,
    "authorised_amount" DECIMAL(14,2),
    "patient_payable" DECIMAL(14,2),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "variance_json" JSONB NOT NULL DEFAULT '[]',
    "raw_response" JSONB,

    CONSTRAINT "final_authorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "claim_number" TEXT NOT NULL,
    "payer_claim_no" TEXT,
    "state" "SubmissionState" NOT NULL DEFAULT 'DRAFT',
    "claimed_amount" DECIMAL(14,2) NOT NULL,
    "approved_amount" DECIMAL(14,2),
    "qc_json" JSONB NOT NULL DEFAULT '{}',
    "qc_override_json" JSONB,
    "fhir_bundle" JSONB,
    "bundle_hash" TEXT,
    "submission_deadline" TIMESTAMP(3),

    CONSTRAINT "claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_item" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "bill_item_id" TEXT,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit_rate" DECIMAL(14,2),
    "claimed_amount" DECIMAL(14,2) NOT NULL,
    "allowed_amount" DECIMAL(14,2),
    "deducted_amount" DECIMAL(14,2),
    "deduction_reason" TEXT,
    "payability" "ItemPayability" NOT NULL DEFAULT 'PAYABLE',

    CONSTRAINT "claim_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_document" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "version_hash" TEXT NOT NULL,

    CONSTRAINT "claim_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_submission" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "channel" "Channel" NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMP(3),
    "correlation_id" TEXT,
    "api_call_id" TEXT,
    "request_hash" TEXT,
    "error_json" JSONB,

    CONSTRAINT "claim_submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_response" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "decision" "AuthDecision" NOT NULL,
    "approved_amount" DECIMAL(14,2),
    "deducted_amount" DECIMAL(14,2),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "variance_json" JSONB NOT NULL DEFAULT '[]',
    "raw_response" JSONB,

    CONSTRAINT "claim_response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payer_query" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "query_number" TEXT NOT NULL,
    "payer_query_ref" TEXT,
    "stage" TEXT NOT NULL,
    "category" "QueryCategory" NOT NULL,
    "state" "QueryState" NOT NULL DEFAULT 'OPEN',
    "ask_text" TEXT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMP(3),
    "owner_user_id" TEXT,
    "owner_department_id" TEXT,
    "closed_at" TIMESTAMP(3),
    "channel" "Channel",
    "correlation_id" TEXT,
    "raw_request" JSONB,

    CONSTRAINT "payer_query_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "query_response" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "query_id" TEXT NOT NULL,
    "body_text" TEXT NOT NULL,
    "ai_invocation_id" TEXT,
    "drafted_by_id" TEXT,
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "requires_clinical_signoff" BOOLEAN NOT NULL DEFAULT false,
    "signed_by_id" TEXT,
    "signed_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "document_ids" TEXT[],

    CONSTRAINT "query_response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "denial" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "denied_amount" DECIMAL(14,2) NOT NULL,
    "is_partial" BOOLEAN NOT NULL DEFAULT false,
    "payer_reason_text" TEXT,
    "policy_clause_ref" TEXT,
    "assessment_json" JSONB NOT NULL DEFAULT '{}',
    "assessed_recoverable" DECIMAL(14,2),
    "appeal_viability" TEXT,
    "appeal_window_ends_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" TEXT,
    "decision" TEXT,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "denial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "denial_reason" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "denial_id" TEXT NOT NULL,
    "category" "DenialCategory" NOT NULL,
    "detail" TEXT,
    "amount" DECIMAL(14,2),
    "claim_item_id" TEXT,

    CONSTRAINT "denial_reason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appeal" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "denial_id" TEXT NOT NULL,
    "appeal_number" TEXT NOT NULL,
    "state" "AppealState" NOT NULL DEFAULT 'DRAFT',
    "appealed_amount" DECIMAL(14,2) NOT NULL,
    "grounds_text" TEXT NOT NULL,
    "clause_argument" TEXT,
    "evidence_doc_ids" TEXT[],
    "medical_signed_by_id" TEXT,
    "submitted_at" TIMESTAMP(3),
    "due_at" TIMESTAMP(3),

    CONSTRAINT "appeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appeal_outcome" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "appeal_id" TEXT NOT NULL,
    "result" "AppealState" NOT NULL,
    "recovered_amount" DECIMAL(14,2),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raw_response" JSONB,

    CONSTRAINT "appeal_outcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "admission_id" TEXT NOT NULL,
    "bill_number" TEXT NOT NULL,
    "is_interim" BOOLEAN NOT NULL DEFAULT true,
    "is_final" BOOLEAN NOT NULL DEFAULT false,
    "gross_amount" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net_amount" DECIMAL(14,2) NOT NULL,
    "validation_json" JSONB NOT NULL DEFAULT '{}',
    "finalised_at" TIMESTAMP(3),

    CONSTRAINT "bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_item" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "bill_id" TEXT NOT NULL,
    "service_code" TEXT,
    "description" TEXT NOT NULL,
    "category" TEXT,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit_rate" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "payability" "ItemPayability" NOT NULL DEFAULT 'PAYABLE',
    "payability_rule_id" TEXT,
    "package_id" TEXT,
    "tariff_id" TEXT,
    "occurred_at" TIMESTAMP(3),

    CONSTRAINT "bill_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_liability" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_liability" DECIMAL(14,2) NOT NULL,
    "breakdown_json" JSONB NOT NULL DEFAULT '[]',
    "is_estimate" BOOLEAN NOT NULL DEFAULT true,
    "communicated_at" TIMESTAMP(3),

    CONSTRAINT "patient_liability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "claim_id" TEXT,
    "payer_id" TEXT NOT NULL,
    "state" "PaymentState" NOT NULL DEFAULT 'EXPECTED',
    "expected_amount" DECIMAL(14,2),
    "advised_amount" DECIMAL(14,2),
    "received_amount" DECIMAL(14,2),
    "received_at" TIMESTAMP(3),

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_advice" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "advice_number" TEXT,
    "advice_date" DATE,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "document_id" TEXT,
    "parsed_json" JSONB NOT NULL DEFAULT '{}',
    "line_count" INTEGER,
    "matched_count" INTEGER,
    "ingested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_advice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transaction" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "value_date" DATE,
    "utr_id" TEXT,
    "advice_id" TEXT,

    CONSTRAINT "payment_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "utr_record" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "utr" TEXT NOT NULL,
    "bank_account" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "credited_at" TIMESTAMP(3) NOT NULL,
    "narration" TEXT,
    "payer_id_guess" TEXT,
    "is_matched" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "utr_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "claim_id" TEXT,
    "state" "ReconState" NOT NULL DEFAULT 'PENDING',
    "approved_amount" DECIMAL(14,2),
    "claimed_amount" DECIMAL(14,2),
    "received_amount" DECIMAL(14,2),
    "variance" DECIMAL(14,2),
    "attribution_json" JSONB NOT NULL DEFAULT '[]',
    "reconciled_at" TIMESTAMP(3),
    "reconciled_by_id" TEXT,

    CONSTRAINT "reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "short_payment" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "shortfall" DECIMAL(14,2) NOT NULL,
    "is_explained" BOOLEAN NOT NULL DEFAULT false,
    "explanation" TEXT,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recovery_task_id" TEXT,

    CONSTRAINT "short_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recovery_task" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "recovered_amount" DECIMAL(14,2),
    "basis_json" JSONB NOT NULL DEFAULT '{}',
    "state" "TaskState" NOT NULL DEFAULT 'OPEN',
    "owner_user_id" TEXT,
    "due_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "recovery_task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "write_off" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "category" TEXT,
    "approved_by_id" TEXT NOT NULL,
    "approved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "write_off_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "admission_id" TEXT,
    "type" "DocumentType" NOT NULL,
    "title" TEXT,
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "scan_state" "ScanState" NOT NULL DEFAULT 'PENDING',
    "extraction_state" "ExtractionState" NOT NULL DEFAULT 'PENDING',
    "extracted_json" JSONB NOT NULL DEFAULT '{}',
    "retention_class" TEXT,
    "purge_after" TIMESTAMP(3),
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_version" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "scan_state" "ScanState" NOT NULL DEFAULT 'PENDING',
    "scan_detail" TEXT,
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "state" "TaskState" NOT NULL DEFAULT 'OPEN',
    "priority" "TaskPriority" NOT NULL DEFAULT 'NORMAL',
    "amount_at_stake" DECIMAL(14,2),
    "assignee_id" TEXT,
    "department_id" TEXT,
    "due_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "context_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sla_clock" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "kind" "SlaKind" NOT NULL,
    "state" "SlaState" NOT NULL DEFAULT 'RUNNING',
    "started_at" TIMESTAMP(3) NOT NULL,
    "deadline_at" TIMESTAMP(3) NOT NULL,
    "warn_at" TIMESTAMP(3) NOT NULL,
    "escalate_at" TIMESTAMP(3) NOT NULL,
    "stopped_at" TIMESTAMP(3),
    "breached_at" TIMESTAMP(3),
    "source" TEXT,

    CONSTRAINT "sla_clock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalation" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "sla_clock_id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "target" TEXT NOT NULL,
    "raised_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMP(3),
    "acknowledged_by_id" TEXT,
    "action_note" TEXT,

    CONSTRAINT "escalation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "recipient_id" TEXT,
    "event_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_delivery" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "notification_id" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "destination" TEXT,
    "state" "DeliveryState" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider_ref" TEXT,
    "sent_at" TIMESTAMP(3),
    "failure_reason" TEXT,

    CONSTRAINT "notification_delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT,
    "payer_id" TEXT,
    "kind" "RuleKind" NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "current_version_id" TEXT,

    CONSTRAINT "rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_version" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT,
    "rule_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "fixtures" JSONB NOT NULL DEFAULT '[]',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_at" TIMESTAMP(3),

    CONSTRAINT "rule_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "sequence" BIGINT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" TEXT,
    "actor_role" TEXT,
    "actor_ip" TEXT,
    "session_id" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "case_id" TEXT,
    "changes_json" JSONB,
    "reason" TEXT,
    "trace_id" TEXT,
    "prev_hash" TEXT,
    "hash" TEXT NOT NULL,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_record" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "patient_id" TEXT NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "state" "ConsentState" NOT NULL DEFAULT 'GRANTED',
    "notice_version" TEXT NOT NULL,
    "captured_via" TEXT NOT NULL,
    "captured_by_id" TEXT,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMP(3),
    "evidence_doc_id" TEXT,

    CONSTRAINT "consent_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_invocation" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "case_id" TEXT,
    "service" TEXT NOT NULL,
    "model_key" TEXT NOT NULL,
    "model_version" TEXT NOT NULL,
    "prompt_ref" TEXT,
    "input_ref" TEXT,
    "output" JSONB NOT NULL DEFAULT '{}',
    "confidence" DECIMAL(4,3),
    "latency_ms" INTEGER,
    "outcome" "AiOutcome" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_invocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_channel" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "payer_id" TEXT,
    "kind" "Channel" NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "state" "ChannelStatus" NOT NULL DEFAULT 'HEALTHY',
    "config_json" JSONB NOT NULL DEFAULT '{}',
    "secret_ref" TEXT,
    "last_healthy_at" TIMESTAMP(3),

    CONSTRAINT "integration_channel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_error" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "channel_id" TEXT NOT NULL,
    "case_id" TEXT,
    "direction" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "correlation_id" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "error_code" TEXT,
    "error_detail" JSONB,
    "payload_ref" TEXT,
    "is_resolved" BOOLEAN NOT NULL DEFAULT false,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_error_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "trace_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,

    CONSTRAINT "outbox_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hospital_hfr_id_key" ON "hospital"("hfr_id");

-- CreateIndex
CREATE INDEX "hospital_group_id_idx" ON "hospital"("group_id");

-- CreateIndex
CREATE INDEX "facility_hospital_id_idx" ON "facility"("hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "facility_hospital_id_code_key" ON "facility"("hospital_id", "code");

-- CreateIndex
CREATE INDEX "department_facility_id_idx" ON "department"("facility_id");

-- CreateIndex
CREATE UNIQUE INDEX "department_facility_id_code_key" ON "department"("facility_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "app_user_subject_key" ON "app_user"("subject");

-- CreateIndex
CREATE UNIQUE INDEX "app_user_email_key" ON "app_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "role_key_key" ON "role"("key");

-- CreateIndex
CREATE UNIQUE INDEX "permission_key_key" ON "permission"("key");

-- CreateIndex
CREATE INDEX "user_role_scope_user_id_idx" ON "user_role_scope"("user_id");

-- CreateIndex
CREATE INDEX "user_role_scope_facility_id_idx" ON "user_role_scope"("facility_id");

-- CreateIndex
CREATE INDEX "patient_facility_id_full_name_idx" ON "patient"("facility_id", "full_name");

-- CreateIndex
CREATE UNIQUE INDEX "patient_facility_id_uhid_key" ON "patient"("facility_id", "uhid");

-- CreateIndex
CREATE INDEX "admission_facility_id_admitted_at_idx" ON "admission"("facility_id", "admitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "admission_facility_id_ip_number_key" ON "admission"("facility_id", "ip_number");

-- CreateIndex
CREATE INDEX "encounter_facility_id_admission_id_idx" ON "encounter"("facility_id", "admission_id");

-- CreateIndex
CREATE INDEX "diagnosis_facility_id_admission_id_idx" ON "diagnosis"("facility_id", "admission_id");

-- CreateIndex
CREATE INDEX "diagnosis_code_idx" ON "diagnosis"("code");

-- CreateIndex
CREATE INDEX "procedure_facility_id_admission_id_idx" ON "procedure"("facility_id", "admission_id");

-- CreateIndex
CREATE INDEX "procedure_code_idx" ON "procedure"("code");

-- CreateIndex
CREATE INDEX "practitioner_facility_id_idx" ON "practitioner"("facility_id");

-- CreateIndex
CREATE INDEX "clinical_document_facility_id_admission_id_idx" ON "clinical_document"("facility_id", "admission_id");

-- CreateIndex
CREATE INDEX "investigation_facility_id_admission_id_idx" ON "investigation"("facility_id", "admission_id");

-- CreateIndex
CREATE UNIQUE INDEX "payer_code_key" ON "payer"("code");

-- CreateIndex
CREATE UNIQUE INDEX "insurer_payer_id_key" ON "insurer"("payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "tpa_payer_id_key" ON "tpa"("payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "scheme_payer_id_key" ON "scheme"("payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_payer_id_key" ON "corporate"("payer_id");

-- CreateIndex
CREATE INDEX "policy_facility_id_policy_number_idx" ON "policy"("facility_id", "policy_number");

-- CreateIndex
CREATE INDEX "policy_rule_facility_id_policy_id_kind_idx" ON "policy_rule"("facility_id", "policy_id", "kind");

-- CreateIndex
CREATE INDEX "member_facility_id_member_id_idx" ON "member"("facility_id", "member_id");

-- CreateIndex
CREATE INDEX "coverage_facility_id_policy_id_idx" ON "coverage"("facility_id", "policy_id");

-- CreateIndex
CREATE INDEX "payer_contract_facility_id_payer_id_idx" ON "payer_contract"("facility_id", "payer_id");

-- CreateIndex
CREATE UNIQUE INDEX "payer_contract_facility_id_payer_id_version_key" ON "payer_contract"("facility_id", "payer_id", "version");

-- CreateIndex
CREATE INDEX "tariff_facility_id_service_code_idx" ON "tariff"("facility_id", "service_code");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_contract_id_service_code_room_class_key" ON "tariff"("contract_id", "service_code", "room_class");

-- CreateIndex
CREATE INDEX "package_facility_id_procedure_code_idx" ON "package"("facility_id", "procedure_code");

-- CreateIndex
CREATE UNIQUE INDEX "package_contract_id_package_code_key" ON "package"("contract_id", "package_code");

-- CreateIndex
CREATE INDEX "non_payable_item_facility_id_item_code_idx" ON "non_payable_item"("facility_id", "item_code");

-- CreateIndex
CREATE INDEX "insurance_case_facility_id_state_idx" ON "insurance_case"("facility_id", "state");

-- CreateIndex
CREATE INDEX "insurance_case_facility_id_payer_id_state_idx" ON "insurance_case"("facility_id", "payer_id", "state");

-- CreateIndex
CREATE INDEX "insurance_case_facility_id_opened_at_idx" ON "insurance_case"("facility_id", "opened_at");

-- CreateIndex
CREATE INDEX "insurance_case_patient_id_idx" ON "insurance_case"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_case_facility_id_case_number_key" ON "insurance_case"("facility_id", "case_number");

-- CreateIndex
CREATE INDEX "case_event_facility_id_occurred_at_idx" ON "case_event"("facility_id", "occurred_at");

-- CreateIndex
CREATE INDEX "case_event_case_id_occurred_at_idx" ON "case_event"("case_id", "occurred_at");

-- CreateIndex
CREATE INDEX "case_event_type_idx" ON "case_event"("type");

-- CreateIndex
CREATE UNIQUE INDEX "case_event_case_id_sequence_key" ON "case_event"("case_id", "sequence");

-- CreateIndex
CREATE INDEX "case_assignment_facility_id_user_id_unassigned_at_idx" ON "case_assignment"("facility_id", "user_id", "unassigned_at");

-- CreateIndex
CREATE INDEX "case_assignment_case_id_idx" ON "case_assignment"("case_id");

-- CreateIndex
CREATE INDEX "case_note_case_id_created_at_idx" ON "case_note"("case_id", "created_at");

-- CreateIndex
CREATE INDEX "eligibility_check_facility_id_case_id_idx" ON "eligibility_check"("facility_id", "case_id");

-- CreateIndex
CREATE INDEX "preauthorization_facility_id_case_id_idx" ON "preauthorization"("facility_id", "case_id");

-- CreateIndex
CREATE INDEX "preauthorization_correlation_id_idx" ON "preauthorization"("correlation_id");

-- CreateIndex
CREATE UNIQUE INDEX "preauthorization_facility_id_reference_no_key" ON "preauthorization"("facility_id", "reference_no");

-- CreateIndex
CREATE INDEX "preauth_item_preauth_id_idx" ON "preauth_item"("preauth_id");

-- CreateIndex
CREATE UNIQUE INDEX "preauth_document_preauth_id_document_id_version_hash_key" ON "preauth_document"("preauth_id", "document_id", "version_hash");

-- CreateIndex
CREATE INDEX "preauth_response_facility_id_preauth_id_idx" ON "preauth_response"("facility_id", "preauth_id");

-- CreateIndex
CREATE INDEX "enhancement_facility_id_case_id_idx" ON "enhancement"("facility_id", "case_id");

-- CreateIndex
CREATE UNIQUE INDEX "enhancement_facility_id_reference_no_key" ON "enhancement"("facility_id", "reference_no");

-- CreateIndex
CREATE INDEX "enhancement_response_enhancement_id_idx" ON "enhancement_response"("enhancement_id");

-- CreateIndex
CREATE INDEX "discharge_request_facility_id_case_id_idx" ON "discharge_request"("facility_id", "case_id");

-- CreateIndex
CREATE UNIQUE INDEX "discharge_request_facility_id_reference_no_key" ON "discharge_request"("facility_id", "reference_no");

-- CreateIndex
CREATE INDEX "final_authorization_discharge_request_id_idx" ON "final_authorization"("discharge_request_id");

-- CreateIndex
CREATE INDEX "claim_facility_id_case_id_idx" ON "claim"("facility_id", "case_id");

-- CreateIndex
CREATE INDEX "claim_facility_id_state_idx" ON "claim"("facility_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "claim_facility_id_claim_number_key" ON "claim"("facility_id", "claim_number");

-- CreateIndex
CREATE INDEX "claim_item_claim_id_idx" ON "claim_item"("claim_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_document_claim_id_document_id_version_hash_key" ON "claim_document"("claim_id", "document_id", "version_hash");

-- CreateIndex
CREATE INDEX "claim_submission_claim_id_idx" ON "claim_submission"("claim_id");

-- CreateIndex
CREATE INDEX "claim_submission_correlation_id_idx" ON "claim_submission"("correlation_id");

-- CreateIndex
CREATE INDEX "claim_response_claim_id_idx" ON "claim_response"("claim_id");

-- CreateIndex
CREATE INDEX "payer_query_facility_id_state_due_at_idx" ON "payer_query"("facility_id", "state", "due_at");

-- CreateIndex
CREATE INDEX "payer_query_case_id_idx" ON "payer_query"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "payer_query_facility_id_query_number_key" ON "payer_query"("facility_id", "query_number");

-- CreateIndex
CREATE INDEX "query_response_query_id_idx" ON "query_response"("query_id");

-- CreateIndex
CREATE INDEX "denial_facility_id_received_at_idx" ON "denial"("facility_id", "received_at");

-- CreateIndex
CREATE INDEX "denial_claim_id_idx" ON "denial"("claim_id");

-- CreateIndex
CREATE INDEX "denial_reason_facility_id_category_idx" ON "denial_reason"("facility_id", "category");

-- CreateIndex
CREATE INDEX "denial_reason_denial_id_idx" ON "denial_reason"("denial_id");

-- CreateIndex
CREATE INDEX "appeal_denial_id_idx" ON "appeal"("denial_id");

-- CreateIndex
CREATE UNIQUE INDEX "appeal_facility_id_appeal_number_key" ON "appeal"("facility_id", "appeal_number");

-- CreateIndex
CREATE INDEX "appeal_outcome_appeal_id_idx" ON "appeal_outcome"("appeal_id");

-- CreateIndex
CREATE INDEX "bill_facility_id_case_id_idx" ON "bill"("facility_id", "case_id");

-- CreateIndex
CREATE UNIQUE INDEX "bill_facility_id_bill_number_key" ON "bill"("facility_id", "bill_number");

-- CreateIndex
CREATE INDEX "bill_item_bill_id_idx" ON "bill_item"("bill_id");

-- CreateIndex
CREATE INDEX "bill_item_facility_id_service_code_idx" ON "bill_item"("facility_id", "service_code");

-- CreateIndex
CREATE INDEX "patient_liability_facility_id_case_id_idx" ON "patient_liability"("facility_id", "case_id");

-- CreateIndex
CREATE INDEX "payment_facility_id_state_idx" ON "payment"("facility_id", "state");

-- CreateIndex
CREATE INDEX "payment_claim_id_idx" ON "payment"("claim_id");

-- CreateIndex
CREATE INDEX "payment_advice_facility_id_payer_id_advice_date_idx" ON "payment_advice"("facility_id", "payer_id", "advice_date");

-- CreateIndex
CREATE INDEX "payment_transaction_payment_id_idx" ON "payment_transaction"("payment_id");

-- CreateIndex
CREATE INDEX "utr_record_facility_id_is_matched_credited_at_idx" ON "utr_record"("facility_id", "is_matched", "credited_at");

-- CreateIndex
CREATE UNIQUE INDEX "utr_record_facility_id_utr_key" ON "utr_record"("facility_id", "utr");

-- CreateIndex
CREATE INDEX "reconciliation_facility_id_state_idx" ON "reconciliation"("facility_id", "state");

-- CreateIndex
CREATE INDEX "short_payment_facility_id_is_explained_idx" ON "short_payment"("facility_id", "is_explained");

-- CreateIndex
CREATE INDEX "recovery_task_facility_id_state_due_at_idx" ON "recovery_task"("facility_id", "state", "due_at");

-- CreateIndex
CREATE INDEX "write_off_facility_id_approved_at_idx" ON "write_off"("facility_id", "approved_at");

-- CreateIndex
CREATE INDEX "document_facility_id_case_id_idx" ON "document"("facility_id", "case_id");

-- CreateIndex
CREATE INDEX "document_facility_id_type_idx" ON "document"("facility_id", "type");

-- CreateIndex
CREATE INDEX "document_version_sha256_idx" ON "document_version"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "document_version_document_id_version_key" ON "document_version"("document_id", "version");

-- CreateIndex
CREATE INDEX "task_facility_id_assignee_id_state_due_at_idx" ON "task"("facility_id", "assignee_id", "state", "due_at");

-- CreateIndex
CREATE INDEX "task_facility_id_state_priority_due_at_idx" ON "task"("facility_id", "state", "priority", "due_at");

-- CreateIndex
CREATE INDEX "task_case_id_idx" ON "task"("case_id");

-- CreateIndex
CREATE INDEX "sla_clock_facility_id_state_deadline_at_idx" ON "sla_clock"("facility_id", "state", "deadline_at");

-- CreateIndex
CREATE INDEX "sla_clock_subject_type_subject_id_idx" ON "sla_clock"("subject_type", "subject_id");

-- CreateIndex
CREATE INDEX "escalation_sla_clock_id_idx" ON "escalation"("sla_clock_id");

-- CreateIndex
CREATE INDEX "notification_facility_id_recipient_id_created_at_idx" ON "notification"("facility_id", "recipient_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_delivery_notification_id_idx" ON "notification_delivery"("notification_id");

-- CreateIndex
CREATE INDEX "notification_delivery_facility_id_state_idx" ON "notification_delivery"("facility_id", "state");

-- CreateIndex
CREATE INDEX "rule_kind_is_active_idx" ON "rule"("kind", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "rule_facility_id_payer_id_kind_key_key" ON "rule"("facility_id", "payer_id", "kind", "key");

-- CreateIndex
CREATE UNIQUE INDEX "rule_version_rule_id_version_key" ON "rule_version"("rule_id", "version");

-- CreateIndex
CREATE INDEX "audit_log_facility_id_occurred_at_idx" ON "audit_log"("facility_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_actor_user_id_occurred_at_idx" ON "audit_log"("actor_user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_case_id_idx" ON "audit_log"("case_id");

-- CreateIndex
CREATE INDEX "audit_log_resource_type_resource_id_idx" ON "audit_log"("resource_type", "resource_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_log_facility_id_sequence_key" ON "audit_log"("facility_id", "sequence");

-- CreateIndex
CREATE INDEX "consent_record_facility_id_patient_id_purpose_idx" ON "consent_record"("facility_id", "patient_id", "purpose");

-- CreateIndex
CREATE INDEX "ai_invocation_facility_id_service_created_at_idx" ON "ai_invocation"("facility_id", "service", "created_at");

-- CreateIndex
CREATE INDEX "ai_invocation_case_id_idx" ON "ai_invocation"("case_id");

-- CreateIndex
CREATE INDEX "integration_channel_facility_id_payer_id_priority_idx" ON "integration_channel"("facility_id", "payer_id", "priority");

-- CreateIndex
CREATE INDEX "integration_error_facility_id_is_resolved_occurred_at_idx" ON "integration_error"("facility_id", "is_resolved", "occurred_at");

-- CreateIndex
CREATE INDEX "integration_error_correlation_id_idx" ON "integration_error"("correlation_id");

-- CreateIndex
CREATE INDEX "outbox_event_published_at_created_at_idx" ON "outbox_event"("published_at", "created_at");

-- CreateIndex
CREATE INDEX "outbox_event_aggregate_type_aggregate_id_idx" ON "outbox_event"("aggregate_type", "aggregate_id");

-- AddForeignKey
ALTER TABLE "hospital" ADD CONSTRAINT "hospital_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "hospital_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility" ADD CONSTRAINT "facility_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department" ADD CONSTRAINT "department_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_scope" ADD CONSTRAINT "user_role_scope_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_scope" ADD CONSTRAINT "user_role_scope_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission" ADD CONSTRAINT "admission_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounter" ADD CONSTRAINT "encounter_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnosis" ADD CONSTRAINT "diagnosis_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procedure" ADD CONSTRAINT "procedure_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_document" ADD CONSTRAINT "clinical_document_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurer" ADD CONSTRAINT "insurer_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tpa" ADD CONSTRAINT "tpa_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheme" ADD CONSTRAINT "scheme_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate" ADD CONSTRAINT "corporate_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy" ADD CONSTRAINT "policy_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_rule" ADD CONSTRAINT "policy_rule_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coverage" ADD CONSTRAINT "coverage_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payer_contract" ADD CONSTRAINT "payer_contract_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariff" ADD CONSTRAINT "tariff_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "payer_contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package" ADD CONSTRAINT "package_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "payer_contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "non_payable_item" ADD CONSTRAINT "non_payable_item_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "payer_contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_case" ADD CONSTRAINT "insurance_case_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_case" ADD CONSTRAINT "insurance_case_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_case" ADD CONSTRAINT "insurance_case_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_case" ADD CONSTRAINT "insurance_case_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignment" ADD CONSTRAINT "case_assignment_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignment" ADD CONSTRAINT "case_assignment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_note" ADD CONSTRAINT "case_note_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_check" ADD CONSTRAINT "eligibility_check_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preauthorization" ADD CONSTRAINT "preauthorization_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preauth_item" ADD CONSTRAINT "preauth_item_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "preauthorization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preauth_document" ADD CONSTRAINT "preauth_document_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "preauthorization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preauth_document" ADD CONSTRAINT "preauth_document_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preauth_response" ADD CONSTRAINT "preauth_response_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "preauthorization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement" ADD CONSTRAINT "enhancement_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement_response" ADD CONSTRAINT "enhancement_response_enhancement_id_fkey" FOREIGN KEY ("enhancement_id") REFERENCES "enhancement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discharge_request" ADD CONSTRAINT "discharge_request_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "final_authorization" ADD CONSTRAINT "final_authorization_discharge_request_id_fkey" FOREIGN KEY ("discharge_request_id") REFERENCES "discharge_request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim" ADD CONSTRAINT "claim_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_item" ADD CONSTRAINT "claim_item_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_document" ADD CONSTRAINT "claim_document_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_document" ADD CONSTRAINT "claim_document_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_submission" ADD CONSTRAINT "claim_submission_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_response" ADD CONSTRAINT "claim_response_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payer_query" ADD CONSTRAINT "payer_query_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_response" ADD CONSTRAINT "query_response_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "payer_query"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "denial" ADD CONSTRAINT "denial_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "denial_reason" ADD CONSTRAINT "denial_reason_denial_id_fkey" FOREIGN KEY ("denial_id") REFERENCES "denial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_denial_id_fkey" FOREIGN KEY ("denial_id") REFERENCES "denial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appeal_outcome" ADD CONSTRAINT "appeal_outcome_appeal_id_fkey" FOREIGN KEY ("appeal_id") REFERENCES "appeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill" ADD CONSTRAINT "bill_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill" ADD CONSTRAINT "bill_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_item" ADD CONSTRAINT "bill_item_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claim"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transaction" ADD CONSTRAINT "payment_transaction_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transaction" ADD CONSTRAINT "payment_transaction_utr_id_fkey" FOREIGN KEY ("utr_id") REFERENCES "utr_record"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation" ADD CONSTRAINT "reconciliation_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "short_payment" ADD CONSTRAINT "short_payment_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_clock" ADD CONSTRAINT "sla_clock_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation" ADD CONSTRAINT "escalation_sla_clock_id_fkey" FOREIGN KEY ("sla_clock_id") REFERENCES "sla_clock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_version" ADD CONSTRAINT "rule_version_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "rule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_record" ADD CONSTRAINT "consent_record_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "insurance_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_channel" ADD CONSTRAINT "integration_channel_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_error" ADD CONSTRAINT "integration_error_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "integration_channel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
