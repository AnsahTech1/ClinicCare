import type {
  Language,
  SmsDeliveryState,
  SmsMode,
  SmsPreviewRecord,
  SmsTemplateType,
} from '../src/types/opd.ts';
import { appendAuditLog, db } from './db.ts';

/**
 * Server-side SMS Adapter (runs on Express server in server.ts).
 * Credentials (MTN_SMS_SANDBOX_KEY / MTN_SMS_SANDBOX_URL) stay strictly on server process.env
 * and are never returned to the browser, frontend bundle, or audit logs.
 */

const GSM7_BASIC = new Set(
  Array.from(
    '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
  )
);
const GSM7_EXT = new Set(Array.from('^{}\\[~]|€'));

export function computeSmsSegments(text: string): {
  encoding: 'GSM-7' | 'UCS-2';
  charCount: number;
  segmentCount: number;
} {
  let isGsm7 = true;
  let septets = 0;
  for (const ch of text) {
    if (GSM7_BASIC.has(ch)) {
      septets += 1;
    } else if (GSM7_EXT.has(ch)) {
      septets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }

  if (isGsm7) {
    const segmentCount = septets === 0 ? 1 : septets <= 160 ? 1 : Math.ceil(septets / 153);
    return { encoding: 'GSM-7', charCount: septets, segmentCount };
  }

  const units = text.length;
  const segmentCount = units === 0 ? 1 : units <= 70 ? 1 : Math.ceil(units / 67);
  return { encoding: 'UCS-2', charCount: units, segmentCount };
}

export function getSmsMode(): SmsMode {
  const modeEnv = String(process.env.MTN_SMS_MODE || '').toLowerCase();
  const hasKey = Boolean(process.env.MTN_SMS_SANDBOX_KEY && process.env.MTN_SMS_SANDBOX_URL);
  if (modeEnv === 'sandbox' && hasKey) {
    return 'sandbox';
  }
  return 'simulated';
}

function formatDayMonth(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return isoDate;
}

export function renderSmsTemplate(params: {
  templateType: SmsTemplateType;
  language: Language;
  bookingRef: string;
  scheduledDate?: string;
  scheduledTime?: string;
  departmentName?: string;
  queueToken?: string;
}): string {
  const ddmm = params.scheduledDate ? formatDayMonth(params.scheduledDate) : '';
  const hhmm = params.scheduledTime || '';
  const dept = params.departmentName || '';

  if (params.templateType === 'CONFIRMED') {
    if (params.language === 'fr') {
      return `Clinic Care: RDV ${params.bookingRef} le ${ddmm} à ${hhmm}, ${dept}. Apportez votre CNI. Horaire non garanti.`;
    }
    return `Clinic Care: booking ${params.bookingRef} on ${ddmm} at ${hhmm}, ${dept}. Bring your ID. Not a guaranteed consultation time.`;
  }

  if (params.templateType === 'RESCHEDULED') {
    if (params.language === 'fr') {
      return `Clinic Care: RDV ${params.bookingRef} reporté au ${ddmm} à ${hhmm}, ${dept}. Horaire non garanti.`;
    }
    return `Clinic Care: booking ${params.bookingRef} rescheduled to ${ddmm} at ${hhmm}, ${dept}. Not a guaranteed consultation time.`;
  }

  if (params.templateType === 'CANCELLED') {
    if (params.language === 'fr') {
      return `Clinic Care: RDV ${params.bookingRef} du ${ddmm} à ${hhmm} annulé. Reprise possible en ligne.`;
    }
    return `Clinic Care: booking ${params.bookingRef} for ${ddmm} at ${hhmm} is cancelled.`;
  }

  // NEARLY_NEXT
  const token = params.queueToken || params.bookingRef;
  if (params.language === 'fr') {
    return `Clinic Care: votre numéro ${token} est bientôt appelé.`;
  }
  return `Clinic Care: your number ${token} is nearly next.`;
}

function mapSmsRow(row: Record<string, unknown>, reused = false): SmsPreviewRecord {
  return {
    id: String(row.id),
    bookingRef: String(row.booking_ref),
    phone: String(row.phone),
    templateType: row.template_type as SmsTemplateType,
    language: row.language as Language,
    body: String(row.body),
    encoding: row.encoding as 'GSM-7' | 'UCS-2',
    charCount: Number(row.char_count),
    segmentCount: Number(row.segment_count),
    smsMode: row.sms_mode as SmsMode,
    deliveryState: row.delivery_state as SmsDeliveryState,
    idempotencyKey: String(row.idempotency_key),
    reused,
    createdAt: String(row.created_at),
  };
}

export async function dispatchOpdSms(params: {
  bookingRef: string;
  phone: string;
  templateType: SmsTemplateType;
  language: Language;
  scheduledDate?: string;
  scheduledTime?: string;
  departmentName?: string;
  queueToken?: string;
  consentGiven: boolean;
  idempotencyKey: string;
  departmentId?: string;
}): Promise<SmsPreviewRecord> {
  if (!params.consentGiven) {
    throw new Error('Explicit SMS consent is required before sending.');
  }
  if (!params.idempotencyKey) {
    throw new Error('Idempotency key is required for SMS dispatch.');
  }

  // Atomic deduplication check first
  const existing = db
    .prepare('SELECT * FROM sms_messages WHERE idempotency_key = ?')
    .get(params.idempotencyKey) as Record<string, unknown> | undefined;
  if (existing) {
    return mapSmsRow(existing, true);
  }

  const body = renderSmsTemplate({
    templateType: params.templateType,
    language: params.language,
    bookingRef: params.bookingRef,
    scheduledDate: params.scheduledDate,
    scheduledTime: params.scheduledTime,
    departmentName: params.departmentName,
    queueToken: params.queueToken,
  });
  const seg = computeSmsSegments(body);
  const smsMode = getSmsMode();

  let deliveryState: SmsDeliveryState = 'SIMULATED_QUEUED';
  if (smsMode === 'sandbox') {
    const url = String(process.env.MTN_SMS_SANDBOX_URL || '');
    const apiKey = String(process.env.MTN_SMS_SANDBOX_KEY || '');
    const sender = String(process.env.MTN_SMS_SENDER_ID || 'ClinicCare');
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          to: params.phone,
          from: sender,
          message: body,
        }),
      });
      deliveryState = resp.ok ? 'SANDBOX_DISPATCHED' : 'SANDBOX_UNREACHABLE_QUEUED';
    } catch {
      deliveryState = 'SANDBOX_UNREACHABLE_QUEUED';
    }
  }

  const id = `SMS-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const now = new Date().toISOString();

  // Atomic INSERT OR IGNORE protects against concurrent retries
  db.prepare(
    `INSERT OR IGNORE INTO sms_messages (
      id, booking_ref, phone, template_type, language, body, encoding,
      char_count, segment_count, sms_mode, delivery_state, idempotency_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.bookingRef,
    params.phone,
    params.templateType,
    params.language,
    body,
    seg.encoding,
    seg.charCount,
    seg.segmentCount,
    smsMode,
    deliveryState,
    params.idempotencyKey,
    now
  );

  const row = db
    .prepare('SELECT * FROM sms_messages WHERE idempotency_key = ?')
    .get(params.idempotencyKey) as Record<string, unknown>;

  if (String(row.id) === id) {
    appendAuditLog({
      actorId: 'SMS_ADAPTER',
      actorRole: 'PATIENT_SELF',
      departmentId: params.departmentId || 'DEPT-GM',
      shiftId: 'PUBLIC_PORTAL',
      action: 'SMS_DISPATCHED',
      entityType: 'APPOINTMENT',
      entityId: params.bookingRef,
      summary: `Dispatched ${params.templateType} SMS (${smsMode}, ${deliveryState}, ${seg.segmentCount} seg) — no credentials logged`,
    });
    return mapSmsRow(row, false);
  }

  return mapSmsRow(row, true);
}

export function listSmsForBooking(bookingRef: string): SmsPreviewRecord[] {
  return db
    .prepare('SELECT * FROM sms_messages WHERE UPPER(booking_ref) = UPPER(?) ORDER BY created_at DESC')
    .all(bookingRef)
    .map((r) => mapSmsRow(r as Record<string, unknown>, false));
}
