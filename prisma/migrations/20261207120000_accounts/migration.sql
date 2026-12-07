-- CreateEnum
CREATE TYPE "ClientDecision" AS ENUM ('approved', 'changes_requested');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'client';

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "internal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Edit" ADD COLUMN     "sharedWithClient" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "EditComment" ADD COLUMN     "internal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Idea" ADD COLUMN     "clientDecidedAt" TIMESTAMP(3),
ADD COLUMN     "clientDecidedById" TEXT,
ADD COLUMN     "clientDecision" "ClientDecision",
ADD COLUMN     "sharedWithClient" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "clientId" TEXT,
ADD COLUMN     "disabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "inviteTokenHash" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "passwordHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_inviteTokenHash_key" ON "User"("inviteTokenHash");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_clientDecidedById_fkey" FOREIGN KEY ("clientDecidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

