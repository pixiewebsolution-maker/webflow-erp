/** Booking emails. Shared layout comes from templates.ts. */

export interface BookingEmailDetails {
  title: string;
  /** Already formatted in the recipient's timezone, e.g. "Monday 16 November 2026, 9:00 AM (Asia/Kolkata)". */
  when: string;
  durationMin: number;
  hostName: string;
  workspaceName: string;
  location?: string | null;
  meetingUrl?: string | null;
}

export interface BookingTemplateData {
  'booking-confirmed': BookingEmailDetails & { inviteeName: string; manageUrl: string };
  'booking-rescheduled': BookingEmailDetails & { inviteeName: string; manageUrl: string };
  'booking-reminder': BookingEmailDetails & { inviteeName: string; manageUrl: string; inLabel: string };
  'booking-cancelled': BookingEmailDetails & { recipientName: string; reason?: string | null; rebookUrl?: string | null };
  'booking-host': BookingEmailDetails & {
    kind: 'new' | 'rescheduled' | 'cancelled';
    inviteeName: string;
    inviteeEmail?: string | null;
    inviteePhone?: string | null;
    answers: { label: string; value: string }[];
    reason?: string | null;
    leadUrl: string;
  };
}

export type BookingTemplate = keyof BookingTemplateData;

type Esc = (s: string) => string;

function details(d: BookingEmailDetails, esc: Esc): string {
  const rows: [string, string][] = [
    ['What', d.title],
    ['When', `${d.when} · ${d.durationMin} min`],
    ['With', d.hostName],
  ];
  if (d.meetingUrl) rows.push(['Join', `<a href="${esc(d.meetingUrl)}" style="color:#2563eb">${esc(d.meetingUrl)}</a>`]);
  else if (d.location) rows.push(['Where', esc(d.location)]);
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;width:100%;border:1px solid #e4e4e7;border-radius:8px">' +
    rows
      .map(
        ([k, v], i) =>
          `<tr><td style="padding:8px 12px;color:#71717a;width:64px;vertical-align:top${i ? ';border-top:1px solid #f4f4f5' : ''}">${k}</td>` +
          `<td style="padding:8px 12px${i ? ';border-top:1px solid #f4f4f5' : ''}">${k === 'Join' ? v : esc(v)}</td></tr>`,
      )
      .join('') +
    '</table>'
  );
}

function detailsText(d: BookingEmailDetails): string {
  return [
    `What: ${d.title}`,
    `When: ${d.when} (${d.durationMin} min)`,
    `With: ${d.hostName}`,
    d.meetingUrl ? `Join: ${d.meetingUrl}` : d.location ? `Where: ${d.location}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface BookingEmailParts {
  subject: string;
  heading: string;
  bodyHtml: string;
  text: string;
  cta?: { label: string; url: string };
  footer: string;
}

export function renderBookingEmail<T extends BookingTemplate>(
  template: T,
  data: BookingTemplateData[T],
  esc: Esc,
): BookingEmailParts {
  switch (template) {
    case 'booking-confirmed': {
      const d = data as BookingTemplateData['booking-confirmed'];
      return {
        subject: `Confirmed: ${d.title} with ${d.hostName}`,
        heading: "You're booked",
        bodyHtml: `Hi ${esc(d.inviteeName)}, your meeting with ${esc(d.workspaceName)} is confirmed.${details(d, esc)}`,
        text: `Hi ${d.inviteeName}, your meeting with ${d.workspaceName} is confirmed.\n\n${detailsText(d)}\n\nReschedule or cancel: ${d.manageUrl}`,
        cta: { label: 'Reschedule or cancel', url: d.manageUrl },
        footer: 'A calendar invite is attached so you can add it to your calendar.',
      };
    }
    case 'booking-rescheduled': {
      const d = data as BookingTemplateData['booking-rescheduled'];
      return {
        subject: `Updated: ${d.title} is now ${d.when}`,
        heading: 'Your meeting has moved',
        bodyHtml: `Hi ${esc(d.inviteeName)}, here is the new time.${details(d, esc)}`,
        text: `Hi ${d.inviteeName}, your meeting has moved.\n\n${detailsText(d)}\n\nReschedule or cancel: ${d.manageUrl}`,
        cta: { label: 'Reschedule or cancel', url: d.manageUrl },
        footer: 'Your calendar invite has been updated.',
      };
    }
    case 'booking-reminder': {
      const d = data as BookingTemplateData['booking-reminder'];
      return {
        subject: `Reminder: ${d.title} ${d.inLabel}`,
        heading: `Your meeting is ${d.inLabel}`,
        bodyHtml: `Hi ${esc(d.inviteeName)}, a quick reminder.${details(d, esc)}`,
        text: `Hi ${d.inviteeName}, your meeting is ${d.inLabel}.\n\n${detailsText(d)}\n\nCan't make it? ${d.manageUrl}`,
        cta: d.meetingUrl ? { label: 'Join meeting', url: d.meetingUrl } : { label: 'Reschedule or cancel', url: d.manageUrl },
        footer: `Can't make it? Reschedule or cancel: ${d.manageUrl}`,
      };
    }
    case 'booking-cancelled': {
      const d = data as BookingTemplateData['booking-cancelled'];
      return {
        subject: `Cancelled: ${d.title} (${d.when})`,
        heading: 'Meeting cancelled',
        bodyHtml:
          `Hi ${esc(d.recipientName)}, this meeting has been cancelled.${details({ ...d, meetingUrl: null }, esc)}` +
          (d.reason ? `<p style="margin-top:12px">Reason: ${esc(d.reason)}</p>` : ''),
        text: `Hi ${d.recipientName}, this meeting has been cancelled.\n\n${detailsText({ ...d, meetingUrl: null })}${d.reason ? `\n\nReason: ${d.reason}` : ''}${d.rebookUrl ? `\n\nBook a new time: ${d.rebookUrl}` : ''}`,
        cta: d.rebookUrl ? { label: 'Book a new time', url: d.rebookUrl } : undefined,
        footer: 'The calendar invite has been cancelled.',
      };
    }
    case 'booking-host': {
      const d = data as BookingTemplateData['booking-host'];
      const verb = d.kind === 'new' ? 'New booking' : d.kind === 'rescheduled' ? 'Booking rescheduled' : 'Booking cancelled';
      const contact = [d.inviteeEmail, d.inviteePhone].filter(Boolean).join(' · ');
      const answers = d.answers.length
        ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;width:100%">' +
          d.answers.map((a) => `<tr><td style="padding:4px 0;color:#71717a;vertical-align:top">${esc(a.label)}</td><td style="padding:4px 0 4px 12px">${esc(a.value)}</td></tr>`).join('') +
          '</table>'
        : '';
      return {
        subject: `${verb}: ${d.inviteeName} · ${d.when}`,
        heading: verb,
        bodyHtml:
          `<strong>${esc(d.inviteeName)}</strong>${contact ? ` (${esc(contact)})` : ''}` +
          `${d.kind === 'cancelled' ? ' cancelled this meeting.' : ''}${details(d, esc)}${answers}` +
          (d.reason ? `<p style="margin-top:12px">Reason: ${esc(d.reason)}</p>` : ''),
        text: `${verb}: ${d.inviteeName}${contact ? ` (${contact})` : ''}\n\n${detailsText(d)}\n${d.answers.map((a) => `${a.label}: ${a.value}`).join('\n')}${d.reason ? `\nReason: ${d.reason}` : ''}\n\nOpen lead: ${d.leadUrl}`,
        cta: { label: 'Open lead', url: d.leadUrl },
        footer: `You're receiving this because you host meetings for ${d.workspaceName}.`,
      };
    }
    default:
      throw new Error(`Unknown booking template: ${String(template)}`);
  }
}
