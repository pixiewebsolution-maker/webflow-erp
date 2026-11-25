import type { Metadata } from "next";
import { Suspense } from "react";
import { LegalPage } from "@/components/legal-page";
import { DeletionCode } from "./deletion-code";

export const metadata: Metadata = { title: "Data deletion" };

/** Status page Meta links people to after a data deletion request (see /v1/webhooks/meta/data-deletion). */
export default function DataDeletionPage() {
  return (
    <LegalPage title="Data deletion" updated="November 11, 2026">
      <Suspense>
        <DeletionCode />
      </Suspense>
      <h2>What we delete</h2>
      <p>
        When you remove Wtflo CRM from your Facebook account or ask Facebook to delete your data, we delete the Facebook
        access tokens, Page connections and lead form settings linked to your Facebook account straight away.
      </p>
      <p>
        Leads that an agency has already received belong to that agency&apos;s CRM. To have a lead record deleted, contact
        the agency that collected it, or email us at the address in our Privacy Policy.
      </p>
    </LegalPage>
  );
}
