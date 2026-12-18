-- AlterTable
ALTER TABLE "DietaryProfile" ADD COLUMN     "allergies" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "noneConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "CulinaryIdentityGenome" ADD COLUMN     "engineVersion" TEXT,
ADD COLUMN     "identitySlug" TEXT,
ADD COLUMN     "secondarySlug" TEXT,
ADD COLUMN     "traits" JSONB;

-- AlterTable
ALTER TABLE "FlavorGenome" ADD COLUMN     "confidence" JSONB,
ADD COLUMN     "engineVersion" TEXT,
ADD COLUMN     "textures" JSONB;

-- AlterTable
ALTER TABLE "GeneratedRecipe" ADD COLUMN     "equipment" JSONB,
ADD COLUMN     "fingerprintHash" TEXT,
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'anthropic',
ADD COLUMN     "sensoryCues" JSONB,
ADD COLUMN     "servings" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "substitutions" JSONB,
ADD COLUMN     "titleKey" TEXT;

-- AlterTable
ALTER TABLE "MealLog" ADD COLUMN     "company" TEXT,
ADD COLUMN     "cuisine" TEXT,
ADD COLUMN     "feedbackText" TEXT,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'cooked',
ADD COLUMN     "memory" TEXT,
ADD COLUMN     "placeId" TEXT,
ADD COLUMN     "placeName" TEXT,
ADD COLUMN     "reaction" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "wouldHaveAgain" BOOLEAN;

-- AlterTable
ALTER TABLE "ShoppingItem" ADD COLUMN     "aisle" TEXT,
ADD COLUMN     "manual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "quantity" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "RestaurantReview" ADD COLUMN     "showIdentity" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TasteAnswers" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "answers" JSONB NOT NULL,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TasteAnswers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "answers" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TasteEvidence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT,
    "dimension" TEXT NOT NULL,
    "delta" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "engineVersion" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TasteEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Place" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerPlaceId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "neighbourhood" TEXT,
    "city" TEXT,
    "country" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "cuisine" TEXT,
    "types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "priceLevel" INTEGER,
    "rating" DOUBLE PRECISION,
    "ratingCount" INTEGER,
    "businessStatus" TEXT,
    "hours" JSONB,
    "timeZone" TEXT,
    "website" TEXT,
    "mapsUrl" TEXT,
    "phone" TEXT,
    "reservationUrl" TEXT,
    "photos" JSONB,
    "attributes" JSONB,
    "attribution" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Place_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscoverySession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "city" JSONB NOT NULL,
    "params" JSONB NOT NULL,
    "placeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seenIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "providerNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoverySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CookProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "servings" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CookProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestKey" (
    "key" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestKey_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "props" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedWebhook" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBlock" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TasteAnswers_userId_key" ON "TasteAnswers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingProgress_userId_key" ON "OnboardingProgress"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TasteEvidence_idempotencyKey_key" ON "TasteEvidence"("idempotencyKey");

-- CreateIndex
CREATE INDEX "TasteEvidence_userId_revokedAt_idx" ON "TasteEvidence"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "TasteEvidence_userId_sourceId_idx" ON "TasteEvidence"("userId", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Place_provider_providerPlaceId_key" ON "Place"("provider", "providerPlaceId");

-- CreateIndex
CREATE INDEX "DiscoverySession_userId_createdAt_idx" ON "DiscoverySession"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CookProgress_userId_recipeId_key" ON "CookProgress"("userId", "recipeId");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_name_createdAt_idx" ON "AnalyticsEvent"("name", "createdAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_userId_createdAt_idx" ON "AnalyticsEvent"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserBlock_userId_blockedId_key" ON "UserBlock"("userId", "blockedId");

-- CreateIndex
CREATE INDEX "GeneratedRecipe_userId_createdAt_idx" ON "GeneratedRecipe"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "GeneratedRecipe_userId_fingerprintHash_idx" ON "GeneratedRecipe"("userId", "fingerprintHash");

-- CreateIndex
CREATE INDEX "GeneratedRecipe_userId_titleKey_idx" ON "GeneratedRecipe"("userId", "titleKey");

-- Legacy data: collapse exact duplicate favourites (same user, type, item) before
-- adding the unique index. Keeps the earliest save. No other data is touched.
DELETE FROM "Favorite" f USING "Favorite" g
WHERE f."userId" = g."userId" AND f."itemType" = g."itemType" AND f."itemId" = g."itemId"
  AND (f."savedAt" > g."savedAt" OR (f."savedAt" = g."savedAt" AND f."id" > g."id"));

-- CreateIndex
CREATE UNIQUE INDEX "Favorite_userId_itemType_itemId_key" ON "Favorite"("userId", "itemType", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "MealLog_idempotencyKey_key" ON "MealLog"("idempotencyKey");

-- CreateIndex
CREATE INDEX "MealLog_userId_loggedAt_idx" ON "MealLog"("userId", "loggedAt");

-- AddForeignKey
ALTER TABLE "TasteAnswers" ADD CONSTRAINT "TasteAnswers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingProgress" ADD CONSTRAINT "OnboardingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TasteEvidence" ADD CONSTRAINT "TasteEvidence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

