-- AlterTable
ALTER TABLE "final_authorization" ADD COLUMN     "recorded_by_id" TEXT,
ADD COLUMN     "remarks" TEXT;

-- AlterTable
ALTER TABLE "claim_response" ADD COLUMN     "recorded_by_id" TEXT,
ADD COLUMN     "remarks" TEXT;

