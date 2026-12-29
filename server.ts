import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const fbConfig = loadFirebaseConfig();
if (fbConfig) {
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: fbConfig.projectId });
  void app;
}

async function verifyCaller(req: Request): Promise<DecodedIdToken | null> {
  if (!fbConfig) return null;
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    if (!decoded.email_verified) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

function validateSafeHttpsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

type ServerPtType = 'UC' | 'SSS' | 'OFC' | 'SELF' | 'OTHER';

function isValidThaiCidChecksum(cid: string): boolean {
  if (!/^\d{13}$/.test(cid)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(cid[i]) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === Number(cid[12]);
}

function maskThaiCid(cid: string): string {
  if (!/^\d{13}$/.test(cid)) return '';
  return `${cid[0]}-XXXX-XXXXX-${cid.slice(10, 12)}-${cid[12]}`;
}

function normalizePtTypeCode(rawCode?: string | null, fallback: ServerPtType = 'UC'): ServerPtType {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return fallback;
  if (
    code === 'UC' ||
    code === 'UCS' ||
    code === 'WEL' ||
    code.includes('บัตรทอง') ||
    code.includes('หลักประกัน')
  ) {
    return 'UC';
  }
  if (code === 'SSS' || code === 'SSI' || code.includes('ประกันสังคม')) {
    return 'SSS';
  }
  if (
    code === 'OFC' ||
    code === 'LGO' ||
    code === 'BKK' ||
    code.includes('ข้าราชการ') ||
    code.includes('เบิกจ่ายตรง')
  ) {
    return 'OFC';
  }
  if (code === 'SELF' || code === 'PAY' || code.includes('ชำระเงินเอง')) {
    return 'SELF';
  }
  if (code === 'OTHER') return 'OTHER';
  return fallback;
}

const SERVER_SCHEME_ENTITLEMENTS: Record<
  ServerPtType,
  {
    schemeName: string;
    mainHospital: string;
    dentalCoverageSummary: string;
    annualLimitNote: string;
    requiredDocs: string;
    benefitItems: Array<{ procedure: string; coverage: string; copayNote: string }>;
  }
> = {
  UC: {
    schemeName: 'สิทธิหลักประกันสุขภาพแห่งชาติ (บัตรทอง / 30 บาท)',
    mainHospital: 'โรงพยาบาลดอนพุด (หน่วยบริการประจำตามสิทธิ)',
    dentalCoverageSummary:
      'คุ้มครองบริการทันตกรรมพื้นฐานและทันตกรรมป้องกันที่โรงพยาบาลตามสิทธิหรือหน่วยบริการปฐมภูมิ',
    annualLimitNote: 'ไม่จำกัดจำนวนครั้งตามข้อบ่งชี้ทางทันตกรรม (ตรวจ/ขูด/อุด/ถอน ไม่เสียค่าใช้จ่าย)',
    requiredDocs: 'บัตรประชาชนตัวจริง หรือยืนยันตัวตนผ่านแอป ThaiID / เป๋าตัง',
    benefitItems: [
      {
        procedure: 'ตรวจสุขภาพช่องปาก ขูดหินปูน อุดฟัน ถอนฟัน',
        coverage: 'ครอบคลุมเต็มจำนวนตามสิทธิ',
        copayNote: '0 บาท (กรณีตรงตามหน่วยบริการประจำ)',
      },
      {
        procedure: 'ผ่าฟันคุด / รักษารากฟันน้ำนม-ฟันแท้ตามข้อบ่งชี้',
        coverage: 'ครอบคลุมตามเกณฑ์ สปสช.',
        copayNote: 'อาจต้องนัดหมายเฉพาะทางหรือส่งต่อตามดุลยพินิจทันตแพทย์',
      },
      {
        procedure: 'ทันตกรรมป้องกัน (เคลือบฟลูออไรด์ / เคลือบหลุมร่องฟัน)',
        coverage: 'ครอบคลุมตามกลุ่มวัยเป้าหมาย',
        copayNote: '0 บาท ตามเกณฑ์สิทธิป้องกันโรค สปสช.',
      },
    ],
  },
  SSS: {
    schemeName: 'สิทธิประกันสังคม (มาตรา 33 / มาตรา 39)',
    mainHospital: 'โรงพยาบาลรัฐทุกแห่ง (กรณีทันตกรรมไม่จำกัดเฉพาะ รพ.ตามบัตร)',
    dentalCoverageSummary:
      'ผู้ประกันตนสามารถเข้ารับบริการทันตกรรมที่โรงพยาบาลดอนพุดได้โดยไม่ต้องสำรองจ่ายภายในวงเงิน 900 บาท/ปี',
    annualLimitNote: 'วงเงินทันตกรรม 900 บาท/ปีปฏิทิน (ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด)',
    requiredDocs: 'บัตรประชาชนตัวจริง (ตรวจสอบวงเงินคงเหลือจากระบบประกันสังคม)',
    benefitItems: [
      {
        procedure: 'ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด',
        coverage: 'เบิกจ่ายตรงไม่เกิน 900 บาท/ปี',
        copayNote: 'ชำระเฉพาะส่วนเกินหากค่าบริการรวมเกิน 900 บาท/ปี',
      },
      {
        procedure: 'ฟันเทียมถอดได้บางส่วน / ทั้งปาก (ตามเกณฑ์ สปส.)',
        coverage: 'เบิกตามเพดานสิทธิ สปส.',
        copayNote: '1–5 ซี่ ไม่เกิน 1,300 บาท / มากกว่า 5 ซี่ ไม่เกิน 1,500 บาท (ในรอบ 5 ปี)',
      },
      {
        procedure: 'ตรวจสุขภาพช่องปากร่วมกับหัตถการ',
        coverage: 'รวมในวงเงิน 900 บาท/ปี',
        copayNote: 'ตรวจสอบสิทธิคงเหลือประจำปีก่อนทำหัตถการ',
      },
    ],
  },
  OFC: {
    schemeName: 'สิทธิสวัสดิการข้าราชการ / พนักงานส่วนท้องถิ่น (เบิกจ่ายตรง กรมบัญชีกลาง)',
    mainHospital: 'โรงพยาบาลของรัฐทุกแห่งทั่วประเทศ (ระบบเบิกจ่ายตรง)',
    dentalCoverageSummary:
      'ใช้สิทธิเบิกจ่ายตรงกรมบัญชีกลางได้ที่แผนกทันตกรรมโรงพยาบาลดอนพุด โดยสแกนบัตรประชาชนยืนยันตัวตน ณ ห้องบัตร',
    annualLimitNote: 'เบิกจ่ายตรงตามอัตราที่กรมบัญชีกลางกำหนด ไม่ต้องสำรองจ่ายในรายการมาตรฐาน',
    requiredDocs: 'บัตรประชาชนตัวจริง (พร้อมยืนยันตัวตนระบบเบิกจ่ายตรง ณ จุดบริการ)',
    benefitItems: [
      {
        procedure: 'ตรวจช่องปาก ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด',
        coverage: 'เบิกจ่ายตรงตามอัตรากรมบัญชีกลาง',
        copayNote: 'ส่วนเกินเฉพาะรายการที่เกินอัตราเบิกจ่ายมาตรฐาน (ถ้ามี)',
      },
      {
        procedure: 'รักษารากฟันและศัลยกรรมช่องปาก',
        coverage: 'เบิกได้ตามอัตรา รพ.รัฐ',
        copayNote: 'เป็นไปตามข้อบ่งชี้และการนัดหมายของทันตแพทย์',
      },
      {
        procedure: 'ฟันเทียมถอดได้ / อุปกรณ์ทันตกรรมตามเกณฑ์',
        coverage: 'เบิกตามเพดานกรมบัญชีกลาง',
        copayNote: 'ระยะเวลาสิทธิซ้ำตามระเบียบกระทรวงการคลัง',
      },
    ],
  },
  SELF: {
    schemeName: 'ชำระเงินเอง / ผู้รับบริการนอกสิทธิ',
    mainHospital: 'โรงพยาบาลดอนพุด (อัตราค่าบริการโรงพยาบาลของรัฐ)',
    dentalCoverageSummary: 'ชำระค่าบริการตามอัตราค่าธรรมเนียมมาตรฐานของโรงพยาบาลรัฐ',
    annualLimitNote: 'ไม่จำกัดวงเงิน คิดตามหัตถการจริง',
    requiredDocs: 'บัตรประชาชนตัวจริง หรือเลข HN',
    benefitItems: [
      {
        procedure: 'ตรวจสุขภาพช่องปาก / ขูดหินปูน / อุดฟัน / ถอนฟัน',
        coverage: 'อัตราโรงพยาบาลรัฐ',
        copayNote: 'แจ้งประมาณการค่าใช้จ่ายให้ทราบก่อนเริ่มรักษา',
      },
    ],
  },
  OTHER: {
    schemeName: 'สิทธิอื่นๆ (พรบ. / อปท. / รัฐวิสาหกิจ / ประกันเอกชน)',
    mainHospital: 'ตรวจสอบเอกสารสิทธิ์ ณ ห้องบัตร โรงพยาบาลดอนพุด',
    dentalCoverageSummary: 'ใช้เอกสารรับรองสิทธิ์หรือหนังสือส่งตัวจากต้นสังกัดประกอบการเข้ารับบริการ',
    annualLimitNote: 'เป็นไปตามเงื่อนไขของหน่วยงานต้นสังกัด',
    requiredDocs: 'บัตรประชาชนและหนังสือรับรองสิทธิ์จากต้นสังกัด',
    benefitItems: [
      {
        procedure: 'บริการทันตกรรมตามเกณฑ์ต้นสังกัด',
        coverage: 'ตรวจสอบเฉพาะราย',
        copayNote: 'โปรดติดต่อเจ้าหน้าที่ห้องบัตรก่อนเข้ารับบริการ',
      },
    ],
  },
};

interface LineSendBody {
  hn?: string;
  recipientName?: string;
  type?: 'appointment_confirm' | 'queue_reminder' | 'queue_calling' | 'custom';
  queueNumber?: string;
  roomNumber?: string;
  appointmentDate?: string;
  timeSlot?: string;
  serviceType?: string;
  lineUserId?: string;
  customMessage?: string;
}

function buildLineFlexPayload(body: LineSendBody) {
  const type = body.type || 'queue_calling';
  const recipient = (body.recipientName || 'ผู้รับบริการ').slice(0, 80);
  const hn = (body.hn || '-').slice(0, 20);
  const queueNo = (body.queueNumber || '-').slice(0, 16);
  const room = (body.roomNumber || 'ห้องตรวจทันตกรรม 1').slice(0, 40);
  const service = (body.serviceType || 'ตรวจรักษาทันตกรรม').slice(0, 80);

  let headerTitle = 'แจ้งเตือนแผนกทันตกรรม รพ.ดอนพุด';
  let headerColor = '#0D9488';
  let bodyText = (body.customMessage || '').slice(0, 300);

  if (type === 'queue_calling') {
    headerTitle = `เชิญเข้าห้องตรวจ — คิว ${queueNo}`;
    headerColor = '#0D9488';
    bodyText = `ขอเชิญคุณ ${recipient} (HN: ${hn}) เข้ารับบริการ ${service} ที่ ${room} ขณะนี้ค่ะ`;
  } else if (type === 'queue_reminder') {
    headerTitle = `ใกล้ถึงคิวของคุณแล้ว — คิว ${queueNo}`;
    headerColor = '#D97706';
    bodyText = `คุณ ${recipient} (HN: ${hn}) กรุณาเตรียมตัวรอหน้า ${room} อีกไม่กี่คิวจะถึงรอบของท่านค่ะ`;
  } else if (type === 'appointment_confirm') {
    headerTitle = 'ยืนยันการนัดหมายทันตกรรม';
    headerColor = '#0F766E';
    const date = (body.appointmentDate || '-').slice(0, 20);
    const slot = (body.timeSlot || '-').slice(0, 30);
    bodyText = `คุณ ${recipient} (HN: ${hn}) มีนัดหมาย ${service} วันที่ ${date} เวลา ${slot} น. ณ แผนกทันตกรรม รพ.ดอนพุด`;
  }

  return {
    type: 'flex',
    altText: `${headerTitle}: ${bodyText}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: headerColor,
        paddingAll: '16px',
        contents: [
          {
            type: 'text',
            text: 'แผนกทันตกรรม โรงพยาบาลดอนพุด',
            color: '#CCFBF1',
            size: 'xs',
            weight: 'bold',
          },
          {
            type: 'text',
            text: headerTitle,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'sm',
            wrap: true,
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          {
            type: 'text',
            text: bodyText,
            wrap: true,
            size: 'sm',
            color: '#334155',
          },
          {
            type: 'separator',
            margin: 'md',
          },
          {
            type: 'box',
            layout: 'horizontal',
            margin: 'md',
            contents: [
              { type: 'text', text: 'HN', size: 'xs', color: '#64748B', flex: 2 },
              { type: 'text', text: hn, size: 'xs', color: '#0F172A', weight: 'bold', flex: 4 },
            ],
          },
          {
            type: 'box',
            layout: 'horizontal',
            contents: [
              { type: 'text', text: 'บริการ', size: 'xs', color: '#64748B', flex: 2 },
              { type: 'text', text: service, size: 'xs', color: '#0F172A', flex: 4, wrap: true },
            ],
          },
        ],
      },
    },
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for LINE webhook HMAC signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'donphut-dental-api' });
  });

  app.get('/api/integrations/status', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized: Valid Firebase ID token required.' });
      return;
    }
    res.json({
      lineMessagingConfigured: Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN),
      lineWebhookConfigured: Boolean(process.env.LINE_CHANNEL_SECRET),
      hosxpGatewayConfigured: Boolean(process.env.HOSXP_API_URL),
      nhsoGatewayConfigured: Boolean(process.env.NHSO_API_URL),
      lineOaBasicId: process.env.LINE_OA_BASIC_ID || '@donphutdental',
    });
  });

  app.post('/api/line/send', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized: Valid Firebase ID token required.' });
      return;
    }

    const body = (req.body || {}) as LineSendBody;
    if (!body.hn || !body.recipientName) {
      res.status(400).json({ error: 'Missing required fields: hn and recipientName.' });
      return;
    }

    const flexPayload = buildLineFlexPayload(body);
    const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
    const targetUserId = body.lineUserId?.trim();

    if (accessToken && targetUserId) {
      try {
        const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            to: targetUserId,
            messages: [flexPayload],
          }),
        });

        if (!lineRes.ok) {
          const errText = await lineRes.text();
          res.status(502).json({
            delivered: false,
            deliveryMode: 'line_api',
            status: 'failed',
            error: `LINE API returned ${lineRes.status}: ${errText.slice(0, 200)}`,
            flexPayload,
          });
          return;
        }

        res.json({
          delivered: true,
          deliveryMode: 'line_api',
          status: 'sent',
          flexPayload,
        });
        return;
      } catch (err) {
        res.status(502).json({
          delivered: false,
          deliveryMode: 'line_api',
          status: 'failed',
          error: err instanceof Error ? err.message : 'LINE API request failed',
          flexPayload,
        });
        return;
      }
    }

    res.json({
      delivered: false,
      deliveryMode: 'preview_simulation',
      status: 'simulated',
      reason: !accessToken
        ? 'LINE_CHANNEL_ACCESS_TOKEN not configured on server; generated Flex Message preview.'
        : 'Patient LINE User ID not linked yet; generated Flex Message preview.',
      flexPayload,
    });
  });

  app.post('/api/line/webhook', async (req: Request & { rawBody?: Buffer }, res: Response) => {
    const channelSecret = process.env.LINE_CHANNEL_SECRET?.trim();
    if (!channelSecret) {
      res.status(503).json({ error: 'LINE_CHANNEL_SECRET is not configured on the server.' });
      return;
    }

    const signature = req.headers['x-line-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      res.status(401).json({ error: 'Missing LINE signature.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', channelSecret)
      .update(req.rawBody)
      .digest('base64');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid LINE signature.' });
      return;
    }

    const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
    const events = Array.isArray(req.body?.events) ? req.body.events : [];
    const appUrl = process.env.APP_URL || 'https://donphut-dental.local';

    for (const evt of events) {
      if (evt?.type === 'message' && evt?.message?.type === 'text' && evt?.replyToken && accessToken) {
        const text = String(evt.message.text || '').trim();
        let replyText =
          `สวัสดีค่ะ แผนกทันตกรรม รพ.ดอนพุด\n` +
          `• จองนัดหมายออนไลน์ / ตรวจคิวปัจจุบัน: ${appUrl}\n` +
          `• เวลาทำการ: จันทร์–ศุกร์ 08:30–16:00 น.`;
        if (text.includes('คิว')) {
          replyText = `ตรวจสอบคิวทันตกรรมแบบเรียลไทม์ได้ที่: ${appUrl}?view=tv`;
        } else if (text.includes('นัด')) {
          replyText = `จองนัดหมายทันตกรรมออนไลน์ได้ที่: ${appUrl}?view=patient`;
        }

        await fetch('https://api.line.me/v2/bot/message/reply', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            replyToken: evt.replyToken,
            messages: [{ type: 'text', text: replyText }],
          }),
        }).catch(() => undefined);
      }
    }

    res.json({ received: true });
  });

  app.post('/api/hosxp/sync', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized: Valid Firebase ID token required.' });
      return;
    }

    const actionRaw = typeof req.body?.action === 'string' ? req.body.action : 'sync';
    const action =
      actionRaw === 'test' ||
      actionRaw === 'lookup_hn' ||
      actionRaw === 'push_treatment' ||
      actionRaw === 'push_appointment'
        ? actionRaw
        : 'sync';
    const hnParam =
      typeof req.body?.hn === 'string'
        ? req.body.hn.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)
        : '';

    const gatewayUrlRaw = process.env.HOSXP_API_URL?.trim();
    const gatewayKey = process.env.HOSXP_API_KEY?.trim();

    if (!gatewayUrlRaw) {
      res.json({
        connected: false,
        mode: 'csv_ready',
        message:
          action === 'test'
            ? 'ยังไม่ได้ตั้งค่า HOSXP_API_URL บนเซิร์ฟเวอร์ — ระบบพร้อมใช้งานผ่านโหมดซิงก์ CSV/SQL (patient / ovst / dtmain / oapp)'
            : 'ยังไม่ได้ตั้งค่า HOSXP_API_URL บนเซิร์ฟเวอร์ — สามารถค้นหาจากฐานข้อมูลที่ซิงก์ไว้ หรือนำเข้าไฟล์ CSV จาก HOSxP ได้ทันที',
      });
      return;
    }

    const safeUrl = validateSafeHttpsUrl(gatewayUrlRaw);
    if (!safeUrl) {
      res.status(400).json({
        connected: false,
        error: 'Configured HOSXP_API_URL is invalid or targets a restricted private network address.',
      });
      return;
    }

    let endpointPath = 'sync';
    let method: 'GET' | 'POST' = 'GET';
    let forwardBody: string | undefined;

    if (action === 'test') {
      endpointPath = 'health';
      method = 'GET';
    } else if (action === 'lookup_hn') {
      if (!hnParam) {
        res.status(400).json({ connected: false, error: 'กรุณาระบุเลข HN ที่ต้องการค้นหาจาก HOSxP' });
        return;
      }
      endpointPath = `patients/${encodeURIComponent(hnParam)}`;
      method = 'GET';
    } else if (action === 'push_treatment') {
      endpointPath = 'treatments';
      method = 'POST';
      forwardBody = JSON.stringify(req.body?.payload || {});
    } else if (action === 'push_appointment') {
      endpointPath = 'appointments';
      method = 'POST';
      forwardBody = JSON.stringify(req.body?.payload || {});
    }

    const baseHref = safeUrl.toString().endsWith('/')
      ? safeUrl.toString()
      : `${safeUrl.toString()}/`;
    const endpoint = new URL(endpointPath, baseHref);
    const startedAt = Date.now();

    try {
      const upstream = await fetch(endpoint.toString(), {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(gatewayKey ? { Authorization: `Bearer ${gatewayKey}` } : {}),
        },
        body: forwardBody,
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - startedAt;

      if (!upstream.ok) {
        res.status(502).json({
          connected: false,
          latencyMs,
          error: `HOSxP Gateway responded with HTTP ${upstream.status}`,
        });
        return;
      }

      const rawData = (await upstream.json()) as Record<string, unknown>;
      // Mask any raw 13-digit CID returned by upstream gateway before returning to browser
      if (rawData && typeof rawData === 'object' && typeof rawData.cid === 'string') {
        const cleanedCid = rawData.cid.replace(/[\s-]/g, '');
        if (/^\d{13}$/.test(cleanedCid)) {
          rawData.cidMasked = maskThaiCid(cleanedCid);
        }
        delete rawData.cid;
      }
      if (
        rawData &&
        typeof rawData === 'object' &&
        rawData.patient &&
        typeof rawData.patient === 'object'
      ) {
        const pObj = rawData.patient as Record<string, unknown>;
        if (typeof pObj.cid === 'string') {
          const cleanedCid = pObj.cid.replace(/[\s-]/g, '');
          if (/^\d{13}$/.test(cleanedCid)) {
            pObj.cidMasked = maskThaiCid(cleanedCid);
          }
          delete pObj.cid;
        }
      }

      res.json({
        connected: true,
        mode: 'hosxp_api',
        latencyMs,
        message:
          action === 'test'
            ? `เชื่อมต่อ HOSxP API Gateway สำเร็จ (${latencyMs} ms)`
            : 'ซิงก์ข้อมูลกับ HOSxP API Gateway เรียบร้อยแล้ว',
        data: rawData,
      });
    } catch (err) {
      res.status(502).json({
        connected: false,
        latencyMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : 'Unable to reach HOSxP API Gateway',
      });
    }
  });

  app.post('/api/eligibility/verify', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized: Valid Firebase ID token required.' });
      return;
    }

    const rawCid = typeof req.body?.cid === 'string' ? req.body.cid.replace(/[\s-]/g, '').trim() : '';
    const rawHn = typeof req.body?.hn === 'string' ? req.body.hn.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
    const preferredSource =
      req.body?.preferredSource === 'nhso' || req.body?.preferredSource === 'hosxp'
        ? req.body.preferredSource
        : 'auto';
    const schemeHint = normalizePtTypeCode(
      typeof req.body?.schemeHint === 'string' ? req.body.schemeHint : 'UC',
      'UC'
    );

    if (rawCid && !/^\d{13}$/.test(rawCid)) {
      res.status(400).json({ error: 'กรุณากรอกเลขบัตรประชาชน 13 หลักให้ครบถ้วนและเป็นตัวเลขเท่านั้น' });
      return;
    }
    if (!rawCid && !rawHn) {
      res.status(400).json({ error: 'กรุณาระบุเลขบัตรประชาชน 13 หลัก หรือเลขประจำตัวผู้ป่วย HN อย่างน้อย 1 รายการ' });
      return;
    }

    const cidMasked = rawCid ? maskThaiCid(rawCid) : undefined;
    const cidChecksumValid = rawCid ? isValidThaiCidChecksum(rawCid) : undefined;
    const checkedAt = new Date().toISOString();

    const nhsoUrlRaw = process.env.NHSO_API_URL?.trim();
    const nhsoToken = process.env.NHSO_API_TOKEN?.trim();
    const hosxpUrlRaw = process.env.HOSXP_API_URL?.trim();
    const hosxpKey = process.env.HOSXP_API_KEY?.trim();

    const tryOrder: Array<'nhso' | 'hosxp'> =
      preferredSource === 'nhso'
        ? ['nhso', 'hosxp']
        : preferredSource === 'hosxp'
          ? ['hosxp', 'nhso']
          : rawCid
            ? ['nhso', 'hosxp']
            : ['hosxp', 'nhso'];

    let gatewayErrorNotice: string | undefined;

    for (const target of tryOrder) {
      if (target === 'nhso' && nhsoUrlRaw) {
        if (!rawCid) {
          gatewayErrorNotice = 'การตรวจสอบสิทธิ์ตรงจาก สปสช. (NHSO) จำเป็นต้องระบุเลขบัตรประชาชน 13 หลัก';
          continue;
        }
        const safeUrl = validateSafeHttpsUrl(nhsoUrlRaw);
        if (!safeUrl) {
          gatewayErrorNotice = 'NHSO_API_URL บนเซิร์ฟเวอร์ไม่ถูกต้องหรือไม่อยู่ในขอบเขตที่ปลอดภัย';
          continue;
        }
        const endpoint = new URL(
          'eligibility',
          safeUrl.toString().endsWith('/') ? safeUrl.toString() : `${safeUrl.toString()}/`
        );
        try {
          const upstream = await fetch(endpoint.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(nhsoToken ? { Authorization: `Bearer ${nhsoToken}` } : {}),
            },
            body: JSON.stringify({ cid: rawCid, hn: rawHn || undefined }),
            signal: AbortSignal.timeout(8000),
          });
          if (!upstream.ok) {
            gatewayErrorNotice = `NHSO API Gateway ตอบกลับสถานะ HTTP ${upstream.status}`;
            continue;
          }
          const payload = (await upstream.json()) as Record<string, unknown>;
          const detectedCode = normalizePtTypeCode(
            String(payload.maininscl || payload.fundCode || payload.pttype || ''),
            schemeHint
          );
          const ref = SERVER_SCHEME_ENTITLEMENTS[detectedCode];
          res.json({
            verified: Boolean(payload.active ?? true),
            gatewayConnected: true,
            sourceMode: 'nhso_api',
            sourceLabel: 'สปสช. (NHSO API)',
            pttype: detectedCode,
            schemeName: String(payload.maininsclName || payload.rightName || ref.schemeName),
            subSchemeName: payload.subinsclName ? String(payload.subinsclName) : undefined,
            statusLabel: String(payload.statusName || 'พบข้อมูลสิทธิ์ในระบบ สปสช. (Active)'),
            cidMasked,
            cidChecksumValid,
            hn: rawHn || (payload.hn ? String(payload.hn) : undefined),
            mainHospital: String(payload.hospMainName || payload.hmain_name || ref.mainHospital),
            subHospital: payload.hospSubName ? String(payload.hospSubName) : undefined,
            dentalCoverageSummary: ref.dentalCoverageSummary,
            annualLimitNote: ref.annualLimitNote,
            benefitItems: ref.benefitItems,
            requiredDocs: ref.requiredDocs,
            checkedAt,
          });
          return;
        } catch {
          gatewayErrorNotice = 'ไม่สามารถเชื่อมต่อ NHSO API Gateway ได้ชั่วคราว';
        }
      }

      if (target === 'hosxp' && hosxpUrlRaw) {
        const safeUrl = validateSafeHttpsUrl(hosxpUrlRaw);
        if (!safeUrl) {
          gatewayErrorNotice = 'HOSXP_API_URL บนเซิร์ฟเวอร์ไม่ถูกต้องหรือไม่อยู่ในขอบเขตที่ปลอดภัย';
          continue;
        }
        const endpoint = new URL(
          'eligibility',
          safeUrl.toString().endsWith('/') ? safeUrl.toString() : `${safeUrl.toString()}/`
        );
        try {
          const upstream = await fetch(endpoint.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(hosxpKey ? { Authorization: `Bearer ${hosxpKey}` } : {}),
            },
            body: JSON.stringify({ cid: rawCid || undefined, hn: rawHn || undefined }),
            signal: AbortSignal.timeout(8000),
          });
          if (!upstream.ok) {
            gatewayErrorNotice = `HOSxP API Gateway ตอบกลับสถานะ HTTP ${upstream.status}`;
            continue;
          }
          const payload = (await upstream.json()) as Record<string, unknown>;
          const detectedCode = normalizePtTypeCode(
            String(payload.pttype || payload.maininscl || payload.fundCode || ''),
            schemeHint
          );
          const ref = SERVER_SCHEME_ENTITLEMENTS[detectedCode];
          res.json({
            verified: Boolean(payload.active ?? true),
            gatewayConnected: true,
            sourceMode: 'hosxp_api',
            sourceLabel: 'HOSxP API Gateway',
            pttype: detectedCode,
            schemeName: String(payload.pttypeName || payload.rightName || ref.schemeName),
            subSchemeName: payload.subinsclName ? String(payload.subinsclName) : undefined,
            statusLabel: String(payload.statusName || 'พบข้อมูลสิทธิ์จากเวชระเบียน HOSxP'),
            cidMasked,
            cidChecksumValid,
            hn: rawHn || (payload.hn ? String(payload.hn) : undefined),
            mainHospital: String(payload.hospMainName || payload.hmainName || ref.mainHospital),
            subHospital: payload.hospSubName ? String(payload.hospSubName) : undefined,
            dentalCoverageSummary: ref.dentalCoverageSummary,
            annualLimitNote: ref.annualLimitNote,
            benefitItems: ref.benefitItems,
            requiredDocs: ref.requiredDocs,
            checkedAt,
          });
          return;
        } catch {
          gatewayErrorNotice = 'ไม่สามารถเชื่อมต่อ HOSxP API Gateway ได้ชั่วคราว';
        }
      }
    }

    const ref = SERVER_SCHEME_ENTITLEMENTS[schemeHint];
    const missingEnvMessage =
      preferredSource === 'nhso' && !nhsoUrlRaw
        ? 'ยังไม่ได้ตั้งค่า NHSO_API_URL บนเซิร์ฟเวอร์ — แสดงเกณฑ์สิทธิทันตกรรมอ้างอิงตามหมวดสิทธิที่เลือก'
        : preferredSource === 'hosxp' && !hosxpUrlRaw
          ? 'ยังไม่ได้ตั้งค่า HOSXP_API_URL บนเซิร์ฟเวอร์ — แสดงเกณฑ์สิทธิทันตกรรมอ้างอิงตามหมวดสิทธิที่เลือก'
          : 'ยังไม่ได้เชื่อมต่อ API ภายนอก (NHSO_API_URL / HOSXP_API_URL) — แสดงข้อมูลสิทธิอ้างอิงและพร้อมส่งให้ห้องบัตรตรวจสอบหน้างาน';

    res.json({
      verified: false,
      gatewayConnected: false,
      sourceMode: 'clinic_reference',
      sourceLabel: 'ฐานข้อมูลอ้างอิง รพ.ดอนพุด',
      pttype: schemeHint,
      schemeName: ref.schemeName,
      statusLabel:
        cidChecksumValid === false
          ? 'รูปแบบเลขบัตรประชาชน 13 หลักไม่ผ่านหลักตรวจสอบ (Mod-11) — แสดงสิทธิอ้างอิง'
          : 'แสดงข้อมูลสิทธิทันตกรรมอ้างอิง (รอยืนยันสิทธิ์จริง ณ ห้องบัตร / Gateway)',
      cidMasked,
      cidChecksumValid,
      hn: rawHn || undefined,
      mainHospital: ref.mainHospital,
      dentalCoverageSummary: ref.dentalCoverageSummary,
      annualLimitNote: ref.annualLimitNote,
      benefitItems: ref.benefitItems,
      requiredDocs: ref.requiredDocs,
      gatewayNotice: gatewayErrorNotice || missingEnvMessage,
      checkedAt,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Don Phut DentalCare server running on http://0.0.0.0:${port}`);
  });
}

startServer();
