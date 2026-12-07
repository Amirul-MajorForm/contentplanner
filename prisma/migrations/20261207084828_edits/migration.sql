-- CreateEnum
CREATE TYPE "EditStatus" AS ENUM ('in_progress', 'in_review', 'changes_requested', 'approved');

-- CreateTable
CREATE TABLE "Edit" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ideaId" TEXT,
    "title" TEXT NOT NULL,
    "status" "EditStatus" NOT NULL DEFAULT 'in_review',
    "approvedVersionId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Edit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditVersion" (
    "id" TEXT NOT NULL,
    "editId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "thumbKey" TEXT,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "durationSec" DOUBLE PRECISION,
    "width" INTEGER,
    "height" INTEGER,
    "uploaded" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditComment" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "parentId" TEXT,
    "userId" TEXT,
    "body" TEXT NOT NULL,
    "timeSec" DOUBLE PRECISION,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Edit_clientId_status_idx" ON "Edit"("clientId", "status");

-- CreateIndex
CREATE INDEX "Edit_ideaId_idx" ON "Edit"("ideaId");

-- CreateIndex
CREATE UNIQUE INDEX "EditVersion_editId_number_key" ON "EditVersion"("editId", "number");

-- CreateIndex
CREATE INDEX "EditComment_versionId_timeSec_idx" ON "EditComment"("versionId", "timeSec");

-- AddForeignKey
ALTER TABLE "Edit" ADD CONSTRAINT "Edit_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Edit" ADD CONSTRAINT "Edit_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Edit" ADD CONSTRAINT "Edit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Edit" ADD CONSTRAINT "Edit_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditVersion" ADD CONSTRAINT "EditVersion_editId_fkey" FOREIGN KEY ("editId") REFERENCES "Edit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditVersion" ADD CONSTRAINT "EditVersion_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditComment" ADD CONSTRAINT "EditComment_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "EditVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditComment" ADD CONSTRAINT "EditComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "EditComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditComment" ADD CONSTRAINT "EditComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditComment" ADD CONSTRAINT "EditComment_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
