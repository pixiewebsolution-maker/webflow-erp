-- Free access given by a platform admin
ALTER TABLE "Workspace" ADD COLUMN "freeAccessAt" TIMESTAMP(3),
ADD COLUMN "freeAccessUntil" TIMESTAMP(3),
ADD COLUMN "freeAccessNote" TEXT;

-- Free access promised to emails that haven't signed up yet
CREATE TABLE "FreeAccessInvite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "months" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),
    "workspaceId" TEXT,

    CONSTRAINT "FreeAccessInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FreeAccessInvite_email_key" ON "FreeAccessInvite"("email");
