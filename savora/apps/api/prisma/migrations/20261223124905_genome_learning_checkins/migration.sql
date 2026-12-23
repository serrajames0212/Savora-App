-- AlterTable
ALTER TABLE "MealLog" ADD COLUMN     "chosenByMe" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "dish" TEXT,
ADD COLUMN     "occasion" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "TasteAnswers" ADD COLUMN     "firstCompletedAt" TIMESTAMP(3),
ADD COLUMN     "redoUsedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "placeId" TEXT,
    "placeName" TEXT,
    "cuisine" TEXT,
    "recipeId" TEXT,
    "recipeTitle" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "mealLogId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CheckIn_userId_status_idx" ON "CheckIn"("userId", "status");
