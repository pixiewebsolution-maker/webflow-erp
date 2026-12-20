import type { Metadata } from "next";
import { COMPANY, LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

const mail = <a href={`mailto:${COMPANY.email}`} className="underline">{COMPANY.email}</a>;

// Drafted for PIXIE WEBS LLP. Have it reviewed by a lawyer before relying on it.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 21, 2026">
      <p>
        {COMPANY.product} (&quot;the Service&quot;) is a customer relationship management tool for agencies and
        businesses. It is operated by {COMPANY.legalName} (LLPIN {COMPANY.llpin}), {COMPANY.address} (&quot;we&quot;,
        &quot;us&quot;). This policy explains what information we handle, why, and the choices you have.
      </p>

      <h2>Our role</h2>
      <ul>
        <li>
          For your own account (your name, email, login and billing details) we decide how the data is used, and we are
          responsible for it.
        </li>
        <li>
          For the leads, contacts and bookings a business keeps in its workspace, that business decides how the data is
          used, and we process it on its behalf. If you are a lead or a customer of a business that uses{" "}
          {COMPANY.product}, please contact that business first. We will help them answer your request.
        </li>
      </ul>

      <h2>Information we collect</h2>
      <ul>
        <li>
          <strong>Account information:</strong> name, email address, password (stored only as a secure hash), workspace
          name, team members you invite, and your settings.
        </li>
        <li>
          <strong>Workspace content:</strong> leads, contact details, notes, tasks, pipeline stages, deal values and
          bookings that you or your team add, import or receive.
        </li>
        <li>
          <strong>Data from Meta (Facebook and Instagram):</strong> when a workspace owner or admin connects Facebook, we
          receive the list of Pages they choose to connect, access tokens for those Pages, the lead forms on them, and
          the answers people submit in those lead forms (such as name, email, phone number and the form&apos;s questions).
        </li>
        <li>
          <strong>Data from Google:</strong> if you sign in with Google, we receive your name, email address and profile
          picture. If you connect Google Calendar, we read your calendars&apos; busy times and events so booking pages
          only offer free slots, and we create, update and cancel calendar events (including Google Meet links) for
          bookings made through the Service.
        </li>
        <li>
          <strong>Booking pages and forms:</strong> when someone books a meeting or submits a form, we collect the
          details they enter, such as name, email, phone number and their answers.
        </li>
        <li>
          <strong>Billing:</strong> payments are processed by Razorpay. We store your plan, subscription status and
          payment references. We never receive or store full card numbers or UPI PINs.
        </li>
        <li>
          <strong>Technical information:</strong> IP address, browser type, device information and logs, used for
          security, rate limiting and fixing problems.
        </li>
      </ul>

      <h2>How we use information</h2>
      <ul>
        <li>To provide the Service: storing and showing leads, assigning them, scheduling meetings, and sending booking
          confirmations, reminders, invitations and account emails.</li>
        <li>To bring new Facebook and Instagram lead ad submissions into the workspace that connected the Page.</li>
        <li>To keep your calendar and bookings in sync, if you connect Google Calendar.</li>
        <li>To manage subscriptions and payments.</li>
        <li>To secure the Service, prevent abuse and spam, and meet legal obligations.</li>
        <li>To contact you about your account, billing and important changes to the Service.</li>
        <li>To measure our own ads, using the Meta Pixel on our homepage and sign-up page (see Cookies below).</li>
      </ul>
      <p>
        We do not sell personal information. We do not use workspace content or lead data for our own marketing, and we
        do not show advertising in the Service.
      </p>

      <h2>Google user data</h2>
      <p>
        {COMPANY.product}&apos;s use and transfer to any other app of information received from Google APIs will adhere
        to the{" "}
        <a
          href="https://developers.google.com/terms/api-services-user-data-policy"
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. In particular:
      </p>
      <ul>
        <li>We use Google Calendar data only to show your availability and manage the bookings you make in the Service.</li>
        <li>We do not use Google user data for advertising, and we do not sell it or transfer it to data brokers.</li>
        <li>
          People do not read your Google data, except with your permission, when needed for security or to investigate
          abuse, or when required by law.
        </li>
        <li>We do not use Google user data to develop, improve or train generalised AI or machine learning models.</li>
      </ul>
      <p>
        You can disconnect Google Calendar at any time from Settings → Integrations, or remove access from your Google
        Account&apos;s security settings. When you disconnect, we revoke our access and delete the stored tokens.
      </p>

      <h2>Meta platform data</h2>
      <p>
        Data received through Meta&apos;s APIs is used only to deliver lead ad submissions to the workspace that
        connected the Page, and is handled in line with the Meta Platform Terms. A workspace admin can turn off any Page
        or form, or disconnect Facebook, at any time.
      </p>
      <p>
        <strong>To delete data we received through Facebook:</strong> remove {COMPANY.product} from your Facebook
        account (Settings &amp; privacy → Settings → Business integrations) and choose to delete your data, or email us
        at {mail}. When you remove the app, Facebook tells us and we stop using your access straight away. When you ask
        for deletion, we delete your Facebook connection, its access tokens and the Page and form details received
        through it, and give you a confirmation code. Lead submissions already delivered to a business&apos;s workspace
        are that business&apos;s records; contact the business to have them deleted.
      </p>

      <h2>Who we share information with</h2>
      <p>We share information only with service providers that help us run the Service, and only as needed:</p>
      <ul>
        <li>DigitalOcean, which hosts our servers and database.</li>
        <li>Meta and Google, when you connect them, to provide the features you turn on.</li>
        <li>Razorpay, to process payments.</li>
        <li>Our email delivery provider, to send account and booking emails.</li>
        <li>Cloudflare, if bot protection is enabled on booking pages.</li>
        <li>
          Meta, through the Meta Pixel on our homepage and sign-up page, to measure our own ads. It is never sent leads,
          bookings, workspace content or Google user data.
        </li>
      </ul>
      <p>
        We may also disclose information when required by law or to protect the rights and safety of our users and the
        Service. If our business is transferred, this policy will continue to apply to your information.
      </p>

      <h2>Cookies</h2>
      <p>
        We use two essential cookies: one keeps you signed in, and a short-lived one protects the Google sign-in step.
      </p>
      <p>
        Our homepage and sign-up page also use the Meta Pixel, which sets advertising cookies. It tells Meta that the
        page was visited or that an account was created, along with the page address, your IP address and browser
        details. Meta may link this to your Facebook or Instagram account, and we use it to measure and improve our own
        ads. We do not send Meta the name, email or other details you type when signing up, and we do not report what
        you do inside the Service or on booking pages. You can block these cookies in your browser and the Service will
        still work, or manage how Meta uses this information in your Facebook or Instagram ad settings.
      </p>

      <h2>Where data is stored</h2>
      <p>
        Data is stored on servers operated by DigitalOcean. Some service providers may process data outside India.
        Where they do, we rely on their contractual and security commitments to protect it.
      </p>

      <h2>How long we keep data</h2>
      <ul>
        <li>We keep account and workspace data while the account is active.</li>
        <li>Businesses can delete leads and other workspace content at any time.</li>
        <li>
          When an account or workspace is closed, or you ask us to delete your data, we delete it within 30 days, and
          from backups within 90 days, unless the law requires us to keep it longer (for example, invoices).
        </li>
      </ul>

      <h2>Security</h2>
      <p>
        All connections use TLS encryption. Passwords are hashed, and access tokens for Meta and Google are encrypted at
        rest. Access to a workspace is limited to its members, and our access is limited to what is needed to run and
        support the Service.
      </p>

      <h2>Your rights</h2>
      <p>
        Subject to applicable law, including India&apos;s Digital Personal Data Protection Act, 2023, you can ask to
        access, correct or delete your personal data, withdraw consent you have given, and raise a grievance with us.
        Email {mail} and we will respond within 30 days. If you are not satisfied with our response, you may complain
        to the Data Protection Board of India.
      </p>

      <h2>Children</h2>
      <p>The Service is meant for businesses and is not intended for anyone under 18.</p>

      <h2>Changes to this policy</h2>
      <p>
        We may update this policy. We will change the date at the top and, for significant changes, notify account
        owners by email or in the Service.
      </p>

      <h2>Contact and grievance officer</h2>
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
