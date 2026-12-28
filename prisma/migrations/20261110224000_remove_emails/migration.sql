-- DropIndex
DROP INDEX IF EXISTS "User_email_key";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "email";

-- CreateIndex
CREATE UNIQUE INDEX "User_name_key" ON "User"("name");

-- AlterTable
ALTER TABLE "Patient" DROP COLUMN "email";
