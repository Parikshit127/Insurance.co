-- AlterTable
ALTER TABLE "patient" ADD COLUMN     "email" TEXT,
ADD COLUMN     "registered_by_id" TEXT;

-- AlterTable
ALTER TABLE "policy" ADD COLUMN     "corporate_name" TEXT,
ADD COLUMN     "holder_name" TEXT;

-- AlterTable
ALTER TABLE "insurance_case" ADD COLUMN     "claim_requested_at" TIMESTAMP(3),
ADD COLUMN     "discharged_on" DATE,
ADD COLUMN     "final_bill_amount" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "preauthorization" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "preauth_response" ADD COLUMN     "recorded_by_id" TEXT,
ADD COLUMN     "remarks" TEXT;

-- AlterTable
ALTER TABLE "payer_query" ADD COLUMN     "from_payer" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "raised_by_id" TEXT;

-- AlterTable
ALTER TABLE "query_response" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "preauth_form" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "preauth_id" TEXT NOT NULL,
    "doctor_name" TEXT NOT NULL,
    "doctor_registration_no" TEXT,
    "doctor_contact" TEXT,
    "presenting_complaints" TEXT NOT NULL,
    "clinical_findings" TEXT,
    "ailment_duration_days" INTEGER,
    "first_consultation_date" DATE,
    "past_history" TEXT,
    "provisional_diagnosis" TEXT NOT NULL,
    "icd10_code" TEXT,
    "line_of_treatment" TEXT[],
    "treatment_details" TEXT,
    "surgery_name" TEXT,
    "icd10_pcs_code" TEXT,
    "is_injury" BOOLEAN NOT NULL DEFAULT false,
    "injury_cause" TEXT,
    "injury_date" DATE,
    "is_road_accident" BOOLEAN NOT NULL DEFAULT false,
    "reported_to_police" BOOLEAN NOT NULL DEFAULT false,
    "fir_number" TEXT,
    "substance_involved" BOOLEAN NOT NULL DEFAULT false,
    "is_maternity" BOOLEAN NOT NULL DEFAULT false,
    "gravida" INTEGER,
    "para" INTEGER,
    "living" INTEGER,
    "abortion" INTEGER,
    "expected_delivery_date" DATE,
    "admission_at" TIMESTAMP(3) NOT NULL,
    "admission_type" "AdmissionType" NOT NULL,
    "ip_number" TEXT,
    "chronic_conditions" TEXT[],
    "expected_stay_days" INTEGER NOT NULL,
    "icu_days" INTEGER NOT NULL DEFAULT 0,
    "room_type" TEXT NOT NULL,
    "patient_declaration_signed" BOOLEAN NOT NULL,
    "doctor_declaration_signed" BOOLEAN NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "preauth_form_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "preauth_form_preauth_id_key" ON "preauth_form"("preauth_id");

-- CreateIndex
CREATE INDEX "preauth_form_facility_id_idx" ON "preauth_form"("facility_id");

-- AddForeignKey
ALTER TABLE "preauth_form" ADD CONSTRAINT "preauth_form_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "preauthorization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

