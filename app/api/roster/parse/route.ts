import { NextResponse } from 'next/server';
import { parseRoster } from '@/lib/roster';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ rows: [], errors: ['No file was uploaded.'] }, { status: 400 });
  if (file.size > 5_000_000) return NextResponse.json({ rows: [], errors: ['The file is larger than 5 MB.'] }, { status: 400 });
  const out = await parseRoster(await file.arrayBuffer());
  return NextResponse.json({ ...out, fileName: file.name });
}
