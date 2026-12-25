/**
 * PPDB multi-unit read-only endpoint for Yayasan Al-Amin Al-Ma'arif.
 * Deploy as Web App: Execute as Me; access Anyone.
 * Set Script Property PPDB_READ_TOKEN to a long random secret.
 * The Supabase Edge Function must send the same token as ?token=...
 * Never expose this endpoint URL/token in the frontend.
 */
const SHEETS = {
  ra: "1cxPzgHkilyqC8dVtz9bSMF2yvQAqe7DTrjk0TuA1728",
  tpq: "1rX5IL7MficZxVEp7vPA5QAbXq24-R_LjaCZARkI5s3c",
  mdt: "1BrGTOUoZ5IlxIPyPvs1ueOM-gt8SZRHGijpgO9lql5M",
  pesantren: "1-pwaZoeXSj43A6no5QfqTeNtklUyaWnJERE3m8IgkUg",
  mts: "1zaHl-q6VKC23eYxKnNQtcF6kS0yCjVGVORIXlLoFvEM",
  ma: "1kTHrX_paJkTxy3re94qLInSAN8O32bpAQ3jeLmlqhOI",
  // KB spreadsheet ID is intentionally blank until the correct link is supplied.
  kb: ""
};

const MAX_ROWS_PER_UNIT = 5000;
const SAFE_HEADER = /^(timestamp|waktu.*(daftar|kirim)|tanggal.*(daftar|pendaftaran)|nama.*(calon|siswa|anak|peserta)|nama lengkap|nama siswa|status.*(daftar|ppdb|seleksi)|status|unit|pilihan.*(unit|lembaga)|program.*(pilihan|daftar)|kelas.*(pilihan|tujuan))$/i;
const SECRET = PropertiesService.getScriptProperties().getProperty("PPDB_READ_TOKEN");

function doGet(e) {
  try {
    if (!SECRET || !e || !e.parameter || e.parameter.token !== SECRET) {
      return json({ ok: false, error: "Unauthorized" });
    }
    const action = String(e.parameter.action || "recap").toLowerCase();
    const unit = String(e.parameter.unit || "all").toLowerCase();
    const search = String(e.parameter.search || "").trim().toLowerCase();
    if (!["recap", "list", "search"].includes(action)) return json({ ok: false, error: "Invalid action" });
    if (action === "search" && !search) return json({ ok: false, error: "Search term required" });

    const units = unit === "all" ? Object.keys(SHEETS) : [unit];
    const results = [];
    for (const key of units) {
      if (!Object.prototype.hasOwnProperty.call(SHEETS, key)) continue;
      if (!SHEETS[key]) {
        results.push({ unit: key, configured: false, count: null, applicants: [] });
        continue;
      }
      const rows = readRows_(SHEETS[key]);
      const safeRows = rows.map(row => safeApplicant_(row)).filter(row => Object.keys(row).length);
      const matches = action === "search"
        ? safeRows.filter(row => Object.values(row).some(v => String(v).toLowerCase().includes(search)))
        : safeRows;
      results.push({
        unit: key,
        configured: true,
        count: safeRows.length,
        matched: action === "search" ? matches.length : undefined,
        applicants: action === "recap" ? [] : matches.slice(0, 100)
      });
    }
    return json({ ok: true, readOnly: true, action, generatedAt: new Date().toISOString(), results });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err).slice(0, 300) });
  }
}

function readRows_(spreadsheetId) {
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const sheet = ss.getSheets()[0];
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getRange(1, 1, Math.min(sheet.getLastRow(), MAX_ROWS_PER_UNIT + 1), sheet.getLastColumn()).getDisplayValues();
  const headers = values.shift().map(h => String(h || "").trim());
  return values.filter(row => row.some(v => String(v || "").trim())).map(row => {
    const out = {};
    headers.forEach((header, i) => { if (header) out[header] = row[i] || ""; });
    return out;
  });
}

function safeApplicant_(row) {
  const safe = {};
  Object.keys(row).forEach(header => {
    const normalized = header.trim().replace(/\s+/g, " ");
    // Explicitly exclude sensitive fields even if their names accidentally match a broad pattern.
    if (/nik|nkk|whatsapp|wa\b|no\.?\s*(hp|telepon|telp)|nomor.*(hp|telepon)|alamat|tempat.*lahir|tanggal.*lahir|password|pin|email|rekening/i.test(normalized)) return;
    if (SAFE_HEADER.test(normalized)) safe[normalized] = String(row[header]).slice(0, 160);
  });
  return safe;
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
