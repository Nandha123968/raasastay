import crypto from 'node:crypto';
import { connect } from 'cloudflare:sockets';
import {
  formatWorkerBookingDate,
  formatWorkerVoucherINR,
  generateWorkerVoucherPdf,
  getSafeWorkerVoucherFilename,
  resolveWorkerAddOnLabels,
  type WorkerVoucherBooking,
} from './voucherPdf.ts';

export interface WorkerEmailEnv {
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_SECURE?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_FROM?: string;
  SMTP_ADMIN_BCC?: string;
  GMAIL_USER?: string;
  GMAIL_APP_PASSWORD?: string;
  RESEND_API_KEY?: string;
  SUPABASE_URL?: string;
  SESSION_SECRET?: string;
}

export interface WorkerEmailResult {
  sent: boolean;
  configured: boolean;
  recipient: string;
  filename: string;
  messageId?: string;
  errorCode?:
    | 'UNCONFIGURED'
    | 'INVALID_EMAIL'
    | 'SMTP_AUTH_FAILED'
    | 'SMTP_CONNECTION_FAILED'
    | 'DELIVERY_FAILED';
  message: string;
}

export interface WorkerSmtpPublicStatus {
  configured: boolean;
  provider: 'gmail' | 'smtp' | 'unconfigured';
  fromEmail: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function extractEmailAddress(fromHeader: string, fallback: string): string {
  const match = fromHeader.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (match?.[1]) return match[1].trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromHeader.trim())) return fromHeader.trim();
  return fallback.trim();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function wrapBase64Lines(b64: string): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

function buildConfirmationEmailParts(booking: WorkerVoucherBooking): {
  subject: string;
  text: string;
  html: string;
} {
  const safeCode = stripHeaderBreaks(booking.confirmationCode || 'RS-CONFIRMED');
  const safeStayTitle = stripHeaderBreaks(booking.stayTitle || 'Raasa Stays Residence');
  const safeGuestName = escapeHtml(booking.guestName || 'Valued Guest');
  const safeStayHtml = escapeHtml(safeStayTitle);
  const safeLocationHtml = escapeHtml(booking.stayLocation || 'Bengaluru');
  const safePhoneHtml = escapeHtml(booking.guestPhone || 'Not provided');
  const checkInPretty = formatWorkerBookingDate(booking.checkIn);
  const checkOutPretty = formatWorkerBookingDate(booking.checkOut);
  const totalPretty = formatWorkerVoucherINR(booking.quote.totalAmount);
  const addOns = resolveWorkerAddOnLabels(booking.selectedAddOns);

  const subject = `Booking Confirmed (${safeCode}) - ${safeStayTitle} | Raasa Stays`;

  const text = [
    `Dear ${booking.guestName},`,
    '',
    'Your reservation with Raasa Stays is confirmed!',
    '',
    `Booking ID: ${safeCode}`,
    `Residence: ${safeStayTitle} (${booking.stayLocation})`,
    `Check-In: ${checkInPretty} (from 2:00 PM IST)`,
    `Check-Out: ${checkOutPretty} (by 11:00 AM IST)`,
    `Duration: ${booking.quote.nights} ${booking.quote.nights === 1 ? 'night' : 'nights'}`,
    `Guests: ${booking.guests}`,
    `Contact Phone: ${booking.guestPhone || 'Not provided'}`,
    addOns.length > 0 ? `Selected Add-Ons: ${addOns.join(', ')}` : '',
    `Total Confirmed Tariff (incl. GST): ${totalPretty}`,
    '',
    'Your official PDF Booking Confirmation Voucher is attached to this email.',
    '',
    'Warm regards,',
    'Raasa Stays Bookings Desk - Bengaluru',
    'Bookings: bookings@raasastays.com | Support: support@raasastays.com | www.raasastays.com',
  ]
    .filter(Boolean)
    .join('\r\n');

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background-color:#0B0D0C;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141413;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #C6A156;">
    <tr>
      <td style="background:#0B0E0D;padding:28px 28px 24px;border-bottom:3px solid #DFC07C;">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#DFC07C;font-weight:700;">Raasa Stays · Bengaluru</div>
        <h1 style="margin:8px 0 4px;font-family:Georgia,serif;font-size:24px;color:#FAF8F4;font-weight:600;">Reservation Confirmed</h1>
        <div style="font-size:13px;color:#D8D2C5;">Booking ID: <strong style="color:#DFC07C;">${escapeHtml(safeCode)}</strong></div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Dear <strong>${safeGuestName}</strong>,</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#44423C;">
          Thank you for booking with <strong>Raasa Stays</strong>. Your sanctuary stay at <strong>${safeStayHtml}</strong> (${safeLocationHtml}) is confirmed. Your official PDF booking voucher is attached to this email.
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF8F4;border:1px solid #DFD7C6;margin-bottom:20px;">
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;width:40%;">Booking ID</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:700;color:#8A6724;">${escapeHtml(safeCode)}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Residence</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${safeStayHtml}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Check-In</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${escapeHtml(checkInPretty)} · From 2:00 PM IST</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Check-Out</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${escapeHtml(checkOutPretty)} · By 11:00 AM IST</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Guests &amp; Duration</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;color:#141413;">${booking.guests} ${booking.guests === 1 ? 'Guest' : 'Guests'} · ${booking.quote.nights} ${booking.quote.nights === 1 ? 'Night' : 'Nights'}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Contact Phone</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;color:#141413;">${safePhoneHtml}</td>
          </tr>
          <tr>
            <td style="padding:14px 16px;background:#0B0E0D;font-size:12px;color:#E8DEC8;font-weight:600;text-transform:uppercase;letter-spacing:1px;">Total Tariff (Incl. GST)</td>
            <td style="padding:14px 16px;background:#0B0E0D;font-size:15px;color:#DFC07C;font-weight:700;">${escapeHtml(totalPretty)}</td>
          </tr>
        </table>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#5C5850;">
          Support: <a href="mailto:support@raasastays.com" style="color:#0B0E0D;font-weight:600;">support@raasastays.com</a> · Bookings: <a href="mailto:bookings@raasastays.com" style="color:#0B0E0D;font-weight:600;">bookings@raasastays.com</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function buildDotStuffedMimeMessage(params: {
  fromHeader: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  filename: string;
  pdfBytes: Uint8Array;
}): { messageId: string; dotStuffedMimeBody: string } {
  const messageId = `<${crypto.randomUUID()}@raasastays.com>`;
  const mixedBoundary = `raasa_mixed_${crypto.randomUUID().replace(/-/g, '')}`;
  const altBoundary = `raasa_alt_${crypto.randomUUID().replace(/-/g, '')}`;
  const encodedSubject = `=?UTF-8?B?${utf8ToBase64(stripHeaderBreaks(params.subject))}?=`;
  const pdfBase64 = wrapBase64Lines(bytesToBase64(params.pdfBytes));

  const mimeLines = [
    `From: ${stripHeaderBreaks(params.fromHeader)}`,
    `To: <${params.to}>`,
    'Reply-To: support@raasastays.com',
    `Subject: ${encodedSubject}`,
    `Message-ID: ${messageId}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(utf8ToBase64(params.text)),
    '',
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(utf8ToBase64(params.html)),
    '',
    `--${altBoundary}--`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: application/pdf; name="${params.filename}"`,
    `Content-Disposition: attachment; filename="${params.filename}"`,
    'Content-Transfer-Encoding: base64',
    '',
    pdfBase64,
    '',
    `--${mixedBoundary}--`,
  ];

  const dotStuffedMimeBody = mimeLines
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');

  return { messageId, dotStuffedMimeBody };
}

async function sendViaSupabaseSmtpRelay(params: {
  supabaseUrl: string;
  relaySecret: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  fromHeader: string;
  to: string;
  bcc?: string;
  subject: string;
  text: string;
  html: string;
  filename: string;
  pdfBytes: Uint8Array;
}): Promise<string> {
  const { messageId, dotStuffedMimeBody } = buildDotStuffedMimeMessage(params);
  const envelopeFrom = extractEmailAddress(params.fromHeader, params.user);
  const cleanBcc = params.bcc ? extractEmailAddress(params.bcc, '') : '';

  const bodyJson = JSON.stringify({
    host: params.host,
    port: params.port,
    user: params.user,
    pass: params.pass,
    envelopeFrom,
    to: params.to,
    bcc: cleanBcc || undefined,
    messageId,
    dotStuffedMimeBody,
  });

  const timestamp = String(Date.now());
  const signature = crypto
    .createHmac('sha256', params.relaySecret)
    .update(`${timestamp}.${bodyJson}`)
    .digest('hex');

  const endpoint = `${params.supabaseUrl.replace(/\/+$/, '')}/functions/v1/send-booking-email`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Raasa-Timestamp': timestamp,
      'X-Raasa-Signature': signature,
    },
    body: bodyJson,
    signal: AbortSignal.timeout(12_000),
  });

  const parsed = (await res.json().catch(() => null)) as {
    ok?: boolean;
    code?: string;
    error?: string;
    messageId?: string;
  } | null;

  if (!res.ok || !parsed?.ok) {
    const err = new Error(parsed?.error || `RELAY_HTTP_${res.status}`);
    (err as Error & { code?: string }).code = parsed?.code || 'DELIVERY_FAILED';
    throw err;
  }

  return parsed.messageId || messageId;
}

function getRuntimeMailConfig(env: WorkerEmailEnv) {
  const smtpHost = (env.SMTP_HOST || '').trim();
  const smtpUser = (env.SMTP_USER || '').trim();
  const smtpPass = (env.SMTP_PASS || '').trim();
  const gmailUser = (env.GMAIL_USER || '').trim();
  const gmailPass = (env.GMAIL_APP_PASSWORD || '').trim();
  const resendKey = (env.RESEND_API_KEY || '').trim();

  if (smtpHost && smtpUser && smtpPass) {
    const rawPort = Number(env.SMTP_PORT || 465);
    // Avoid port 25 on Workers (blocked outbound); default to 465 implicit TLS
    const port = Number.isFinite(rawPort) && rawPort !== 25 ? rawPort : 465;
    const implicitTls = env.SMTP_SECURE === 'true' || port === 465;
    return {
      configured: true as const,
      provider: 'smtp' as const,
      host: smtpHost,
      port,
      implicitTls,
      user: smtpUser,
      pass: smtpPass,
      from: (env.SMTP_FROM || `Raasa Stays Bookings <${smtpUser}>`).trim(),
      bcc: (env.SMTP_ADMIN_BCC || '').trim(),
      resendKey,
    };
  }

  if (gmailUser && gmailPass) {
    return {
      configured: true as const,
      provider: 'gmail' as const,
      host: 'smtp.gmail.com',
      port: 465,
      implicitTls: true,
      user: gmailUser,
      pass: gmailPass,
      from: (env.SMTP_FROM || `Raasa Stays Bookings <${gmailUser}>`).trim(),
      bcc: (env.SMTP_ADMIN_BCC || '').trim(),
      resendKey,
    };
  }

  return {
    configured: Boolean(resendKey),
    provider: resendKey ? ('smtp' as const) : ('unconfigured' as const),
    host: '',
    port: 465,
    implicitTls: true,
    user: (env.SMTP_USER || 'bookings@raasastays.com').trim(),
    pass: '',
    from: (env.SMTP_FROM || 'Raasa Stays Bookings <bookings@raasastays.com>').trim(),
    bcc: (env.SMTP_ADMIN_BCC || '').trim(),
    resendKey,
  };
}

export function getWorkerSmtpStatus(env: WorkerEmailEnv): WorkerSmtpPublicStatus {
  const cfg = getRuntimeMailConfig(env);
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    fromEmail: cfg.configured ? extractEmailAddress(cfg.from, cfg.user) : null,
  };
}

async function sendViaSmtpSocket(params: {
  host: string;
  port: number;
  implicitTls: boolean;
  user: string;
  pass: string;
  fromHeader: string;
  to: string;
  bcc?: string;
  subject: string;
  text: string;
  html: string;
  filename: string;
  pdfBytes: Uint8Array;
}): Promise<string> {
  const socket = connect(
    { hostname: params.host, port: params.port },
    {
      secureTransport: params.implicitTls ? 'on' : 'starttls',
      allowHalfOpen: false,
    }
  );

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let activeSocket = socket;
  let reader = activeSocket.readable.getReader();
  let writer = activeSocket.writable.getWriter();
  let buffer = '';

  const readSmtpResponse = async (): Promise<{ code: number; full: string }> => {
    while (true) {
      const lines = buffer.split('\r\n');
      for (let i = 0; i < lines.length - 1; i += 1) {
        const line = lines[i];
        // Final line of an SMTP response has a space after the 3-digit status code (e.g. "250 OK")
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
          const consumed = lines.slice(0, i + 1).join('\r\n');
          buffer = lines.slice(i + 1).join('\r\n');
          return { code: Number(line.slice(0, 3)), full: consumed };
        }
      }
      const { value, done } = await reader.read();
      if (done) {
        throw new Error(`ESMTP_EOF: Unexpected connection close (${buffer.trim()})`);
      }
      buffer += decoder.decode(value, { stream: true });
    }
  };

  const sendLine = async (line: string, expectedCodes: number[]) => {
    await writer.write(encoder.encode(`${line}\r\n`));
    const res = await readSmtpResponse();
    if (!expectedCodes.includes(res.code)) {
      const err = new Error(`SMTP_${res.code}: ${res.full}`);
      (err as Error & { code?: string }).code =
        res.code === 535 || res.code === 534 ? 'EAUTH' : `SMTP_${res.code}`;
      throw err;
    }
    return res;
  };

  try {
    await activeSocket.opened;
    const greeting = await readSmtpResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP_GREETING_${greeting.code}`);
    }

    await sendLine('EHLO raasastays.com', [250]);

    if (!params.implicitTls) {
      await sendLine('STARTTLS', [220]);
      reader.releaseLock();
      writer.releaseLock();
      activeSocket = activeSocket.startTls();
      reader = activeSocket.readable.getReader();
      writer = activeSocket.writable.getWriter();
      buffer = '';
      await sendLine('EHLO raasastays.com', [250]);
    }

    await sendLine('AUTH LOGIN', [334]);
    await sendLine(utf8ToBase64(params.user), [334]);
    await sendLine(utf8ToBase64(params.pass), [235]);

    const envelopeFrom = extractEmailAddress(params.fromHeader, params.user);
    await sendLine(`MAIL FROM:<${envelopeFrom}>`, [250]);
    await sendLine(`RCPT TO:<${params.to}>`, [250, 251]);

    const cleanBcc = params.bcc ? extractEmailAddress(params.bcc, '') : '';
    if (
      cleanBcc &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanBcc) &&
      cleanBcc.toLowerCase() !== params.to.toLowerCase()
    ) {
      try {
        await sendLine(`RCPT TO:<${cleanBcc}>`, [250, 251]);
      } catch {
        // Never fail primary guest delivery if optional BCC mailbox rejects
      }
    }

    await sendLine('DATA', [354]);

    const { messageId, dotStuffedMimeBody } = buildDotStuffedMimeMessage(params);
    await sendLine(`${dotStuffedMimeBody}\r\n.`, [250]);
    try {
      await writer.write(encoder.encode('QUIT\r\n'));
    } catch {
      // Ignore post-send QUIT close errors
    }

    return messageId;
  } finally {
    try {
      reader.releaseLock();
      writer.releaseLock();
      await activeSocket.close();
    } catch {
      // Ignore socket close errors
    }
  }
}

export async function dispatchWorkerBookingEmail(
  booking: WorkerVoucherBooking,
  env: WorkerEmailEnv
): Promise<WorkerEmailResult> {
  const recipient = stripHeaderBreaks(booking.guestEmail || '').toLowerCase();
  const filename = getSafeWorkerVoucherFilename(booking.confirmationCode);
  const cfg = getRuntimeMailConfig(env);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      sent: false,
      configured: cfg.configured,
      recipient,
      filename,
      errorCode: 'INVALID_EMAIL',
      message: 'Valid guest email address is required to send confirmation.',
    };
  }

  try {
    const pdfBytes = generateWorkerVoucherPdf(booking);

    if (!cfg.configured) {
      return {
        sent: false,
        configured: false,
        recipient,
        filename,
        errorCode: 'UNCONFIGURED',
        message:
          'Your reservation is confirmed and your official PDF voucher is ready to download below.',
      };
    }

    const parts = buildConfirmationEmailParts(booking);

    // 1. Primary: Hostinger / Custom Domain / Gmail SMTPS
    // Note: smtp.hostinger.com sits behind Cloudflare Spectrum IPs (172.65.x.x), which Cloudflare Workers
    // blocks on direct cloudflare:sockets. Route Spectrum-backed hosts through our HMAC-signed Supabase Edge Relay.
    if (cfg.host && cfg.user && cfg.pass) {
      const supabaseUrl = (env.SUPABASE_URL || '').trim();
      const relaySecret = (env.SESSION_SECRET || '').trim();
      const isSpectrumBackedSmtp = cfg.host.toLowerCase().includes('hostinger.com');

      let messageId: string;

      if (isSpectrumBackedSmtp && supabaseUrl && relaySecret) {
        messageId = await sendViaSupabaseSmtpRelay({
          supabaseUrl,
          relaySecret,
          host: cfg.host,
          port: cfg.port,
          user: cfg.user,
          pass: cfg.pass,
          fromHeader: cfg.from,
          to: recipient,
          bcc: cfg.bcc || undefined,
          subject: parts.subject,
          text: parts.text,
          html: parts.html,
          filename,
          pdfBytes,
        });
      } else {
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => {
              const timeoutErr = new Error('SMTP connection timed out');
              (timeoutErr as Error & { code?: string }).code = 'ETIMEDOUT';
              reject(timeoutErr);
            }, 8_000);
          });

          messageId = await Promise.race([
            sendViaSmtpSocket({
              host: cfg.host,
              port: cfg.port,
              implicitTls: cfg.implicitTls,
              user: cfg.user,
              pass: cfg.pass,
              fromHeader: cfg.from,
              to: recipient,
              bcc: cfg.bcc || undefined,
              subject: parts.subject,
              text: parts.text,
              html: parts.html,
              filename,
              pdfBytes,
            }),
            timeoutPromise,
          ]);
        } catch (sockErr) {
          if (supabaseUrl && relaySecret) {
            messageId = await sendViaSupabaseSmtpRelay({
              supabaseUrl,
              relaySecret,
              host: cfg.host,
              port: 465,
              user: cfg.user,
              pass: cfg.pass,
              fromHeader: cfg.from,
              to: recipient,
              bcc: cfg.bcc || undefined,
              subject: parts.subject,
              text: parts.text,
              html: parts.html,
              filename,
              pdfBytes,
            });
          } else {
            throw sockErr;
          }
        }
      }

      return {
        sent: true,
        configured: true,
        recipient,
        filename,
        messageId,
        message: `Confirmation email with PDF voucher sent to ${recipient}.`,
      };
    }

    // 2. Optional HTTPS fallback via Resend API when RESEND_API_KEY is configured
    if (cfg.resendKey) {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.from,
          to: [recipient],
          bcc: cfg.bcc ? [cfg.bcc] : undefined,
          reply_to: 'support@raasastays.com',
          subject: parts.subject,
          text: parts.text,
          html: parts.html,
          attachments: [
            {
              filename,
              content: bytesToBase64(pdfBytes),
            },
          ],
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!resendRes.ok) {
        throw new Error(`RESEND_HTTP_${resendRes.status}`);
      }
      const data = (await resendRes.json()) as { id?: string };
      return {
        sent: true,
        configured: true,
        recipient,
        filename,
        messageId: data.id,
        message: `Confirmation email with PDF voucher sent to ${recipient}.`,
      };
    }

    return {
      sent: false,
      configured: false,
      recipient,
      filename,
      errorCode: 'UNCONFIGURED',
      message:
        'Your reservation is confirmed and your official PDF voucher is ready to download below.',
    };
  } catch (err) {
    const rawCode =
      typeof (err as { code?: unknown })?.code === 'string'
        ? String((err as { code: string }).code)
        : '';
    const reason = err instanceof Error ? err.message : 'SMTP delivery failed';
    console.error(
      JSON.stringify({
        level: 'error',
        service: 'raasa-worker-email',
        errorCode: rawCode || 'DELIVERY_FAILED',
        message: reason,
      })
    );

    const errorCode =
      rawCode === 'EAUTH' || /auth|535|credentials/i.test(reason)
        ? 'SMTP_AUTH_FAILED'
        : rawCode === 'ETIMEDOUT' || /timeout|eof|connect/i.test(reason)
        ? 'SMTP_CONNECTION_FAILED'
        : 'DELIVERY_FAILED';

    return {
      sent: false,
      configured: true,
      recipient,
      filename,
      errorCode,
      message:
        'Your reservation is confirmed and saved. Automated email delivery experienced a temporary delay — please download your official PDF voucher below or tap Retry Email.',
    };
  }
}
