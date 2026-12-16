import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY, LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

const mail = <a href={`mailto:${COMPANY.email}`} className="underline">{COMPANY.email}</a>;

// Drafted for PIXIE WEBS LLP. Have it reviewed by a lawyer before relying on it.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="December 16, 2026">
      <p>
        These terms are an agreement between you and {COMPANY.legalName} (LLPIN {COMPANY.llpin}), {COMPANY.address}{" "}
        (&quot;we&quot;, &quot;us&quot;), for the use of {COMPANY.product} (&quot;the Service&quot;). By creating an
        account or using the Service, you agree to these terms on behalf of yourself and the business you represent. If
        you do not agree, do not use the Service.
      </p>

      <h2>Who can use the Service</h2>
      <ul>
        <li>You must be at least 18 years old and able to enter into a binding contract.</li>
        <li>The Service is for business use. You confirm you are authorised to act for the business that uses it.</li>
      </ul>

      <h2>Your account and workspace</h2>
      <ul>
        <li>Keep your login details secure. You are responsible for all activity in your workspace.</li>
        <li>Workspace owners and admins control who has access, and are responsible for the people they invite.</li>
        <li>Tell us promptly at {mail} if you suspect unauthorised access.</li>
      </ul>

      <h2>Free trial, plans and payment</h2>
      <ul>
        <li>New workspaces get a free trial. Its length is shown in the Service when you sign up.</li>
        <li>
          After the trial, continued full access needs a paid plan. Without one, the workspace is limited (for example,
          only some leads are visible and editing and booking are turned off) until a plan is chosen.
        </li>
        <li>
          Prices are shown on the billing page before you pay, in Indian rupees, plus GST and other taxes where they
          apply. Plans are charged per workspace, with extra team members charged as shown.
        </li>
        <li>
          Subscriptions renew automatically through Razorpay at the end of each billing period until cancelled. You can
          cancel at any time; access continues until the end of the period already paid for.
        </li>
        <li>
          Payments are non-refundable, including for partly used periods, except where the law requires otherwise or we
          agree in writing.
        </li>
        <li>
          We may change prices with at least 30 days&apos; notice. New prices apply from your next billing period.
        </li>
      </ul>

      <h2>Your data</h2>
      <ul>
        <li>
          You own the leads, contacts and other content you bring into the Service. You give us permission to store and
          process it only to provide the Service to you, as described in our{" "}
          <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </li>
        <li>
          You are responsible for having a lawful basis, and any consent needed, to collect your leads&apos; data and to
          contact them by phone, email, WhatsApp or any other channel.
        </li>
        <li>You can export or delete your workspace data at any time, or ask us to do it for you.</li>
      </ul>

      <h2>Connected services</h2>
      <p>
        The Service can connect to Facebook and Instagram (Meta), Google Calendar, Razorpay and other third-party
        services. Your use of them is also governed by their own terms and policies, which you must follow. We are not
        responsible for those services, their availability, or changes they make that affect the Service.
      </p>

      <h2>Acceptable use</h2>
      <p>You must not:</p>
      <ul>
        <li>send spam or unsolicited messages, or contact people who have not agreed to be contacted;</li>
        <li>break any law, including data protection, consumer protection and telemarketing rules;</li>
        <li>upload malicious code, or try to access accounts, workspaces or data that are not yours;</li>
        <li>interfere with, overload or reverse engineer the Service, or resell it without our written permission.</li>
      </ul>

      <h2>Availability and changes</h2>
      <p>
        We work to keep the Service available and secure, but do not guarantee it will be uninterrupted or error-free.
        We may add, change or remove features. We will give notice of changes that significantly reduce what you have
        paid for.
      </p>

      <h2>Our intellectual property</h2>
      <p>
        The Service, its software and its design belong to us. These terms give you a limited, non-exclusive right to
        use the Service while your account is in good standing. Feedback you send us may be used to improve the Service.
      </p>

      <h2>Suspension and termination</h2>
      <ul>
        <li>You can stop using the Service and close your workspace at any time.</li>
        <li>
          We may suspend or close accounts that break these terms, fail to pay, or put the Service or other users at
          risk. Where reasonable, we will warn you first.
        </li>
        <li>
          After closure, you can ask us for an export of your workspace data within 30 days. After that, we delete it as
          described in our Privacy Policy.
        </li>
      </ul>

      <h2>Disclaimers and limitation of liability</h2>
      <p>
        The Service is provided &quot;as is&quot; and &quot;as available&quot;. To the extent the law allows, we are not
        liable for indirect, incidental or consequential losses, such as lost profits, lost leads or lost business. Our
        total liability for any claim relating to the Service is limited to the amount you paid us in the 12 months
        before the claim.
      </p>

      <h2>Indemnity</h2>
      <p>
        You agree to compensate us for claims, losses and costs arising from your content, your contact with your leads,
        or your breach of these terms or of the law.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        We may update these terms. We will change the date at the top and notify account owners of significant changes
        by email or in the Service. Continuing to use the Service after a change means you accept the updated terms.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by the laws of India. The courts at Ernakulam, Kerala, have exclusive jurisdiction over
        any dispute arising from them.
      </p>

      <h2>Contact</h2>
      <p>
        {COMPANY.legalName}
        <br />
        {COMPANY.address}
        <br />
        Email: {mail}
      </p>
    </LegalPage>
  );
}
