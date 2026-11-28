import nodemailer, { type Transporter } from 'nodemailer';
import { NotificationChannelEnum } from '../../domain/enums';
import type { INotification } from '../../domain/patterns';

/** Product: simulated e-mail dispatch (console only). */
export class EmailNotification implements INotification {
  readonly channel = NotificationChannelEnum.EMAIL;

  send(recipient: string, message: string): void {
    console.log(`[EMAIL] -> ${recipient}: ${message}`);
  }
}

export interface SmtpOptions {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  /** Whether this address may get a real message; others (seeded test users) are console-only. */
  canDeliver: (email: string) => boolean;
}

/**
 * Product: real e-mail over SMTP for allow-listed recipients only. Always logs like the simulated
 * version; sending is fire-and-forget and a failure is only logged, so it can never break a request.
 */
export class SmtpEmailNotification extends EmailNotification {
  constructor(
    private readonly transporter: Transporter,
    private readonly opts: SmtpOptions,
  ) {
    super();
  }

  override send(recipient: string, message: string): void {
    super.send(recipient, message);
    if (!this.opts.canDeliver(recipient)) return;
    const [subject, ...rest] = message.split(' - ');
    this.transporter
      .sendMail({ from: this.opts.from, to: recipient, subject, text: rest.join(' - ') || message })
      .then((info) =>
        console.log(
          `[SMTP]  delivered to ${recipient} | accepted=${(info.accepted ?? []).join(',') || '-'} rejected=${(info.rejected ?? []).join(',') || '-'} | ${info.response}`,
        ),
      )
      .catch((e: unknown) => console.error(`[SMTP]  failed for ${recipient}:`, e instanceof Error ? e.message : e));
  }
}

/** Product: simulated push dispatch. */
export class PushNotification implements INotification {
  readonly channel = NotificationChannelEnum.PUSH;

  send(recipient: string, message: string): void {
    console.log(`[PUSH]  -> ${recipient}: ${message}`);
  }
}

/** Creator: subclasses decide which concrete INotification is produced (Factory Method). */
export abstract class NotificationFactory {
  abstract createNotification(): INotification;

  sendNotification(recipient: string, message: string): INotification {
    const notification = this.createNotification();
    notification.send(recipient, message);
    return notification;
  }
}

export class EmailNotificationFactory extends NotificationFactory {
  private readonly transporter?: Transporter;

  /** Pass SMTP options to enable real delivery; without them e-mails are only simulated. */
  constructor(private readonly smtp?: SmtpOptions) {
    super();
    if (smtp?.host) {
      this.transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      });
    }
  }

  createNotification(): INotification {
    return this.transporter && this.smtp
      ? new SmtpEmailNotification(this.transporter, this.smtp)
      : new EmailNotification();
  }
}

export class PushNotificationFactory extends NotificationFactory {
  createNotification(): INotification {
    return new PushNotification();
  }
}
