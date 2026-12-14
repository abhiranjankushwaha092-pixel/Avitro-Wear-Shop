import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

const app = express();
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';
const SERVER_SIGNING_SECRET =
  process.env.AVITRO_SERVER_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// Reverse proxy trust for Cloud Run / iframe hosting
app.set('trust proxy', 1);

// Security headers (preserve iframe embed compatibility)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));

// Sliding-window in-memory rate limiter for /api/*
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// Uploads directory (strictly confined)
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.pdf']);
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'application/pdf']);
const MAX_FILE_SIZE_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

function hasValidMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

// Serve uploaded custom printing artwork safely
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_\-]+\.(png|jpg|jpeg|pdf)$/.test(safeName)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

// ==================== HEALTH & GATEWAY STATUS ====================
app.get('/api/health', (_req: Request, res: Response) => {
  const esewaMerchantCode = process.env.ESEWA_MERCHANT_CODE || 'EPAYTEST';
  const khaltiConfigured = Boolean(process.env.KHALTI_SECRET_KEY && process.env.KHALTI_SECRET_KEY.trim());
  const esewaSecretConfigured = Boolean(process.env.ESEWA_SECRET_KEY && process.env.ESEWA_SECRET_KEY.trim());
  res.json({
    ok: true,
    esewaMode: esewaMerchantCode === 'EPAYTEST' ? 'sandbox' : 'live',
    esewaSecretConfigured,
    khaltiConfigured,
    serverSigningActive: Boolean(SERVER_SIGNING_SECRET),
    maxUploadMb: Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024)),
  });
});

app.get('/api/admin/secrets-status', requireAuth, (_req: AuthRequest, res: Response) => {
  const esewaMerchantCode = process.env.ESEWA_MERCHANT_CODE || 'EPAYTEST';
  res.json({
    esewaMerchantCodeMode: esewaMerchantCode === 'EPAYTEST' ? 'Sandbox (EPAYTEST)' : 'Custom Merchant Configured',
    esewaSecretConfigured: Boolean(process.env.ESEWA_SECRET_KEY?.trim()),
    khaltiSecretConfigured: Boolean(process.env.KHALTI_SECRET_KEY?.trim()),
    geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    serverSigningActive: Boolean(SERVER_SIGNING_SECRET),
  });
});

// ==================== SECURE ARTWORK UPLOAD ====================
app.post(
  '/api/uploads/custom-design',
  rateLimit(20, 60_000),
  requireAuth,
  upload.single('artwork'),
  (req: AuthRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No artwork file uploaded.' });
        return;
      }
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
        res.status(400).json({ error: 'Only PNG, JPG, and PDF files are accepted.' });
        return;
      }
      if (!hasValidMagicBytes(file.buffer, ext)) {
        res.status(400).json({ error: 'File signature does not match declared file format.' });
        return;
      }
      const storedName = `${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }
      fs.writeFileSync(targetPath, file.buffer);
      res.json({
        url: `/uploads/${storedName}`,
        fileName: path.basename(file.originalname).slice(0, 180),
        mimeType: file.mimetype,
        sizeBytes: file.size,
      });
    } catch (error) {
      console.error('Upload error:', error);
      res.status(500).json({ error: 'Failed to process artwork upload.' });
    }
  },
);

// ==================== ESEWA V2 PAYMENT GATEWAY ====================
function computeEsewaSignature(message: string, secretKey: string): string {
  return crypto.createHmac('sha256', secretKey).update(message).digest('base64');
}

app.post('/api/payments/esewa/initiate', rateLimit(30, 60_000), requireAuth, (req: AuthRequest, res: Response) => {
  const { orderId, totalAmount, transactionUuid, originUrl } = req.body as {
    orderId?: string;
    totalAmount?: number;
    transactionUuid?: string;
    originUrl?: string;
  };

  if (!orderId || typeof totalAmount !== 'number' || totalAmount <= 0 || !transactionUuid) {
    res.status(400).json({ error: 'Missing required eSewa payment fields.' });
    return;
  }

  const productCode = process.env.ESEWA_MERCHANT_CODE || 'EPAYTEST';
  const secretKey = process.env.ESEWA_SECRET_KEY || '8gBm/:&EnhH.1/q';
  const baseUrl = process.env.ESEWA_BASE_URL || 'https://rc-epay.esewa.com.np';
  const appBase = (originUrl && /^https?:\/\//.test(originUrl) ? originUrl : process.env.APP_URL) || 'http://localhost:3000';

  const formattedTotal = Number(totalAmount).toFixed(2).replace(/\.00$/, '');
  const signedFieldNames = 'total_amount,transaction_uuid,product_code';
  const signaturePayload = `total_amount=${formattedTotal},transaction_uuid=${transactionUuid},product_code=${productCode}`;
  const signature = computeEsewaSignature(signaturePayload, secretKey);

  res.json({
    mode: productCode === 'EPAYTEST' ? 'sandbox' : 'live',
    formUrl: `${baseUrl}/api/epay/main/v2/form`,
    fields: {
      amount: formattedTotal,
      tax_amount: '0',
      total_amount: formattedTotal,
      transaction_uuid: transactionUuid,
      product_code: productCode,
      product_service_charge: '0',
      product_delivery_charge: '0',
      success_url: `${appBase}/?payment=esewa-success&orderId=${encodeURIComponent(orderId)}`,
      failure_url: `${appBase}/?payment=esewa-failed&orderId=${encodeURIComponent(orderId)}`,
      signed_field_names: signedFieldNames,
      signature,
    },
  });
});

app.post('/api/payments/esewa/verify', rateLimit(30, 60_000), requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { encodedData, transactionUuid, totalAmount } = req.body as {
      encodedData?: string;
      transactionUuid?: string;
      totalAmount?: number;
    };

    const productCode = process.env.ESEWA_MERCHANT_CODE || 'EPAYTEST';
    const secretKey = process.env.ESEWA_SECRET_KEY || '8gBm/:&EnhH.1/q';
    const baseUrl = process.env.ESEWA_BASE_URL || 'https://rc-epay.esewa.com.np';

    let txUuid = transactionUuid || '';
    let txAmount = totalAmount ? String(totalAmount) : '';
    let refId = '';

    if (encodedData) {
      const decodedJson = JSON.parse(Buffer.from(encodedData, 'base64').toString('utf8')) as Record<string, string>;
      const signedFields = (decodedJson.signed_field_names || '').split(',').filter(Boolean);
      const sigString = signedFields.map((f) => `${f}=${decodedJson[f] ?? ''}`).join(',');
      const expectedSig = computeEsewaSignature(sigString, secretKey);
      if (!decodedJson.signature || expectedSig !== decodedJson.signature) {
        res.status(400).json({ verified: false, error: 'eSewa response signature mismatch.' });
        return;
      }
      txUuid = decodedJson.transaction_uuid || txUuid;
      txAmount = decodedJson.total_amount || txAmount;
      refId = decodedJson.transaction_code || txUuid;
    }

    if (!txUuid || !txAmount) {
      res.status(400).json({ verified: false, error: 'Missing transaction reference or amount for eSewa verification.' });
      return;
    }

    const statusUrl = `${baseUrl}/api/epay/transaction/status/?product_code=${encodeURIComponent(productCode)}&total_amount=${encodeURIComponent(txAmount)}&transaction_uuid=${encodeURIComponent(txUuid)}`;
    const statusResp = await fetch(statusUrl);
    if (!statusResp.ok) {
      res.status(502).json({ verified: false, error: 'Unable to reach eSewa verification server.' });
      return;
    }
    const statusJson = (await statusResp.json()) as { status?: string; ref_id?: string; total_amount?: number };
    const isComplete = statusJson.status === 'COMPLETE';

    res.json({
      verified: isComplete,
      status: statusJson.status || 'UNKNOWN',
      refId: statusJson.ref_id || refId || txUuid,
      mode: productCode === 'EPAYTEST' ? 'sandbox' : 'live',
      gatewayFeeNpr: 0,
    });
  } catch (error) {
    console.error('eSewa verify error:', error);
    res.status(500).json({ verified: false, error: 'eSewa verification failed.' });
  }
});

// ==================== KHALTI EPAYMENT V2 ====================
app.post('/api/payments/khalti/initiate', rateLimit(30, 60_000), requireAuth, async (req: AuthRequest, res: Response) => {
  const secretKey = process.env.KHALTI_SECRET_KEY?.trim();
  if (!secretKey) {
    res.status(503).json({
      requiresMerchantCredentials: true,
      error:
        'Khalti live/sandbox secret key (KHALTI_SECRET_KEY) is not configured yet. Add KHALTI_SECRET_KEY in server environment secrets after Khalti merchant approval, or select eSewa Sandbox, Merchant QR, or COD.',
    });
    return;
  }

  try {
    const { orderId, totalAmount, customerName, customerEmail, customerPhone, originUrl } = req.body as {
      orderId?: string;
      totalAmount?: number;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      originUrl?: string;
    };

    if (!orderId || typeof totalAmount !== 'number' || totalAmount <= 0) {
      res.status(400).json({ error: 'Missing required Khalti order parameters.' });
      return;
    }

    const baseUrl = process.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2';
    const appBase = (originUrl && /^https?:\/\//.test(originUrl) ? originUrl : process.env.APP_URL) || 'http://localhost:3000';

    const khaltiResp = await fetch(`${baseUrl}/epayment/initiate/`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        return_url: `${appBase}/?payment=khalti-callback&orderId=${encodeURIComponent(orderId)}`,
        website_url: appBase,
        amount: Math.round(totalAmount * 100), // Paisa
        purchase_order_id: orderId,
        purchase_order_name: `AVITRO Order ${orderId}`,
        customer_info: {
          name: customerName || 'AVITRO Customer',
          email: customerEmail || 'customer@avitro.com.np',
          phone: customerPhone || '9800000000',
        },
      }),
    });

    const data = (await khaltiResp.json()) as { pidx?: string; payment_url?: string; detail?: string };
    if (!khaltiResp.ok || !data.payment_url) {
      res.status(502).json({ error: data.detail || 'Khalti payment initiation failed.' });
      return;
    }
    res.json({ pidx: data.pidx, paymentUrl: data.payment_url });
  } catch (error) {
    console.error('Khalti initiate error:', error);
    res.status(500).json({ error: 'Khalti initiation error.' });
  }
});

app.post('/api/payments/khalti/verify', rateLimit(30, 60_000), requireAuth, async (req: AuthRequest, res: Response) => {
  const secretKey = process.env.KHALTI_SECRET_KEY?.trim();
  if (!secretKey) {
    res.status(503).json({ verified: false, error: 'KHALTI_SECRET_KEY is not configured.' });
    return;
  }

  try {
    const { pidx, expectedAmountNpr } = req.body as { pidx?: string; expectedAmountNpr?: number };
    if (!pidx) {
      res.status(400).json({ verified: false, error: 'Missing Khalti pidx.' });
      return;
    }

    const baseUrl = process.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2';
    const lookupResp = await fetch(`${baseUrl}/epayment/lookup/`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ pidx }),
    });

    const lookup = (await lookupResp.json()) as {
      status?: string;
      transaction_id?: string;
      total_amount?: number;
      fee?: number;
    };

    const amountMatches =
      typeof expectedAmountNpr !== 'number' || Math.round(expectedAmountNpr * 100) === Number(lookup.total_amount || 0);
    const verified = lookupResp.ok && lookup.status === 'Completed' && amountMatches;

    res.json({
      verified,
      status: lookup.status || 'Unknown',
      refId: lookup.transaction_id || pidx,
      gatewayFeeNpr: lookup.fee ? Number(lookup.fee) / 100 : 0,
    });
  } catch (error) {
    console.error('Khalti verify error:', error);
    res.status(500).json({ verified: false, error: 'Khalti lookup failed.' });
  }
});

// ==================== MERCHANT QR PAYLOAD GENERATOR ====================
function buildMerchantQrPayload(params: {
  orderId: string;
  totalAmount: number;
  transactionRef: string;
  merchantAccountName?: string;
  merchantProvider?: string;
  merchantQrPayload?: string;
}): string {
  const customPayload = (params.merchantQrPayload || process.env.MERCHANT_QR_PAYLOAD || '').trim();
  if (customPayload) {
    return customPayload;
  }
  return [
    `MERCHANT:${params.merchantAccountName || 'AVITRO Clothing & Custom Printing (Hetauda, Nepal)'}`,
    `NETWORK:${params.merchantProvider || 'Fonepay / NepalPay Merchant QR'}`,
    `ORDER_ID:${params.orderId}`,
    `AMOUNT_NPR:${params.totalAmount.toFixed(2)}`,
    `TX_REF:${params.transactionRef}`,
  ].join(' | ');
}

app.post('/api/payments/qr/preview', rateLimit(60, 60_000), async (req: Request, res: Response) => {
  try {
    const { totalAmount, merchantAccountName, merchantProvider, merchantQrPayload } = req.body as {
      totalAmount?: number;
      merchantAccountName?: string;
      merchantProvider?: string;
      merchantQrPayload?: string;
    };

    const safeAmount = typeof totalAmount === 'number' && Number.isFinite(totalAmount) && totalAmount > 0 ? totalAmount : 0;
    const payloadString = buildMerchantQrPayload({
      orderId: 'CHECKOUT-PREVIEW',
      totalAmount: safeAmount,
      transactionRef: 'PENDING-ORDER-REF',
      merchantAccountName,
      merchantProvider,
      merchantQrPayload,
    });

    const qrDataUrl = await QRCode.toDataURL(payloadString, {
      width: 320,
      margin: 2,
      color: { dark: '#09090B', light: '#FFFFFF' },
    });

    res.json({
      qrDataUrl,
      payloadString,
      usesConfiguredPayload: Boolean((merchantQrPayload || process.env.MERCHANT_QR_PAYLOAD || '').trim()),
      isManualVerificationRequired: true,
      notice:
        'Manual Merchant QR Preview: Place your order to lock in an Order ID and submit your payment transaction reference for Admin verification.',
    });
  } catch (error) {
    console.error('QR preview error:', error);
    res.status(500).json({ error: 'Failed to render QR preview.' });
  }
});

app.post('/api/payments/qr/generate', rateLimit(40, 60_000), requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { orderId, totalAmount, transactionRef, merchantAccountName, merchantProvider, merchantQrPayload } = req.body as {
      orderId?: string;
      totalAmount?: number;
      transactionRef?: string;
      merchantAccountName?: string;
      merchantProvider?: string;
      merchantQrPayload?: string;
    };

    if (!orderId || typeof totalAmount !== 'number' || totalAmount <= 0 || !transactionRef) {
      res.status(400).json({ error: 'Missing required QR payment parameters.' });
      return;
    }

    const payloadString = buildMerchantQrPayload({
      orderId,
      totalAmount,
      transactionRef,
      merchantAccountName,
      merchantProvider,
      merchantQrPayload,
    });

    const qrDataUrl = await QRCode.toDataURL(payloadString, {
      width: 320,
      margin: 2,
      color: { dark: '#09090B', light: '#FFFFFF' },
    });

    res.json({
      qrDataUrl,
      payloadString,
      usesConfiguredPayload: Boolean((merchantQrPayload || process.env.MERCHANT_QR_PAYLOAD || '').trim()),
      isManualVerificationRequired: true,
      notice:
        'Manual Merchant QR Payment: After transferring the exact NPR amount, submit your transaction reference. An AVITRO Admin will verify settlement before order confirmation.',
    });
  } catch (error) {
    console.error('QR generation error:', error);
    res.status(500).json({ error: 'Failed to generate payment QR code.' });
  }
});

// ==================== SEO: XML SITEMAP & ROBOTS ====================
app.get('/sitemap.xml', (req: Request, res: Response) => {
  const host = `${req.protocol}://${req.get('host') || 'avitro.com.np'}`;
  const urls = ['/', '/?view=shop', '/?view=custom-printing', '/?view=track', '/?view=account'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${host}${u.replace(/&/g, '&amp;')}</loc>
    <changefreq>daily</changefreq>
    <priority>${u === '/' ? '1.0' : '0.8'}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

app.get('/robots.txt', (req: Request, res: Response) => {
  const host = `${req.protocol}://${req.get('host') || 'avitro.com.np'}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n`);
});

// ==================== VITE / STATIC SERVING ====================
async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AVITRO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
