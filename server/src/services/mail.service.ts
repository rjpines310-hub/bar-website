import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';

let transporter: Transporter | null = null;
if (env.smtpEnabled) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? 587,
    secure: (env.SMTP_PORT ?? 587) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#0b0a08;font-family:Helvetica,Arial,sans-serif;color:#e9e2d4">
  <div style="max-width:560px;margin:0 auto;padding:40px 28px">
    <p style="letter-spacing:.3em;font-size:11px;color:#c9a45c;text-transform:uppercase;margin:0 0 24px">The Gilded Hour</p>
    <h1 style="font-family:Georgia,serif;font-weight:400;font-size:28px;margin:0 0 20px;color:#f5efe3">${escape(title)}</h1>
    ${body}
    <p style="margin-top:40px;font-size:12px;color:#8a8170">Please drink responsibly.</p>
  </div></body></html>`;
}

/** Sends mail when SMTP is configured; otherwise logs (development). Never throws. */
export async function sendMail(to: string, subject: string, title: string, rows: [string, string][], intro: string) {
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 0;color:#8a8170;font-size:13px;width:140px">${escape(k)}</td><td style="padding:8px 0;font-size:14px">${escape(v)}</td></tr>`,
    )
    .join('');
  const html = layout(title, `<p style="line-height:1.6">${escape(intro)}</p><table style="width:100%;border-top:1px solid #2a261f;margin-top:16px">${table}</table>`);
  const text = `${intro}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`;

  if (!transporter) {
    if (!env.isTest) console.info(`[mail:dev] to=${to} subject="${subject}"\n${text}`);
    return;
  }
  try {
    await transporter.sendMail({ from: env.SMTP_FROM, to, subject, html, text });
  } catch (err) {
    console.error('[mail] failed to send', err);
  }
}
