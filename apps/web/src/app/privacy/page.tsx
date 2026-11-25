import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

// DRAFT: placeholder text so Meta/Google review has a live URL. Replace with a lawyer-reviewed
// policy (your company name, address, contact email, jurisdiction) before launch.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="November 11, 2026">
      <p>
        This policy explains how Wtflo CRM (&quot;we&quot;, &quot;us&quot;) collects, uses and protects information when
        agencies use our CRM and when their customers submit forms or book meetings through it.
      </p>
      <h2>Information we collect</h2>
      <ul>
        <li>Account details: name, email address and password (stored as a secure hash).</li>
        <li>
          Lead data that our customers bring in, including lead form submissions from Meta (Facebook and Instagram)
          lead ads, booking form answers, and WhatsApp messages.
        </li>
        <li>Calendar availability, when a user connects Google Calendar.</li>
        <li>Technical data such as IP address and browser type, used for security and rate limiting.</li>
      </ul>
      <h2>How we use information</h2>
      <ul>
        <li>To provide the CRM: storing leads, scheduling meetings, sending invitations and messages.</li>
        <li>
          To send conversion events to Meta on our customer&apos;s instruction. Personal identifiers in these events
          are hashed before sending.
        </li>
        <li>To secure the service and prevent abuse.</li>
      </ul>
      <p>We do not sell personal information. We do not use lead data for our own marketing.</p>
      <h2>Data from Meta and Google</h2>
      <p>
        Data received through Meta and Google APIs is used only to provide the features our customers enable, and is
        handled in line with the Meta Platform Terms and the Google API Services User Data Policy, including its Limited
        Use requirements.
      </p>
      <h2>Retention and deletion</h2>
      <p>
        Data is kept while the agency&apos;s account is active. Agencies can delete leads at any time. To request deletion
        of your data, including data received from Meta, email us at the address below. We complete deletion requests
        within 30 days.
      </p>
      <h2>Security</h2>
      <p>
        Connections are encrypted with TLS. Access tokens for connected services are encrypted at rest. Access to data
        is limited to members of the agency workspace.
      </p>
      <h2>Contact</h2>
      <p>Questions or deletion requests: privacy@your-domain.com</p>
    </LegalPage>
  );
}
