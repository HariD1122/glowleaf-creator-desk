import ExcelJS from 'exceljs';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const d = db();
  const { data: camp } = await d.from('campaigns').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Results');
  ws.columns = [
    { header: 'Invite', key: 'invite', width: 12 }, { header: 'Creator', key: 'name', width: 22 }, { header: 'Email', key: 'email', width: 30 },
    { header: 'Standard fee', key: 'std', width: 14 }, { header: 'Max fee', key: 'max', width: 12 }, { header: 'Agreed fee', key: 'fee', width: 12 },
    { header: 'Terms asked', key: 'terms', width: 24 }, { header: 'Status', key: 'status', width: 14 }, { header: 'Note', key: 'note', width: 60 }
  ];
  ws.getRow(1).font = { bold: true };
  if (camp) {
    const [{ data: invs }, { data: cs }] = await Promise.all([
      d.from('invitations').select('*').eq('campaign_id', camp.id).order('invite_code'),
      d.from('creators').select('*').eq('campaign_id', camp.id)
    ]);
    const cm = new Map((cs || []).map((c) => [c.creator_id, c]));
    for (const i of invs || []) {
      const c = cm.get(i.creator_id);
      ws.addRow({ invite: i.invite_code, name: c?.name, email: c?.email, std: c?.standard_fee, max: c?.max_fee, fee: i.final_fee ?? '', terms: i.terms_asked || '', status: i.final_status || 'IN_PROGRESS', note: i.note || i.ai_summary || '' });
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="Glowleaf_Results.xlsx"' } });
}
