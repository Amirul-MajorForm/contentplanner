-- AlterTable
ALTER TABLE "Shot" ADD COLUMN     "comments" TEXT,
ADD COLUMN     "editDone" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "refUrl" TEXT,
ADD COLUMN     "voDone" BOOLEAN NOT NULL DEFAULT false;

