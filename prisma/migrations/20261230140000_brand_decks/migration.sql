-- CreateTable
CREATE TABLE "BrandDeck" (
    "id" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploaded" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandDeck_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "BrandDeck" ADD CONSTRAINT "BrandDeck_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "BrandKit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandDeck" ADD CONSTRAINT "BrandDeck_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

