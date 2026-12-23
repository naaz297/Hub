import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

const DEFAULT_UPI_ID = '9134579844@ptyes';
const DEFAULT_SENDER_EMAIL = 'naazparween942@gmail.com';

function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
    body: JSON.stringify(body),
  };
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (
    process.env.SMTP_USER ||
    process.env.MAIL_USERNAME ||
    process.env.GMAIL_USER ||
    process.env.EMAIL_USER ||
    DEFAULT_SENDER_EMAIL
  ).trim();
  const pass = (
    process.env.SMTP_PASSWORD ||
    process.env.SMTP_PASS ||
    process.env.MAIL_PASSWORD ||
    process.env.GMAIL_APP_PASSWORD ||
    ''
  ).replace(/\s+/g, '');
  const from = (process.env.MAIL_FROM || process.env.SMTP_FROM || user || DEFAULT_SENDER_EMAIL).trim();
  const missing = [];
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASSWORD');
  if (!from) missing.push('MAIL_FROM');
  return { host, port, user, pass, from, missing, configured: missing.length === 0 };
}

function getSigningKey(smtp) {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  if (smtp.pass) {
    return crypto.createHmac('sha256', smtp.pass).update('campuscart-challenge-v1').digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function escapeHtml(input) {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function signPayload(payload, key) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload(raw, key) {
  if (typeof raw !== 'string' || !raw.includes('.')) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolvePath(event) {
  let raw = event.path || '';
  if (!raw && event.rawUrl) {
    try {
      raw = new URL(event.rawUrl).pathname;
    } catch {
      raw = '/';
    }
  }
  const cleaned = raw
    .replace(/^\/\.netlify\/functions\/api/, '')
    .replace(/^\/api/, '')
    .replace(/\/+$/, '');
  return cleaned.startsWith('/') ? cleaned : '/' + cleaned;
}

function resolveBaseUrl(event) {
  const envUrl = (process.env.APP_URL || process.env.URL || '').trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const proto = event.headers?.['x-forwarded-proto'] || 'https';
  const host = event.headers?.['x-forwarded-host'] || event.headers?.host || 'localhost';
  return `${proto}://${host}`;
}

async function sendChallengeEmail(event, email, type, ttlMs) {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return {
      ok: false,
      status: 503,
      detail: `Email reset is missing: ${smtp.missing.join(', ')}. Add them in Netlify -> Site configuration -> Environment variables (scope: All/Functions) and trigger a new deploy.`,
    };
  }

  const key = getSigningKey(smtp);
  const otp = crypto.randomInt(100000, 1000000).toString();
  const exp = Date.now() + ttlMs;
  const otpHash = sha256(`${email}:${type}:${otp}`);
  const challenge = signPayload({ email, type, otpHash, exp }, key);
  const linkToken = signPayload({ email, type, exp }, key);

  const param = type === 'RESET' ? 'reset' : 'verify';
  const baseUrl = resolveBaseUrl(event);
  const actionUrl = `${baseUrl}/?${param}=${encodeURIComponent(linkToken)}`;
  const isReset = type === 'RESET';
  const heading = isReset ? 'Reset your CampusCart password' : 'Verify your CampusCart email';
  const expiryLabel = isReset ? '30 minutes' : '24 hours';
  const intro = isReset
    ? `Enter this 6-digit code in CampusCart or tap the button below to reset your password. Valid for ${expiryLabel}.`
    : `Enter this 6-digit code in CampusCart or tap the button below to verify your email address. Valid for ${expiryLabel}.`;
  const buttonLabel = isReset ? 'Reset Password' : 'Verify Email';
  const subject = isReset
    ? `Reset your CampusCart password — Code: ${otp}`
    : `Verify your CampusCart account — Code: ${otp}`;

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.pass },
  });

  await transporter.sendMail({
    from: `"Naaz Parween (CampusCart)" <${smtp.from}>`,
    replyTo: smtp.from,
    to: email,
    subject,
    text: `${heading}\n\nYour 6-digit code: ${otp}\n\n${intro}\n\nDirect link:\n${actionUrl}\n\nIf you did not request this, ignore this email.\n\n— CampusCart`,
    html: `
      <div style="font-family:Georgia,serif;background:#fdf9f6;padding:32px 16px;color:#2b2628;">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eadcd8;border-radius:20px;padding:32px;">
          <h1 style="margin:0 0 8px;color:#6e1f35;font-size:28px;">CampusCart</h1>
          <h2 style="margin:0 0 14px;font-size:20px;color:#2b2628;">${heading}</h2>
          <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 18px;">${intro}</p>
          <div style="margin:0 0 22px;padding:16px;background:#fdf5f2;border:2px dashed #6e1f35;border-radius:14px;text-align:center;">
            <div style="font-family:Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6e1f35;margin-bottom:6px;">Your 6-digit code</div>
            <div style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:0.25em;color:#2b2628;">${otp}</div>
          </div>
          <p style="margin:0 0 22px;text-align:center;">
            <a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#6e1f35;color:#ffffff;text-decoration:none;font-family:Arial,sans-serif;font-weight:700;padding:12px 26px;border-radius:12px;">${buttonLabel}</a>
          </p>
          <p style="font-family:Arial,sans-serif;font-size:12px;color:#6b5c60;word-break:break-all;margin:0 0 12px;">Opening on a phone? Copy the 6-digit code above into CampusCart, or open this link:<br />${escapeHtml(actionUrl)}</p>
          <hr style="border:none;border-top:1px solid #eadcd8;margin:20px 0;" />
          <p style="font-family:Arial,sans-serif;font-size:12px;color:#6b5c60;margin:0;">Sent securely from CampusCart (${escapeHtml(smtp.from)}).</p>
        </div>
      </div>
    `,
  });

  return { ok: true, challenge };
}

export async function handler(event) {
  try {
    const path = resolvePath(event);
    const method = (event.httpMethod || 'GET').toUpperCase();

    // Optional proxy if an external backend URL is configured
    const backendBase = (process.env.BACKEND_API_URL || '').trim().replace(/\/+$/, '');
    if (backendBase) {
      try {
        const targetUrl = new URL('/api' + path + (event.rawQuery ? `?${event.rawQuery}` : ''), backendBase);
        if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') {
          return json(400, { detail: 'Invalid backend configuration' });
        }
        const headers = {};
        if (event.headers?.['content-type']) headers['Content-Type'] = event.headers['content-type'];
        if (event.headers?.authorization) headers['Authorization'] = event.headers.authorization;
        if (event.headers?.cookie) headers['Cookie'] = event.headers.cookie;

        const upstream = await fetch(targetUrl.toString(), {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : event.body,
        });

        const responseHeaders = {
          'Content-Type': upstream.headers.get('content-type') || 'application/json',
        };
        const setCookie = upstream.headers.get('set-cookie');
        if (setCookie) responseHeaders['Set-Cookie'] = setCookie;

        return {
          statusCode: upstream.status,
          headers: responseHeaders,
          body: await upstream.text(),
        };
      } catch (err) {
        console.error('Backend proxy error:', err);
        return json(502, { detail: 'Could not reach the CampusCart server. Please try again.' });
      }
    }

    const smtp = getSmtpConfig();

    if (path === '/upi' && method === 'GET') {
      return json(200, {
        upiId: (process.env.UPI_ID || DEFAULT_UPI_ID).trim(),
        merchantName: 'CampusCart',
      });
    }

    if (path === '/config/status' && method === 'GET') {
      return json(200, {
        smtpConfigured: smtp.configured,
        hasUser: Boolean(smtp.user),
        hasPassword: Boolean(smtp.pass),
        hasFrom: Boolean(smtp.from),
        missing: smtp.missing,
        upiId: (process.env.UPI_ID || DEFAULT_UPI_ID).trim(),
        mode: 'standalone',
      });
    }

    let body = {};
    if (event.body) {
      try {
        body = JSON.parse(event.body);
      } catch {
        return json(400, { detail: 'Invalid request format' });
      }
    }

    if ((path === '/auth/forgot' || path === '/auth/resend-verification') && method === 'POST') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json(400, { detail: 'Enter a valid email address' });
      }
      const type = path === '/auth/forgot' ? 'RESET' : 'VERIFY';
      const ttl = type === 'RESET' ? 30 * 60 * 1000 : 24 * 60 * 60 * 1000;
      try {
        const result = await sendChallengeEmail(event, email, type, ttl);
        if (!result.ok) {
          return json(result.status, { detail: result.detail });
        }
        return json(200, {
          message:
            type === 'RESET'
              ? `A 6-digit reset code and link have been sent to ${email} from ${smtp.from}.`
              : `A 6-digit verification code and link have been sent to ${email} from ${smtp.from}.`,
          email,
          challenge: result.challenge,
          mode: 'standalone',
        });
      } catch (err) {
        console.error('SMTP send error:', err);
        return json(502, {
          detail: 'Could not send email. Please check your SMTP_USER and Gmail App Password (SMTP_PASSWORD), then redeploy.',
        });
      }
    }

    if (path === '/auth/verify-challenge' && method === 'POST') {
      const key = getSigningKey(smtp);
      const expectedType = body.type === 'RESET' ? 'RESET' : 'VERIFY';
      if (typeof body.token === 'string' && body.token.trim()) {
        const parsed = verifySignedPayload(body.token.trim(), key);
        if (!parsed || parsed.type !== expectedType) {
          return json(401, { detail: 'This link is invalid or has expired. Please request a new 6-digit code.' });
        }
        return json(200, { ok: true, email: parsed.email });
      }
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const otp = typeof body.otp === 'string' ? body.otp.replace(/\D/g, '').trim() : '';
      const parsed = verifySignedPayload(body.challenge, key);
      if (!parsed || parsed.type !== expectedType || parsed.email !== email || !/^\d{6}$/.test(otp)) {
        return json(401, { detail: 'Invalid or expired 6-digit code. Please request a new one.' });
      }
      const actualHash = Buffer.from(sha256(`${email}:${expectedType}:${otp}`), 'hex');
      const expectedHash = Buffer.from(String(parsed.otpHash || ''), 'hex');
      if (actualHash.length !== expectedHash.length || !crypto.timingSafeEqual(actualHash, expectedHash)) {
        return json(401, { detail: 'Incorrect 6-digit code. Please check your email and try again.' });
      }
      return json(200, { ok: true, email });
    }

    return json(503, {
      mode: 'standalone',
      code: 'USE_LOCAL_STORE',
      detail: 'Standalone mode active.',
    });
  } catch (err) {
    console.error('Unhandled API error:', err);
    return json(500, { detail: 'Something went wrong. Please try again.' });
  }
}
