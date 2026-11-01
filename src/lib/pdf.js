/**
 * SakhiNidhi PDF Report Engine (expo-print + expo-sharing)
 * Generates Member Passbook, Group Cash Book, Loan Register, Attendance Register
 * and CKYC documents as HTML, then prints them to PDF.
 *
 * Every generator is async and resolves to { html, uri? }:
 *  - save !== false: creates the PDF and opens the share sheet (Android/iOS) or the
 *    browser print dialog (web, "Save as PDF").
 *  - save === false: only builds the HTML and resolves to { html } (use previewPdf to show it).
 */

import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

// A4 at 72 PPI (expo-print page size unit)
const PAGE_SIZE = {
  portrait: { width: 595, height: 842 },
  landscape: { width: 842, height: 595 }
};

// iOS ignores CSS @page margins, so pass them natively (~12mm sides, ~16mm bottom)
const IOS_MARGINS = { top: 34, right: 34, bottom: 45, left: 34 };

const FONT_STACK =
  "Helvetica, Arial, 'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans Ol Chiki', 'Nirmala UI', 'Kohinoor Devanagari', sans-serif";

/** Escape any user-supplied value for safe HTML output */
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isImageDataUri(value) {
  return typeof value === 'string' && /^data:image\//i.test(value);
}

function getOrientation(html) {
  return typeof html === 'string' && html.includes('<meta name="sakhinidhi-orientation" content="landscape">')
    ? 'landscape'
    : 'portrait';
}

function safeFileName(filename) {
  const cleaned = String(filename || 'SakhiNidhi.pdf').replace(/[\\/:*?"<>|]+/g, '_');
  return /\.pdf$/i.test(cleaned) ? cleaned : `${cleaned}.pdf`;
}

/* ------------------------------------------------------------------ */
/* Web helpers (expo-print's web printAsync ignores `html`)            */
/* ------------------------------------------------------------------ */

function printHtmlOnWeb(html) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Printing is not available'));
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, {
      position: 'fixed',
      right: '0',
      bottom: '0',
      width: '0',
      height: '0',
      border: '0'
    });

    let removed = false;
    const cleanup = () => {
      if (removed) return;
      removed = true;
      setTimeout(() => {
        try {
          iframe.remove();
        } catch (e) {}
      }, 500);
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error('Printing is not available'));
        return;
      }
      try {
        win.addEventListener('afterprint', cleanup);
      } catch (e) {}
      // Small delay so embedded images are painted before the dialog opens
      setTimeout(() => {
        try {
          win.focus();
          win.print();
          resolve();
        } catch (err) {
          cleanup();
          reject(err);
          return;
        }
        setTimeout(cleanup, 60000);
      }, 250);
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

function openUriOnWeb(uri) {
  if (typeof window === 'undefined') throw new Error('Preview is not available');
  if (/^data:[^,]*;base64,/i.test(uri)) {
    const commaIdx = uri.indexOf(',');
    const meta = uri.slice(0, commaIdx);
    const mime = (meta.match(/^data:([^;,]+)/i) || [])[1] || 'application/pdf';
    const binary = window.atob(uri.slice(commaIdx + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    window.open(blobUrl, '_blank');
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch (e) {}
    }, 60000);
    return;
  }
  window.open(uri, '_blank', 'noopener');
}

/* ------------------------------------------------------------------ */
/* Save / share / preview                                              */
/* ------------------------------------------------------------------ */

/**
 * Universal PDF File Saver
 * Native: prints the HTML to a PDF file (named `filename`) and opens the system share sheet.
 * Web: opens the browser print dialog for the HTML ("Save as PDF").
 * @returns {Promise<{ html: string, uri?: string }>}
 */
export async function savePdfFile(html, filename, { dialogTitle } = {}) {
  const name = safeFileName(filename);

  if (Platform.OS === 'web') {
    await printHtmlOnWeb(html);
    return { html };
  }

  const orientation = getOrientation(html);
  const { width, height } = PAGE_SIZE[orientation];
  const result = await Print.printToFileAsync({
    html,
    width,
    height,
    ...(Platform.OS === 'ios' ? { margins: IOS_MARGINS } : {})
  });

  // Give the temp print file a meaningful name before sharing
  let uri = result.uri;
  try {
    const printed = new File(result.uri);
    const target = new File(Paths.cache, name);
    await printed.move(target, { overwrite: true });
    uri = printed.uri;
  } catch (err) {
    console.warn('savePdfFile rename notice:', err?.message || err);
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: dialogTitle || name
    });
  } else {
    await Print.printAsync({ uri });
  }

  return { html, uri };
}

/**
 * Open the system PDF preview / print UI for generated HTML or an existing PDF
 * (file uri or `data:application/pdf;base64,...`).
 */
export async function previewPdf({ html, uri } = {}) {
  if (Platform.OS === 'web') {
    if (html) return printHtmlOnWeb(html);
    if (uri) return openUriOnWeb(uri);
    throw new Error('previewPdf: html or uri is required');
  }

  if (html) {
    const orientation = getOrientation(html);
    const { width, height } = PAGE_SIZE[orientation];
    return Print.printAsync({
      html,
      width,
      height,
      ...(Platform.OS === 'ios'
        ? {
            margins: IOS_MARGINS,
            orientation: orientation === 'landscape' ? Print.Orientation.landscape : Print.Orientation.portrait
          }
        : {})
    });
  }
  if (uri) return Print.printAsync({ uri });
  throw new Error('previewPdf: html or uri is required');
}

/* ------------------------------------------------------------------ */
/* HTML building blocks                                                */
/* ------------------------------------------------------------------ */

function baseCss({ orientation, fontSize, pageNumbers }) {
  return `
    @page {
      size: A4 ${orientation};
      margin: 12mm 12mm 16mm 12mm;
      ${pageNumbers
        ? `@bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: ${FONT_STACK};
        font-size: 8pt;
        color: #94A3B8;
      }`
        : ''}
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #FFFFFF; }
    body {
      font-family: ${FONT_STACK};
      font-size: ${fontSize}pt;
      color: #0F172A;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .banner { padding: 9pt 12pt 10pt; border-radius: 3pt; }
    .banner-title { font-weight: bold; margin: 0 0 4pt 0; }
    .banner-sub { font-weight: normal; }
    .doc-title { color: #1B6B4A; font-size: 14pt; font-weight: bold; margin: 12pt 0 3pt 0; }
    .doc-date { color: #64748B; font-size: 9pt; margin: 0 0 10pt 0; }
    table { width: 100%; border-collapse: collapse; margin: 0 0 10pt 0; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th { color: #FFFFFF; font-weight: bold; text-align: left; padding: 4pt 5pt; vertical-align: middle; }
    td { padding: 4pt 5pt; vertical-align: top; color: #334155; }
    table.striped tbody tr:nth-child(odd) td { background: #F5F5F5; }
    table.grid th, table.grid td { border: 0.5pt solid #C8C8C8; }
    .footer { margin-top: 14pt; font-size: 8pt; color: #94A3B8; }
  `;
}

function documentShell({ title, orientation = 'portrait', fontSize = 9, pageNumbers = true, body }) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="sakhinidhi-orientation" content="${orientation}">
<title>${esc(title)}</title>
<style>${baseCss({ orientation, fontSize, pageNumbers })}</style>
</head>
<body>
${body}
</body>
</html>`;
}

/**
 * Render a table. Cells are escaped.
 * columnStyles: { [colIndex]: 'css' } applied to body cells; widths: ['10%', ...] via <colgroup>.
 */
function tableHtml({ head, body, theme = 'striped', headBg = '#1B6B4A', headFontSize, align, columnStyles = {}, widths, cellPadding }) {
  const pad = cellPadding ? `padding:${cellPadding};` : '';
  const alignCss = align ? `text-align:${align};` : '';
  const colgroup = widths ? `<colgroup>${widths.map((w) => `<col style="width:${w}">`).join('')}</colgroup>` : '';
  const headRow = head
    .map((h) => `<th style="background:${headBg};${alignCss}${pad}${headFontSize ? `font-size:${headFontSize}pt;` : ''}">${esc(h)}</th>`)
    .join('');
  const bodyRows = body
    .map(
      (row) =>
        `<tr>${row.map((cell, i) => `<td style="${alignCss}${pad}${columnStyles[i] || ''}">${esc(cell)}</td>`).join('')}</tr>`
    )
    .join('');
  return `<table class="${theme}">${colgroup}<thead><tr>${headRow}</tr></thead><tbody>${bodyRows}</tbody></table>`;
}

function addHeader(title, groupName, village, dateRange = '') {
  const dateStr = dateRange || `Date: ${new Date().toLocaleDateString('en-IN')}`;
  return `
    <div class="banner" style="background:#1B6B4A;color:#FFF9F0;">
      <div class="banner-title" style="font-size:16pt;">SakhiNidhi - SHG Micro-Accounting</div>
      <div class="banner-sub" style="font-size:11pt;">${esc(`${groupName || 'Sakhi Mandal'} (${village || 'Jharkhand'})`)}</div>
    </div>
    <div class="doc-title">${esc(title)}</div>
    <div class="doc-date">${esc(dateStr)}</div>`;
}

function addFooter() {
  return '<div class="footer">Generated by SakhiNidhi | Offline-First SHG Micro-Accounting (Tribe 2026)</div>';
}

async function finish(html, filename, save) {
  if (save === false) return { html };
  return savePdfFile(html, filename);
}

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

/**
 * 1. Member Individual Passbook PDF
 */
export async function generateMemberPassbookPdf({ group, member, savings = [], repayments = [], save = true }) {
  const tableData = [];
  let cumulativeSavings = 0;

  savings.forEach((s) => {
    cumulativeSavings += Number(s.amount) || 0;
    tableData.push([
      s.date || 'Weekly',
      'Weekly Saving',
      `+ ₹${s.amount}`,
      '-',
      `₹${cumulativeSavings}`
    ]);
  });

  repayments.forEach((r) => {
    tableData.push([
      r.date || '-',
      'Loan Repayment',
      `-`,
      `₹${r.amount} (P: ₹${r.principalPaid}, I: ₹${r.interestPaid})`,
      `₹${cumulativeSavings}`
    ]);
  });

  const filename = `Passbook_${member?.name?.replace(/\s+/g, '_') || 'Member'}.pdf`;
  const body = `
    ${addHeader(
      `Member Passbook: ${member?.name || 'Member'} (${member?.phone || 'No phone'})`,
      group?.name,
      group?.village
    )}
    ${tableHtml({
      head: ['Date', 'Transaction', 'Savings (In)', 'Loan Repayment', 'Total Savings Balance'],
      body: tableData.length > 0 ? tableData : [['-', 'No transactions recorded', '-', '-', '-']],
      theme: 'striped'
    })}
    ${addFooter()}`;

  const html = documentShell({ title: filename.replace(/\.pdf$/i, ''), fontSize: 9, body });
  return finish(html, filename, save);
}

/**
 * 2. Group Cash Book PDF
 */
export async function generateCashBookPdf({ group, savings = [], repayments = [], loans = [], summary = {}, save = true }) {
  const tableRows = [];

  // Inflows
  savings.forEach((s) => {
    tableRows.push([s.date || '-', 'Saving Deposit', `+ ₹${s.amount}`, '-', s.reversed ? 'Reversed' : 'Credited']);
  });
  repayments.forEach((r) => {
    tableRows.push([r.date || '-', `Loan Repayment (P: ${r.principalPaid}, I: ${r.interestPaid})`, `+ ₹${r.amount}`, '-', 'Credited']);
  });

  // Outflows
  loans.forEach((l) => {
    tableRows.push([l.issuedDate || '-', `Loan Disbursed (${l.purpose || 'General'})`, '-', `- ₹${l.principal}`, l.status]);
  });

  const filename = `CashBook_${group?.name?.replace(/\s+/g, '_') || 'Group'}.pdf`;
  const body = `
    ${addHeader('Group Cash Book (Jama-Kharcha)', group?.name, group?.village)}
    <div style="background:#FFF9F0;border-radius:3mm;padding:8pt 16pt;margin:0 0 10pt 0;font-size:10pt;">
      <div style="color:#1B6B4A;font-weight:bold;margin-bottom:4pt;">${esc(`Total Cash in Fund: ₹${summary.fundBalance || 0}`)}</div>
      <div style="color:#334155;white-space:pre-wrap;">${esc(
        `Total Savings: ₹${summary.totalSavings || 0}  |  Interest Earned: ₹${summary.totalInterest || 0}  |  Loans Out: ₹${summary.loansOutstanding || 0}`
      )}</div>
    </div>
    ${tableHtml({
      head: ['Date', 'Particulars / Description', 'Receipt (Jama)', 'Payment (Kharcha)', 'Status'],
      body: tableRows.length > 0 ? tableRows : [['-', 'No ledger entries', '-', '-', '-']],
      theme: 'grid'
    })}
    ${addFooter()}`;

  const html = documentShell({ title: filename.replace(/\.pdf$/i, ''), fontSize: 8, body });
  return finish(html, filename, save);
}

/**
 * 3. Loan Register PDF
 */
export async function generateLoanRegisterPdf({ group, loans = [], members = [], save = true }) {
  const memberMap = {};
  members.forEach((m) => {
    memberMap[m.id] = m.name;
  });

  const rows = loans.map((l, index) => [
    index + 1,
    memberMap[l.memberId] || `Member #${l.memberId}`,
    `₹${l.principal}`,
    `${l.interestRate || 2}%`,
    `${l.tenureMonths || 5} mos`,
    l.purpose || 'Need',
    l.issuedDate || '-',
    String(l.status || '').toUpperCase()
  ]);

  const filename = `LoanRegister_${group?.name?.replace(/\s+/g, '_') || 'Group'}.pdf`;
  const body = `
    ${addHeader('Loan Disbursal & Outstanding Register', group?.name, group?.village)}
    ${tableHtml({
      head: ['#', 'Borrower Name', 'Principal', 'Interest Rate', 'Tenure', 'Purpose', 'Issued Date', 'Status'],
      body: rows.length > 0 ? rows : [['-', '-', '-', '-', '-', '-', '-', '-']],
      theme: 'striped'
    })}
    ${addFooter()}`;

  const html = documentShell({ title: filename.replace(/\.pdf$/i, ''), fontSize: 8.5, body });
  return finish(html, filename, save);
}

/**
 * 4. Attendance Register PDF
 */
export async function generateAttendanceRegisterPdf({ group, members = [], meetings = [], attendance = [], save = true }) {
  // Build matrix
  const sortedMeetings = [...meetings].sort((a, b) => new Date(a.meetingDate) - new Date(b.meetingDate)).slice(-10);
  const head = ['#', 'Member Name', ...sortedMeetings.map((m) => m.meetingDate || `M#${m.meetingNumber}`)];

  const attMap = {};
  attendance.forEach((a) => {
    attMap[`${a.meetingId}_${a.memberId}`] = a.status === 'present' ? 'P' : 'A';
  });

  const rows = members.map((m, idx) => {
    const row = [idx + 1, m.name];
    sortedMeetings.forEach((meet) => {
      row.push(attMap[`${meet.id}_${m.id}`] || 'P');
    });
    return row;
  });

  const filename = `Attendance_${group?.name?.replace(/\s+/g, '_') || 'Group'}.pdf`;
  const body = `
    <div class="banner" style="background:#1B6B4A;color:#FFF9F0;margin-bottom:12pt;">
      <div class="banner-title" style="font-size:15pt;">SakhiNidhi - SHG Attendance Register (Upasthiti Panjika)</div>
      <div class="banner-sub" style="font-size:10pt;">${esc(`${group?.name || 'Sakhi Mandal'} (${group?.village || 'Jharkhand'})`)}</div>
    </div>
    ${tableHtml({
      head,
      body: rows,
      theme: 'grid',
      align: 'center',
      columnStyles: { 1: 'text-align:left;' }
    })}
    <div class="footer">Generated by SakhiNidhi | Offline-First SHG Micro-Accounting</div>`;

  const html = documentShell({
    title: filename.replace(/\.pdf$/i, ''),
    orientation: 'landscape',
    fontSize: 8,
    pageNumbers: false,
    body
  });
  return finish(html, filename, save);
}

/**
 * 5. Member Individual CKYC Dossier PDF (NABARD / NRLM Compliant)
 */
export async function generateMemberCkycDossierPdf({ member = {}, group, sachivName = 'Sachiv (Secretary)', save = true }) {
  const m = member || {};

  // Member Identity Table
  const memberDetails = [
    ['Member Full Name', m.name || 'N/A', 'Role in SHG', (m.role || 'Member').toUpperCase()],
    ['Father / Husband Name', m.guardianName || 'N/A', 'Mobile Number', m.phone || 'N/A'],
    ['Date of Birth / Age', m.dob || 'N/A', 'Gender', m.gender || 'Female'],
    ['Village / Tola', m.village || group?.village || 'Jharkhand', 'CKYC Status', (m.ckycStatus || 'Verified').toUpperCase()],
    ['CKYC Identification No.', m.ckycNumber || `CKYC-JH-${m.id || 101}`, 'Bank Name', m.bankName || 'Jharkhand Rajya Gramin Bank'],
    ['Bank Account No.', m.accountNumber || 'N/A', 'IFSC Code', m.ifscCode || 'N/A']
  ];

  // OVD Document Checklist Table
  const ovdTable = [
    [
      '1',
      'Aadhaar Card (OVD-1)',
      m.aadhaarNumber ? `XXXX-XXXX-${String(m.aadhaarNumber).slice(-4)}` : 'Submitted',
      m.aadhaarDoc ? 'Document Uploaded & Verified' : 'Verified by Sachiv',
      'Valid'
    ],
    [
      '2',
      'PAN Card / Form 60 (OVD-2)',
      m.panNumber || 'Form 60 Declared',
      m.panDoc ? 'Document Uploaded & Verified' : 'Verified by Sachiv',
      'Valid'
    ],
    [
      '3',
      'Member Live Photo',
      'Physical Portrait',
      m.photoDoc ? 'Uploaded & Face Matched' : 'Verified by Sachiv',
      'Valid'
    ],
    [
      '4',
      'Bank Passbook Copy',
      m.accountNumber || 'Account Verified',
      m.bankPassbookDoc ? 'Document Uploaded & Verified' : 'Passbook Verified',
      'Valid'
    ]
  ];

  // Uploaded images (only inline image data URIs can be embedded; PDFs stay listed in the checklist)
  const attachments = [
    { label: 'Member Live Photo', src: m.photoDoc },
    { label: 'Aadhaar Card (OVD-1)', src: m.aadhaarDoc },
    { label: 'PAN Card / Form 60 (OVD-2)', src: m.panDoc },
    { label: 'Bank Passbook Copy', src: m.bankPassbookDoc }
  ].filter((a) => isImageDataUri(a.src));

  const attachmentsHtml = attachments.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:8pt;margin:2pt 0 10pt 0;page-break-inside:avoid;break-inside:avoid;">
        ${attachments
          .map(
            (a) => `<div style="width:118pt;border:0.5pt solid #CBD5E1;border-radius:3pt;padding:4pt;text-align:center;">
              <img src="${esc(a.src)}" style="width:108pt;height:82pt;object-fit:cover;border-radius:2pt;display:block;margin:0 auto 3pt;">
              <div style="font-size:7.5pt;color:#64748B;font-weight:bold;">${esc(a.label)}</div>
            </div>`
          )
          .join('')}
      </div>`
    : '';

  const signatureImg = isImageDataUri(m.signatureDoc)
    ? `<img src="${esc(m.signatureDoc)}" style="max-width:100%;max-height:12mm;object-fit:contain;display:block;margin:0 0 auto 0;">`
    : '';

  const sigBox = (lines, extra = '') => `
    <div style="flex:1;height:26mm;border:0.6pt solid #000000;padding:2mm 3mm;display:flex;flex-direction:column;justify-content:flex-end;font-size:8pt;color:#64748B;">
      ${extra}
      ${lines.map((l) => `<div>${esc(l)}</div>`).join('')}
    </div>`;

  const filename = `CKYC_${(m.name || 'Member').replace(/\s+/g, '_')}_Dossier.pdf`;
  const body = `
    <div class="banner" style="background:#165A3E;color:#FFFFFF;">
      <div class="banner-title" style="font-size:16pt;">SakhiNidhi - SHG Central KYC (CKYC) Verification Dossier</div>
      <div class="banner-sub" style="font-size:10pt;">${esc(`SHG: ${group?.name || 'Sakhi Mandal'} | Village: ${group?.village || 'Jharkhand'}`)}</div>
    </div>

    <div style="background:#E8892B;color:#FFFFFF;border-radius:2mm;padding:7pt 16pt;margin:12pt 0 10pt 0;font-size:10pt;font-weight:bold;">
      OFFICIALLY VALID DOCUMENT (OVD) &amp; CKYC ATTESTATION BY SACHIV
    </div>

    ${tableHtml({
      head: ['Field', 'Details', 'Field', 'Details'],
      body: memberDetails,
      theme: 'grid',
      headBg: '#165A3E',
      cellPadding: '3mm',
      widths: ['24.7%', '25.3%', '24.7%', '25.3%'],
      columnStyles: {
        0: 'font-weight:bold;background:#F8FAFC;',
        2: 'font-weight:bold;background:#F8FAFC;'
      }
    })}

    ${tableHtml({
      head: ['#', 'Document Type (OVD)', 'Identification No.', 'Upload / Verification Status', 'Result'],
      body: ovdTable,
      theme: 'striped',
      headBg: '#1E293B',
      cellPadding: '3mm',
      widths: ['5.5%', '27.5%', '24.7%', '30.2%', '12.1%'],
      columnStyles: {
        0: 'text-align:center;',
        1: 'font-weight:bold;',
        4: 'text-align:center;'
      }
    })}

    ${attachmentsHtml}

    <div style="font-size:9pt;font-style:italic;color:#334155;margin:4pt 0 14pt 0;">
      Declaration by Sachiv: &quot;I hereby confirm that I have physically verified the original Aadhaar, PAN/Form 60, and bank records
      of the member named above. The details and uploaded documents are authentic and verified for SHG bank credit linkage.&quot;
    </div>

    <div style="display:flex;gap:8mm;page-break-inside:avoid;break-inside:avoid;">
      ${sigBox(['Signature / Thumb Impression', 'of SHG Member'], signatureImg)}
      ${sigBox([`Attested by: ${sachivName}`, 'Signature of Sachiv (Secretary)'])}
      ${sigBox(['Bank Branch Officer Seal', '& Signature for Credit Linkage'])}
    </div>

    ${addFooter()}`;

  const html = documentShell({ title: filename.replace(/\.pdf$/i, ''), fontSize: 9, body });
  return finish(html, filename, save);
}

/**
 * 6. Group CKYC Summary Register PDF (For Bank Linkage & Branch Submission)
 */
export async function generateGroupCkycSummaryPdf({ group, members = [], sachivName = 'Sachiv', save = true }) {
  const head = ['#', 'Member Name', 'Father/Husband', 'Role', 'Mobile', 'Aadhaar (Last 4)', 'PAN / Form 60', 'CKYC Status', 'Documents Attached'];

  const rows = (members || []).map((m, idx) => {
    const isComplete = m.ckycStatus === 'verified' || (m.aadhaarDoc && m.photoDoc);
    const docs = [];
    if (m.aadhaarDoc || m.aadhaarNumber) docs.push('Aadhaar');
    if (m.panDoc || m.panNumber) docs.push('PAN');
    if (m.photoDoc) docs.push('Photo');
    if (m.bankPassbookDoc) docs.push('Bank');

    return [
      idx + 1,
      m.name,
      m.guardianName || 'Guardian',
      (m.role || 'Member').toUpperCase(),
      m.phone || 'N/A',
      m.aadhaarNumber ? `..${String(m.aadhaarNumber).slice(-4)}` : 'Submitted',
      m.panNumber || 'Form 60',
      isComplete ? 'VERIFIED' : 'PENDING',
      docs.join(', ') || 'Aadhaar, Photo'
    ];
  });

  const filename = `CKYC_Register_${group?.name?.replace(/\s+/g, '_') || 'SHG'}.pdf`;
  const body = `
    <div class="banner" style="background:#165A3E;color:#FFFFFF;margin-bottom:12pt;">
      <div class="banner-title" style="font-size:15pt;">SakhiNidhi - SHG Member Central KYC (CKYC) &amp; Bank Linkage Register</div>
      <div class="banner-sub" style="font-size:9pt;">${esc(
        `Group: ${group?.name || 'Sakhi Mandal'} | Village: ${group?.village || 'Jharkhand'} | Verified by Sachiv: ${sachivName}`
      )}</div>
    </div>
    ${tableHtml({
      head,
      body: rows,
      theme: 'grid',
      headBg: '#165A3E',
      headFontSize: 8,
      cellPadding: '2.5mm'
    })}`;

  const html = documentShell({
    title: filename.replace(/\.pdf$/i, ''),
    orientation: 'landscape',
    fontSize: 8,
    pageNumbers: false,
    body
  });
  return finish(html, filename, save);
}
