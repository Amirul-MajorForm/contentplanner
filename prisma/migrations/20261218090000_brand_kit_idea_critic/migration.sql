-- AlterTable
ALTER TABLE "Idea" ADD COLUMN     "critique" JSONB,
ADD COLUMN     "critiqueScore" INTEGER,
ADD COLUMN     "critiquedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "BrandKit" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "colors" JSONB NOT NULL DEFAULT '[]',
    "fonts" JSONB NOT NULL DEFAULT '[]',
    "voice" JSONB NOT NULL DEFAULT '{}',
    "imagery" TEXT,
    "guideUrl" TEXT,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "BrandKit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandLogo" (
    "id" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bg" TEXT NOT NULL DEFAULT 'light',
    "width" INTEGER,
    "height" INTEGER,
    "uploaded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandLogo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandKit_clientId_key" ON "BrandKit"("clientId");

-- AddForeignKey
ALTER TABLE "BrandKit" ADD CONSTRAINT "BrandKit_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandLogo" ADD CONSTRAINT "BrandLogo_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "BrandKit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

