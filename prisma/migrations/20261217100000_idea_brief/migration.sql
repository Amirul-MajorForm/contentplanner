-- AlterTable
ALTER TABLE "Idea" ADD COLUMN     "aspect" TEXT,
ADD COLUMN     "brief" JSONB,
ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "fromClient" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requestType" TEXT;

