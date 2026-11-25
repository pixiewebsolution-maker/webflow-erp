-- Company logo on workspaces.
ALTER TABLE "Workspace" ADD COLUMN "logoUrl" TEXT;

-- Name and email from step 1 of sign-up.
CREATE TABLE "SignupLead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "SignupLead_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SignupLead_email_key" ON "SignupLead"("email");
