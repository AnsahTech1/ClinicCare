import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

// Configure isolated temporary DB and server-only canary secret BEFORE importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cliniccare-opd-test-'));
process.env.OPD_DB_PATH = path.join(tmpDir, 'test-opd.db');
process.env.OPD_NO_LISTEN = '1';
process.env.MTN_SMS_MODE = 'sandbox';
process.env.MTN_SMS_SANDBOX_URL = 'https://127.0.0.1:9/mtn-sandbox-unreachable';
process.env.MTN_SMS_SANDBOX_KEY = 'CANARY_MTN_SECRET_DO_NOT_LEAK_9988';
process.env.MTN_SMS_SENDER_ID = 'ClinicCare';

const { createApiApp } = await import('../server.ts');
const { db, todayIsoDate } = await import('../server/db.ts');
const { computeSmsSegments, renderSmsTemplate } = await import('../server/smsAdapter.ts');

let server: http.Server;
let baseUrl = '';

async function jsonReq(
  pathname: string,
  options: RequestInit = {}
): Promise<{ status: number; data: Record<string, unknown>; rawText: string }> {
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const rawText = await res.text();
  const data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  return { status: res.status, data, rawText };
}

describe('Clinic Care OPD Concrete Additions Verification', () => {
  before(async () => {
    const app = createApiApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. 20 forced retries of one SMS send produce exactly one message', async () => {
    const idemKey = `IDEM-20-RETRIES-${Date.now()}`;
    const requests = Array.from({ length: 20 }, () =>
      jsonReq('/api/public/sms/nearly-next', {
        method: 'POST',
        headers: { 'X-Idempotency-Key': idemKey },
        body: JSON.stringify({
          bookingRef: 'OPD-2026-0101',
          consentGiven: true,
          language: 'en',
          idempotencyKey: idemKey,
        }),
      })
    );

    const results = await Promise.all(requests);
    for (const r of results) {
      assert.ok(r.status === 200 || r.status === 201, `Unexpected HTTP status ${r.status}`);
    }

    const row = db
      .prepare('SELECT COUNT(*) AS cnt FROM sms_messages WHERE idempotency_key = ?')
      .get(idemKey) as { cnt: number };
    assert.equal(row.cnt, 1, 'Expected exactly 1 SMS row across 20 concurrent retries');

    const firstId = (results[0].data.smsPreview as { id: string }).id;
    for (const r of results) {
      assert.equal((r.data.smsPreview as { id: string }).id, firstId);
    }
  });

  it('2. No credentials appear in frontend bundle, API responses, or audit logs', async () => {
    const canary = 'CANARY_MTN_SECRET_DO_NOT_LEAK_9988';

    const meta = await jsonReq('/api/public/metadata');
    const lookup = await jsonReq('/api/public/appointments/lookup?bookingRef=OPD-2026-0101&phone=%2B237600000101');
    const audit = await jsonReq('/api/audit');

    assert.equal(meta.data.smsMode, 'sandbox');
    for (const payload of [meta.rawText, lookup.rawText, audit.rawText]) {
      assert.equal(payload.includes(canary), false, 'API response leaked server SMS credential');
      assert.equal(payload.includes('MTN_SMS_SANDBOX_KEY'), false, 'API response leaked env var name');
    }

    // Verify dist/ frontend bundle if built
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      const stack = [distDir];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, entry.name);
          if (entry.isDirectory()) {
            stack.push(full);
          } else if (/\.(js|css|html)$/i.test(entry.name)) {
            const content = fs.readFileSync(full, 'utf8');
            assert.equal(content.includes(canary), false, `Bundle file ${entry.name} leaked canary secret`);
            assert.equal(
              content.includes('MTN_SMS_SANDBOX_KEY'),
              false,
              `Bundle file ${entry.name} exposed MTN_SMS_SANDBOX_KEY`
            );
            assert.equal(
              content.includes('firebase-admin'),
              false,
              `Bundle file ${entry.name} included server firebase-admin`
            );
          }
        }
      }
    }
  });

  it('3. Offline SMS requests send once after reconnect and only for active bookings', async () => {
    // Active booking offline reconnect simulation (sent twice upon reconnect)
    const activeOfflineKey = `LOCAL-SMS-ACTIVE-${Date.now()}`;
    const firstReconnect = await jsonReq('/api/public/sms/nearly-next', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': activeOfflineKey },
      body: JSON.stringify({
        bookingRef: 'OPD-2026-0102',
        consentGiven: true,
        language: 'fr',
        idempotencyKey: activeOfflineKey,
      }),
    });
    const secondReconnect = await jsonReq('/api/public/sms/nearly-next', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': activeOfflineKey },
      body: JSON.stringify({
        bookingRef: 'OPD-2026-0102',
        consentGiven: true,
        language: 'fr',
        idempotencyKey: activeOfflineKey,
      }),
    });

    assert.equal(firstReconnect.status, 201);
    assert.equal(secondReconnect.status, 200);
    const activeCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM sms_messages WHERE idempotency_key = ?')
      .get(activeOfflineKey) as { cnt: number };
    assert.equal(activeCount.cnt, 1);

    // Book a new appointment, then cancel it while offline queued SMS is waiting
    const futureDate = '2026-12-28';
    const created = await jsonReq('/api/public/appointments', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': `BOOK-CANCEL-${Date.now()}` },
      body: JSON.stringify({
        patientName: 'Test Cancel Patient',
        dob: '1991-04-12',
        sex: 'F',
        phone: '+237677112233',
        preferredLanguage: 'en',
        departmentId: 'DEPT-GM',
        doctorId: 'STAFF-DOC-01',
        scheduledDate: futureDate,
        scheduledTime: '09:00',
        reasonForVisit: 'Follow-up check',
        consentGiven: true,
      }),
    });
    assert.equal(created.status, 201);
    const createdAppt = created.data.appointment as { id: string; bookingRef: string };

    const cancelled = await jsonReq(`/api/public/appointments/${createdAppt.id}/cancel`, {
      method: 'POST',
    });
    assert.equal(cancelled.status, 200);

    const inactiveOfflineKey = `LOCAL-SMS-CANCELLED-${Date.now()}`;
    const reconnectCancelled = await jsonReq('/api/public/sms/nearly-next', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': inactiveOfflineKey },
      body: JSON.stringify({
        bookingRef: createdAppt.bookingRef,
        consentGiven: true,
        language: 'en',
        idempotencyKey: inactiveOfflineKey,
      }),
    });
    assert.equal(reconnectCancelled.status, 409);
    assert.equal(reconnectCancelled.data.skippedInactive, true);

    const inactiveCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM sms_messages WHERE idempotency_key = ?')
      .get(inactiveOfflineKey) as { cnt: number };
    assert.equal(inactiveCount.cnt, 0, 'Inactive/cancelled booking must not send queued offline SMS');
  });

  it('4. Hold expiry releases the slot and prevents overlapping bookings for the same patient', async () => {
    const testDate = '2026-12-29';
    const testTime = '10:00';
    // DEPT-SUR has slotCapacity = 2; book 1 appointment first so 1 spot remains
    const firstBook = await jsonReq('/api/public/appointments', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': `SUR-FILL-${Date.now()}` },
      body: JSON.stringify({
        patientName: 'Slot Holder A',
        dob: '1988-02-02',
        sex: 'M',
        phone: '+237677445566',
        preferredLanguage: 'en',
        departmentId: 'DEPT-SUR',
        doctorId: 'STAFF-SPEC-01',
        scheduledDate: testDate,
        scheduledTime: testTime,
        reasonForVisit: 'Surgical review',
        consentGiven: true,
      }),
    });
    assert.equal(firstBook.status, 201);

    // Overlapping booking for the SAME patient (same phone + date + time) must return 409
    const overlapBook = await jsonReq('/api/public/appointments', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': `OVERLAP-${Date.now()}` },
      body: JSON.stringify({
        patientName: 'Slot Holder A',
        dob: '1988-02-02',
        sex: 'M',
        phone: '+237677445566',
        preferredLanguage: 'en',
        departmentId: 'DEPT-GM',
        doctorId: 'STAFF-DOC-01',
        scheduledDate: testDate,
        scheduledTime: testTime,
        reasonForVisit: 'Overlap check',
        consentGiven: true,
      }),
    });
    assert.equal(overlapBook.status, 409);

    // Hold the last remaining spot in DEPT-SUR for 1 second
    const holdRes = await jsonReq('/api/public/holds', {
      method: 'POST',
      body: JSON.stringify({
        departmentId: 'DEPT-SUR',
        scheduledDate: testDate,
        scheduledTime: testTime,
        sessionToken: 'SESS-HOLDER-1',
        holdSeconds: 1,
      }),
    });
    assert.equal(holdRes.status, 201);

    // Another session immediately sees slot as full and gets 409 on hold
    const slotsBeforeExpiry = await jsonReq(
      `/api/public/slots?departmentId=DEPT-SUR&date=${testDate}&sessionToken=SESS-OTHER-2`
    );
    const targetSlotBefore = (slotsBeforeExpiry.data.slots as Array<{ time: string; isFull: boolean }>).find(
      (s) => s.time === testTime
    );
    assert.equal(targetSlotBefore?.isFull, true);

    const blockedHold = await jsonReq('/api/public/holds', {
      method: 'POST',
      body: JSON.stringify({
        departmentId: 'DEPT-SUR',
        scheduledDate: testDate,
        scheduledTime: testTime,
        sessionToken: 'SESS-OTHER-2',
        holdSeconds: 60,
      }),
    });
    assert.equal(blockedHold.status, 409);

    // Wait for 1-second hold to expire and verify slot releases cleanly
    await new Promise((r) => setTimeout(r, 1200));

    const slotsAfterExpiry = await jsonReq(
      `/api/public/slots?departmentId=DEPT-SUR&date=${testDate}&sessionToken=SESS-OTHER-2`
    );
    const targetSlotAfter = (slotsAfterExpiry.data.slots as Array<{ time: string; isFull: boolean }>).find(
      (s) => s.time === testTime
    );
    assert.equal(targetSlotAfter?.isFull, false);
  });

  it('5. Theme choice persists across navigation and reload', () => {
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const appCtx = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');

    assert.ok(
      indexHtml.includes("localStorage.getItem('cliniccare_theme')"),
      'index.html must restore theme before initial render'
    );
    assert.ok(
      appCtx.includes("localStorage.setItem('cliniccare_theme', theme)"),
      'AppContext must persist theme choice in localStorage'
    );
    assert.ok(
      appCtx.includes("document.documentElement.classList.toggle('dark', theme === 'dark')"),
      'AppContext must apply dark class to root document element'
    );
  });

  it('6. Estimate hides when no queue data exists & SMS templates report true segment counts', async () => {
    // Verify waitEstimate hides when 0 active patients are waiting today
    const today = todayIsoDate();
    db.prepare(
      `UPDATE appointments SET status = 'COMPLETED'
       WHERE scheduled_date = ? AND status IN ('ARRIVED', 'WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR')`
    ).run(today);

    const meta = await jsonReq('/api/public/metadata');
    const waitEstimate = meta.data.waitEstimate as {
      supported: boolean;
      estimatedMinutes: number | null;
      activeWaitingCount: number;
    };
    assert.equal(waitEstimate.supported, false);
    assert.equal(waitEstimate.estimatedMinutes, null);
    assert.equal(waitEstimate.activeWaitingCount, 0);

    const portalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PatientPortal.tsx'), 'utf8');
    assert.ok(
      portalSrc.includes('!loadingMeta && !isOffline && waitEstimate?.supported'),
      'PatientPortal must hide wait estimate card when no queue data exists'
    );

    // Check EN & FR SMS template wording & true segment counts
    const confEn = renderSmsTemplate({
      templateType: 'CONFIRMED',
      language: 'en',
      bookingRef: 'OPD-2026-0101',
      scheduledDate: '2026-12-04',
      scheduledTime: '09:00',
      departmentName: 'General Medicine',
    });
    assert.equal(
      confEn,
      'Clinic Care: booking OPD-2026-0101 on 04/12 at 09:00, General Medicine. Bring your ID. Not a guaranteed consultation time.'
    );
    assert.equal(computeSmsSegments(confEn).segmentCount, 1);

    const nextEn = renderSmsTemplate({
      templateType: 'NEARLY_NEXT',
      language: 'en',
      bookingRef: 'OPD-2026-0101',
      queueToken: 'GM-001',
    });
    assert.equal(nextEn, 'Clinic Care: your number GM-001 is nearly next.');
    assert.equal(computeSmsSegments(nextEn).segmentCount, 1);
  });
});
