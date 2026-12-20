import { generateQrSvg } from './qrCode';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fnv1aChecksum(input) {
  let hash = 0x811c9dc5;
  const str = String(input || '');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
}

export function buildOfflineReceiptPayload({
  groupName = 'SakhiNidhi SHG',
  memberName = 'Member',
  role = 'सदस्य',
  type = 'passbook',
  amount = 0,
  totalSavings = 0,
  loanBalance = 0,
  date = new Date().toISOString().slice(0, 10),
  ckycVerified = false
} = {}) {
  const core = {
    v: 1,
    app: 'SakhiNidhi',
    g: String(groupName).slice(0, 28),
    m: String(memberName).slice(0, 28),
    r: String(role).slice(0, 18),
    t: type,
    a: Math.round(Number(amount) || 0),
    s: Math.round(Number(totalSavings) || 0),
    l: Math.round(Number(loanBalance) || 0),
    d: String(date).slice(0, 10),
    k: ckycVerified ? 1 : 0
  };
  const sig = fnv1aChecksum(JSON.stringify(core));
  return {
    payloadString: JSON.stringify({ ...core, sig }),
    sig,
    core
  };
}

export function generateReceiptHtml({
  groupName = 'SakhiNidhi SHG',
  memberName = 'Member',
  role = 'सदस्य',
  type = 'passbook',
  amount = 0,
  totalSavings = 0,
  loanBalance = 0,
  date = new Date().toISOString().slice(0, 10),
  ckycVerified = false
} = {}) {
  const { payloadString, sig } = buildOfflineReceiptPayload({
    groupName,
    memberName,
    role,
    type,
    amount,
    totalSavings,
    loanBalance,
    date,
    ckycVerified
  });
  const qrSvg = generateQrSvg(payloadString, { size: 170, fg: '#165A3E', bg: '#FFFFFF', margin: 2 });
  const typeLabel = type === 'meeting_receipt'
    ? 'Weekly Meeting Receipt'
    : type === 'repayment_receipt'
      ? 'Loan Repayment Receipt'
      : 'Offline Digital Passbook';

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: Arial, sans-serif; background: #F8FAFC; color: #0F172A; padding: 24px; }
      .card { max-width: 420px; margin: 0 auto; background: #FFFFFF; border: 2px solid #165A3E; border-radius: 16px; padding: 20px; }
      .brand { color: #165A3E; font-size: 20px; font-weight: 900; margin: 0 0 4px 0; }
      .sub { color: #475569; font-size: 12px; margin: 0 0 14px 0; }
      .badge { display: inline-block; background: #ECFDF5; color: #065F46; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: bold; margin-bottom: 12px; }
      .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #E2E8F0; font-size: 13px; }
      .label { color: #64748B; font-weight: 600; }
      .val { font-weight: 800; color: #0F172A; }
      .qr { text-align: center; margin-top: 16px; padding-top: 14px; border-top: 1px dashed #CBD5E1; }
      .sig { font-family: monospace; font-size: 11px; color: #475569; margin-top: 6px; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="brand">सखीनिधि · SakhiNidhi</div>
      <div class="sub">${escapeHtml(groupName)} • ${escapeHtml(typeLabel)}</div>
      <div class="badge">${ckycVerified ? 'CKYC Verified' : 'Offline Verified'} · #${escapeHtml(sig)}</div>
      <div class="row"><span class="label">Member</span><span class="val">${escapeHtml(memberName)}</span></div>
      <div class="row"><span class="label">Position</span><span class="val">${escapeHtml(role)}</span></div>
      <div class="row"><span class="label">Date</span><span class="val">${escapeHtml(date)}</span></div>
      ${Number(amount) > 0 ? `<div class="row"><span class="label">Receipt Amount</span><span class="val">₹${Number(amount).toLocaleString('en-IN')}</span></div>` : ''}
      <div class="row"><span class="label">Total Savings</span><span class="val">₹${Math.round(Number(totalSavings) || 0).toLocaleString('en-IN')}</span></div>
      <div class="row"><span class="label">Loan Balance</span><span class="val">₹${Math.round(Number(loanBalance) || 0).toLocaleString('en-IN')}</span></div>
      <div class="qr">
        ${qrSvg}
        <div class="sig">Scan offline to verify balance • Code ${escapeHtml(sig)}</div>
      </div>
    </div>
  </body>
</html>`;
}

export async function shareMemberReceiptPdf(params = {}, { printToFileAsync, isAvailableAsync, shareAsync } = {}) {
  const html = generateReceiptHtml(params);
  const { uri } = await printToFileAsync({ html });
  if (await isAvailableAsync()) {
    await shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: `${params.memberName || 'Member'} — SakhiNidhi Receipt`
    });
  }
  return uri;
}
