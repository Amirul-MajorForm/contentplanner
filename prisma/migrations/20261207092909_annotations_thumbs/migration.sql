-- AlterTable
ALTER TABLE "EditComment" ADD COLUMN     "annotation" JSONB;

-- AlterTable
ALTER TABLE "EditVersion" ADD COLUMN     "thumbTimeSec" DOUBLE PRECISION;
