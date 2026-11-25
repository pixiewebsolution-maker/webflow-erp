import type { EmailTemplate } from '@wtflo/shared';
import { renderBookingEmail, type BookingTemplate, type BookingTemplateData } from './booking-templates.js';

export interface NewLeadData {
  recipientName: string;
  leadName: string;
  sourceLabel: string;
  formName?: string | null;
  answers: { label: string; value: string }[];
  /** False when nobody owns the lead yet (sent to admins). */
  assigned: boolean;
  leadUrl: string;
  workspaceName: string;
}

export interface TemplateData extends BookingTemplateData {
  'new-lead': NewLeadData;
  'verify-email': { name: string; url: string };
  'reset-password': { name: string; url: string };
  invitation: { inviterName: string; workspaceName: string; role: string; url: string };
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(opts: { heading: string; body: string; ctaLabel?: string; ctaUrl?: string; footer: string }) {
  const url = opts.ctaUrl ? escapeHtml(opts.ctaUrl) : null;
  const cta = url
    ? `<tr><td style="padding-bottom:24px"><a href="${url}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(opts.ctaLabel ?? 'Open')}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#71717a">If the button doesn't work, copy this link into your browser:<br><a href="${url}" style="color:#52525b;word-break:break-all">${url}</a></td></tr>`
    : '';
  return `<!doctype html>
<html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:18px;font-weight:700;padding-bottom:24px">Wtflo CRM</td></tr>
<tr><td style="font-size:20px;font-weight:600;padding-bottom:12px">${escapeHtml(opts.heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#3f3f46;padding-bottom:24px">${opts.body}</td></tr>
${cta}
<tr><td style="font-size:12px;color:#a1a1aa;padding-top:24px">${escapeHtml(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

export function renderEmail<T extends EmailTemplate>(template: T, data: TemplateData[T]): RenderedEmail {
  switch (template) {
    case 'verify-email': {
      const d = data as TemplateData['verify-email'];
      return {
        subject: 'Confirm your email for Wtflo CRM',
        html: layout({
          heading: `Welcome, ${d.name}`,
          body: 'Please confirm your email address to finish setting up your account.',
          ctaLabel: 'Confirm email',
          ctaUrl: d.url,
          footer: "This link expires in 24 hours. If you didn't sign up, you can ignore this email.",
        }),
        text: `Welcome, ${d.name}\n\nConfirm your email: ${d.url}\n\nThis link expires in 24 hours.`,
      };
    }
    case 'reset-password': {
      const d = data as TemplateData['reset-password'];
      return {
        subject: 'Reset your Wtflo CRM password',
        html: layout({
          heading: 'Reset your password',
          body: `Hi ${escapeHtml(d.name)}, we received a request to reset your password.`,
          ctaLabel: 'Choose a new password',
          ctaUrl: d.url,
          footer: "This link expires in 1 hour. If you didn't ask for this, you can ignore this email.",
        }),
        text: `Hi ${d.name},\n\nReset your password: ${d.url}\n\nThis link expires in 1 hour.`,
      };
    }
    case 'invitation': {
      const d = data as TemplateData['invitation'];
      return {
        subject: `${d.inviterName} invited you to ${d.workspaceName} on Wtflo CRM`,
        html: layout({
          heading: `Join ${d.workspaceName}`,
          body: `${escapeHtml(d.inviterName)} invited you to join <strong>${escapeHtml(d.workspaceName)}</strong> as ${escapeHtml(d.role.toLowerCase())}.`,
          ctaLabel: 'Accept invitation',
          ctaUrl: d.url,
          footer: 'This invitation expires in 7 days.',
        }),
        text: `${d.inviterName} invited you to join ${d.workspaceName} as ${d.role.toLowerCase()}.\n\nAccept: ${d.url}\n\nThis invitation expires in 7 days.`,
      };
    }
    case 'new-lead': {
      const d = data as NewLeadData;
      const rows = d.answers
        .map((a) => `<tr><td style="padding:4px 12px 4px 0;color:#71717a;vertical-align:top">${escapeHtml(a.label)}</td><td style="padding:4px 0">${escapeHtml(a.value)}</td></tr>`)
        .join('');
      return {
        subject: `New lead: ${d.leadName}${d.formName ? ` (${d.formName})` : ''}`,
        html: layout({
          heading: `New lead: ${d.leadName}`,
          body:
            `Hi ${escapeHtml(d.recipientName)}, a new lead just came in from your ${escapeHtml(d.sourceLabel)}${d.formName ? ` form <strong>${escapeHtml(d.formName)}</strong>` : ''}.` +
            (d.assigned ? ' It is assigned to you.' : ' Nobody owns it yet.') +
            (rows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px">${rows}</table>` : ''),
          ctaLabel: 'Open lead',
          ctaUrl: d.leadUrl,
          footer: `Fast follow-up wins deals. Sent by ${d.workspaceName} on Wtflo CRM.`,
        }),
        text: [
          `New lead: ${d.leadName}${d.formName ? ` (${d.formName})` : ''}`,
          '',
          ...d.answers.map((a) => `${a.label}: ${a.value}`),
          '',
          `Open lead: ${d.leadUrl}`,
        ].join('\n'),
      };
    }
    case 'booking-confirmed':
    case 'booking-rescheduled':
    case 'booking-reminder':
    case 'booking-cancelled':
    case 'booking-host': {
      const p = renderBookingEmail(template as BookingTemplate, data as BookingTemplateData[BookingTemplate], escapeHtml);
      return {
        subject: p.subject,
        html: layout({ heading: p.heading, body: p.bodyHtml, ctaLabel: p.cta?.label, ctaUrl: p.cta?.url, footer: p.footer }),
        text: p.text,
      };
    }
    default:
      template satisfies never;
      throw new Error(`Unknown email template: ${String(template)}`);
  }
}
