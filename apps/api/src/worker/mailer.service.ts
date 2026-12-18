import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import type { RenderedEmail } from '../mail/templates.js';

/**
 * Sends email over SMTP. With no SMTP_HOST configured (local development),
 * emails are printed to the console instead, including their links.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transport: Transporter;
  private readonly consoleMode: boolean;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.consoleMode = !env.SMTP_HOST && !env.RESEND_API_KEY;
    this.transport = this.consoleMode
      ? nodemailer.createTransport({ jsonTransport: true })
      : env.RESEND_API_KEY
        ? // Resend over SMTP: the API key is the password, the user name is always "resend".
          // Port 2465 (TLS), not 465: cloud hosts such as DigitalOcean block 25, 465 and 587.
          nodemailer.createTransport({
            host: 'smtp.resend.com',
            port: 2465,
            secure: true,
            auth: { user: 'resend', pass: env.RESEND_API_KEY },
          })
        : nodemailer.createTransport({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
          });
    if (this.consoleMode) this.logger.warn('No SMTP_HOST or RESEND_API_KEY: emails will be printed to this console');
    else if (env.RESEND_API_KEY) this.logger.log('Sending email through Resend');
  }

  async send(
    to: string,
    email: RenderedEmail,
    ics?: { method: 'REQUEST' | 'CANCEL'; content: string },
  ): Promise<string | undefined> {
    const info = await this.transport.sendMail({
      from: this.env.MAIL_FROM,
      to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(ics ? { icalEvent: { method: ics.method, filename: 'invite.ics', content: ics.content } } : {}),
    });
    if (this.consoleMode) {
      const invite = ics ? `\n[Calendar invite attached: ${ics.method}]` : '';
      this.logger.log(`\n--- EMAIL to ${to} ---\nSubject: ${email.subject}${invite}\n\n${email.text}\n--- END EMAIL ---`);
    }
    return info.messageId;
  }
}
