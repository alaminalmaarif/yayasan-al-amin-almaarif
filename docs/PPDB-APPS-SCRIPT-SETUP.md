# PPDB read-only multi-sheet via Google Apps Script

## Scope
- Reads the first tab of configured Google Sheets for RA, TPQ, MDT, Pesantren, MTs, and MA.
- KB is included as a placeholder and needs its spreadsheet ID added after the correct link is supplied.
- Supports recap, list, and name/status search. Output is deliberately limited to safe applicant fields.
- No writes, deletes, sheet edits, or form submissions are implemented.
- This is a prepared integration only; it is not live until the owner deploys the Apps Script Web App and configures the Supabase Edge Function secret.

## Install Apps Script
1. Open https://script.google.com/ while signed into the Google account that has access to all the PPDB response spreadsheets.
2. Create a new standalone project named `PPDB Read-only Al-Amin`.
3. Replace the starter code with `apps-script/ppdb-readonly.gs`.
4. In **Project Settings → Script Properties**, add `PPDB_READ_TOKEN` with a long, unique random secret (at least 32 characters). Do not send it in chat or commit it to GitHub.
5. Save. Run a function once only if needed to trigger Google authorization; approve access to the listed spreadsheets.
6. Click **Deploy → New deployment → Web app**. Set **Execute as: Me**. Set **Who has access: Anyone** (the endpoint is protected by the secret token; this is required for server-to-server Edge Function calls). Deploy and copy the Web App URL.
7. Keep the URL and token private. Do not put either in frontend JavaScript or a public repo.

## Supabase setup (next integration step)
- Add Edge Function secrets `PPDB_GAS_URL` (the deployed Web App URL) and `PPDB_GAS_TOKEN` (same token as Script Property).
- Add a server-side read tool in `ra-ai-agent` that calls this endpoint and exposes only unit, count, applicant safe fields, and search matches to the model.
- Require the existing authenticated admin flow; never call Apps Script directly from the browser.
- Verify allowed unit keys: `ra,tpq,mdt,pesantren,mts,ma,kb`; allowed actions: `recap,list,search`.
- Before production use, test unauthorized token rejection, empty sheets, all-unit recap, per-unit search, and configured/unconfigured KB.
- Do not log request URL or token. Do not send NIK, NKK, phone/WhatsApp, address, birth data, email, PIN, or credentials to the AI provider.

## Test URL (after deployment)
Append query parameters to the Web App URL privately:
`?token=YOUR_SECRET&action=recap&unit=all`
or
`?token=YOUR_SECRET&action=search&unit=ra&search=Ahmad`

The endpoint is read-only and returns safe, selected columns only.
