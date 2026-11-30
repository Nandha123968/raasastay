// Supabase Edge Function: Secure Hostinger SMTPS (Port 465) Relay for Cloudflare Workers
// Cloudflare Workers blocks outbound TCP sockets to Cloudflare Spectrum IPs (including smtp.hostinger.com).
// This Edge Function runs on Deno (AWS) where outbound Implicit TLS on Port 465 is natively supported,
// authenticated strictly via HMAC-SHA256 (RAASA_RELAY_SECRET) with replay protection.

interface RelayRequestPayload {
  host: string;
  port?: number;
  user: string;
  pass: string;
  envelopeFrom: string;
  to: string;
  bcc?: string;
  messageId: string;
  dotStuffedMimeBody: string;
}

const MAX_SKEW_MS = 5 * 60 * 1000;

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function isAllowedSmtpHost(host: string): boolean {
  const clean = host.trim().toLowerCase();
  if (!clean || clean.length > 253) return false;
  if (
    clean === 'localhost' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(clean) ||
    clean.includes(':')
  ) {
    return false;
  }
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean);
}

async function verifyRelaySignature(
  secret: string,
  timestampHeader: string,
  signatureHex: string,
  rawBody: string
): Promise<boolean> {
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_SKEW_MS) {
    return false;
  }
  const sigBytes = hexToBytes(signatureHex);
  if (!sigBytes) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  return crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    encoder.encode(`${timestampHeader}.${rawBody}`)
  );
}

async function writeAll(conn: Deno.TlsConn, data: Uint8Array): Promise<void> {
  let offset = 0;
  while (offset < data.length) {
    const written = await conn.write(data.subarray(offset));
    offset += written;
  }
}

async function sendSmtps465(payload: RelayRequestPayload): Promise<void> {
  const conn = await Deno.connectTls({
    hostname: payload.host,
    port: 465,
  });

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const readBuf = new Uint8Array(8192);
  let textBuffer = '';

  const readResponse = async (): Promise<{ code: number; full: string }> => {
    while (true) {
      const normalized = textBuffer.replace(/\r?\n/g, '\r\n');
      const lines = normalized.split('\r\n');
      for (let i = 0; i < lines.length - 1; i += 1) {
        const line = lines[i];
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
          const consumed = lines.slice(0, i + 1).join('\r\n');
          textBuffer = lines.slice(i + 1).join('\r\n');
          return { code: Number(line.slice(0, 3)), full: consumed };
        }
      }

      const n = await conn.read(readBuf);
      if (n === null) {
        throw new Error(`ESMTP_EOF: Connection closed (${textBuffer.trim()})`);
      }
      textBuffer += decoder.decode(readBuf.subarray(0, n), { stream: true });
    }
  };

  const sendCmd = async (line: string, expected: number[]) => {
    await writeAll(conn, encoder.encode(`${line}\r\n`));
    const res = await readResponse();
    if (!expected.includes(res.code)) {
      const err = new Error(`SMTP_${res.code}: ${res.full}`);
      (err as Error & { code?: string }).code =
        res.code === 535 || res.code === 534 ? 'EAUTH' : `SMTP_${res.code}`;
      throw err;
    }
    return res;
  };

  try {
    const banner = await readResponse();
    if (banner.code !== 220) {
      throw new Error(`SMTP_GREETING_${banner.code}: ${banner.full}`);
    }

    await sendCmd('EHLO raasastays.com', [250]);
    await sendCmd('AUTH LOGIN', [334]);
    await sendCmd(utf8ToBase64(payload.user), [334]);
    await sendCmd(utf8ToBase64(payload.pass), [235]);

    await sendCmd(`MAIL FROM:<${payload.envelopeFrom}>`, [250]);
    await sendCmd(`RCPT TO:<${payload.to}>`, [250, 251]);

    if (
      payload.bcc &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.bcc) &&
      payload.bcc.toLowerCase() !== payload.to.toLowerCase()
    ) {
      try {
        await sendCmd(`RCPT TO:<${payload.bcc}>`, [250, 251]);
      } catch (bccErr) {
        console.warn('Optional BCC recipient skipped:', bccErr);
      }
    }

    await sendCmd('DATA', [354]);
    await sendCmd(`${payload.dotStuffedMimeBody}\r\n.`, [250]);

    try {
      await writeAll(conn, encoder.encode('QUIT\r\n'));
    } catch {
      // Ignore post-delivery QUIT close errors
    }
  } finally {
    try {
      conn.close();
    } catch {
      // Ignore socket close errors
    }
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return Response.json({ ok: false, error: 'Method not allowed' }, { status: 405 });
  }

  const relaySecret = (Deno.env.get('RAASA_RELAY_SECRET') || '').trim();
  if (!relaySecret) {
    return Response.json({ ok: false, error: 'Relay secret not configured' }, { status: 503 });
  }

  const ts = req.headers.get('x-raasa-timestamp') || '';
  const sig = req.headers.get('x-raasa-signature') || '';
  const rawBody = await req.text();

  const authorized = await verifyRelaySignature(relaySecret, ts, sig, rawBody);
  if (!authorized) {
    return Response.json({ ok: false, error: 'Unauthorized relay request' }, { status: 401 });
  }

  let payload: RelayRequestPayload;
  try {
    payload = JSON.parse(rawBody) as RelayRequestPayload;
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (
    !payload.host ||
    !isAllowedSmtpHost(payload.host) ||
    !payload.user ||
    !payload.pass ||
    !payload.envelopeFrom ||
    !payload.to ||
    !payload.dotStuffedMimeBody
  ) {
    return Response.json({ ok: false, error: 'Missing required SMTP fields' }, { status: 400 });
  }

  try {
    await sendSmtps465(payload);
    return Response.json({ ok: true, messageId: payload.messageId });
  } catch (err) {
    const code =
      typeof (err as { code?: unknown })?.code === 'string'
        ? String((err as { code: string }).code)
        : 'DELIVERY_FAILED';
    const message = err instanceof Error ? err.message : 'SMTPS relay failed';
    console.error(JSON.stringify({ service: 'raasa-smtp-edge-relay', code, message }));
    return Response.json({ ok: false, code, error: message }, { status: 502 });
  }
});
