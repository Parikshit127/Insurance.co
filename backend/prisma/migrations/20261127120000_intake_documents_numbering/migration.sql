-- CreateEnum
CREATE TYPE "IntakeKind" AS ENUM ('PREAUTH', 'CLAIM');

-- AlterEnum
ALTER TYPE "CaseState" ADD VALUE 'INTAKE_RECEIVED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE 'PREAUTH_FORM';
ALTER TYPE "DocumentType" ADD VALUE 'AUTHORISATION_LETTER';
ALTER TYPE "DocumentType" ADD VALUE 'QUERY_LETTER';
ALTER TYPE "DocumentType" ADD VALUE 'INTERIM_BILL';
ALTER TYPE "DocumentType" ADD VALUE 'SETTLEMENT_LETTER';

-- AlterTable
ALTER TABLE "insurance_case" ADD COLUMN     "intake_by_id" TEXT,
ADD COLUMN     "intake_kind" "IntakeKind";

-- CreateTable
CREATE TABLE "number_sequence" (
    "id" TEXT NOT NULL,
    "facility_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "number_sequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "number_sequence_facility_id_key_key" ON "number_sequence"("facility_id", "key");

