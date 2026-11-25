import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

// DRAFT: placeholder text. Replace with lawyer-reviewed terms before launch.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="November 11, 2026">
      <p>
        These terms govern your use of Wtflo CRM. By creating an account you agree to them on behalf of yourself and the
        agency you represent.
      </p>
      <h2>Your account</h2>
      <ul>
        <li>You are responsible for keeping your login details secure and for activity in your workspace.</li>
        <li>You must have the right to add the people you invite to your workspace.</li>
      </ul>
      <h2>Your data and your customers&apos; data</h2>
      <ul>
        <li>You own the lead and customer data you bring into Wtflo CRM.</li>
        <li>
          You are responsible for having a lawful basis and any consent needed to collect, store and contact your leads,
          including by WhatsApp and email.
        </li>
        <li>You must follow the terms of connected platforms, including Meta, Google and WhatsApp.</li>
      </ul>
      <h2>Acceptable use</h2>
      <p>
        Do not use the service to send spam, to break the law, or to interfere with the service or other customers.
      </p>
      <h2>Service changes and availability</h2>
      <p>
        We work to keep the service available but do not guarantee it will be uninterrupted. We may change features
        over time and will give notice of material changes.
      </p>
      <h2>Termination</h2>
      <p>
        You can stop using the service at any time. We may suspend accounts that break these terms. On request, we will
        export or delete your workspace data.
      </p>
      <h2>Contact</h2>
      <p>legal@your-domain.com</p>
    </LegalPage>
  );
}
