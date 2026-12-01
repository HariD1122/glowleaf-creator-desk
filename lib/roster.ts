import ExcelJS from 'exceljs';
import { isEmail } from './format';
import type { RosterRow } from './types';

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('text' in v && v.text) return String(v.text);
    if ('result' in v && v.result != null) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('hyperlink' in v) return String((v as { hyperlink: string }).hyperlink).replace(/^mailto:/, '');
  }
  return String(v).trim();
}

function sheetRows(ws: ExcelJS.Worksheet): Record<string, string>[] {
  const head: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => (head[i] = norm(cellText(c.value))));
  const out: Record<string, string>[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const rec: Record<string, string> = {};
    let any = false;
    head.forEach((h, i) => { if (!h) return; const t = cellText(row.getCell(i).value); rec[h] = t; if (t) any = true; });
    if (any) out.push(rec);
  });
  return out;
}

const pick = (r: Record<string, string>, ...keys: string[]) => { for (const k of keys) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
const money = (s: string) => { const n = Number(String(s).replace(/[₹,\s]/g, '')); return isFinite(n) ? Math.round(n) : NaN; };

export async function parseRoster(buf: ArrayBuffer): Promise<{ rows: RosterRow[]; errors: string[] }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch { return { rows: [], errors: ['The file could not be read. Please upload the Glowleaf .xlsx template.'] }; }
  const find = (name: string) => wb.worksheets.find((w) => norm(w.name) === name);
  const cs = find('creators'), is = find('invitations');
  const errors: string[] = [];
  if (!cs) errors.push('The "Creators" sheet is missing.');
  if (!is) errors.push('The "Invitations" sheet is missing.');
  if (errors.length) return { rows: [], errors };

  const creators = new Map<string, Record<string, string>>();
  const dupIds: string[] = [];
  for (const r of sheetRows(cs!)) {
    const id = pick(r, 'creator_id', 'id');
    if (id && creators.has(id) && !dupIds.includes(id)) dupIds.push(id);
    creators.set(id, r);
  }
  const rows: RosterRow[] = sheetRows(is!).map((r) => {
    const cid = pick(r, 'creator_id', 'creator');
    const c = creators.get(cid) || {};
    return {
      invite_code: pick(r, 'invite_id', 'invitation_id', 'invite'),
      creator_id: cid,
      name: pick(c, 'name', 'creator_name'),
      email: pick(c, 'email', 'creator_email'),
      niche: pick(c, 'niche'),
      standard_fee: money(pick(c, 'standard_fee', 'fee')),
      max_fee: money(pick(c, 'max_fee', 'maximum_fee')),
      campaign_title: pick(r, 'campaign', 'campaign_name'),
      deliverables: pick(r, 'deliverables', 'deliverable'),
      post_deadline: pick(r, 'post_deadline', 'posting_deadline', 'deadline'),
      manager_email: pick(r, 'manager_email', 'brand_manager_email'),
      _known: creators.has(cid)
    } as RosterRow & { _known: boolean };
  });
  const dupErrors = dupIds.map((id) => `Creator ID ${id} appears more than once on the Creators sheet. Each creator ID must be unique.`);
  return { rows: rows.map(({ _known, ...r }: RosterRow & { _known?: boolean }) => r), errors: [...dupErrors, ...validateRows(rows as (RosterRow & { _known?: boolean })[])] };
}

/** Roster checks V1–V10 (sheet checks happen in parseRoster). */
export function validateRows(rows: (RosterRow & { _known?: boolean })[]): string[] {
  const errs: string[] = [];
  if (!rows.length) errs.push('The Invitations sheet has no invitations.');
  const seen = new Set<string>();
  const emailOwner = new Map<string, string>();
  rows.forEach((r, i) => {
    const tag = r.invite_code || `row ${i + 2}`;
    if (!r.invite_code) errs.push(`Invitations row ${i + 2} has no invite ID.`);
    else if (seen.has(r.invite_code)) errs.push(`${tag}: invite ID is used twice.`);
    seen.add(r.invite_code);
    if (!r.creator_id) errs.push(`${tag}: no creator ID.`);
    else if (r._known === false) errs.push(`${tag}: creator ${r.creator_id} is not on the Creators sheet.`);
    else {
      if (!r.name) errs.push(`${tag}: creator ${r.creator_id} has no name.`);
      if (!r.email) errs.push(`${tag}: creator ${r.creator_id} has no email. Add it in the Creators sheet.`);
      else if (!isEmail(r.email)) errs.push(`${tag}: creator email "${r.email}" does not look valid.`);
      if (!(r.standard_fee > 0)) errs.push(`${tag}: standard fee is missing or not a number.`);
      if (!(r.max_fee > 0)) errs.push(`${tag}: max fee is missing or not a number.`);
      if (r.standard_fee > 0 && r.max_fee > 0 && r.max_fee < r.standard_fee) errs.push(`${tag}: max fee ₹${r.max_fee.toLocaleString('en-IN')} is lower than the standard fee ₹${r.standard_fee.toLocaleString('en-IN')}.`);
    }
    const em = (r.email || '').trim().toLowerCase();
    if (em && isEmail(em)) {
      const owner = emailOwner.get(em);
      if (owner && owner !== r.creator_id) errs.push(`${tag}: ${r.email} is already used by creator ${owner}. One address would get two invitations.`);
      emailOwner.set(em, r.creator_id);
    }
    if (!r.manager_email) errs.push(`${tag}: no manager email.`);
    else if (!isEmail(r.manager_email)) errs.push(`${tag}: manager email "${r.manager_email}" does not look valid.`);
    if (!r.campaign_title) errs.push(`${tag}: no campaign name.`);
    if (!r.deliverables) errs.push(`${tag}: no deliverables.`);
    if (!r.post_deadline) errs.push(`${tag}: no posting deadline.`);
  });
  return errs;
}
