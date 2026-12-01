const API = 'https://generativelanguage.googleapis.com/v1beta';

/** Preferred model: GEMINI_MODEL if set, otherwise the default below. */
const PREFERRED = () => process.env.GEMINI_MODEL || 'gemini-2.5-flash';

let resolved: { model: string; at: number } | null = null;

/** Google retires models over time. If the configured one is gone, pick the newest "flash" model that can generate content. */
async function discoverModel(key: string, avoid: string): Promise<string | null> {
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) return null;
  const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const names = (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash$/.test(n) && n !== avoid);
  // Highest version first, e.g. gemini-3.8-flash before gemini-2.5-flash
  names.sort((a, b) => parseFloat(b.split('-')[1]) - parseFloat(a.split('-')[1]));
  return names[0] ?? null;
}

const isGone = (status: number, msg: string) => status === 404 || /no longer available|not found|is not supported|deprecated/i.test(msg);

async function call<T>(model: string, key: string, system: string, user: string, schema: Record<string, unknown>, temperature: number, think = false) {
  const gen: Record<string, unknown> = { temperature, responseMimeType: 'application/json', responseSchema: schema };
  // These are short structured tasks: skip long "thinking" so each call takes seconds, not tens of seconds.
  if (!think) gen.thinkingConfig = { thinkingBudget: 0 };
  const r = await fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: gen
    })
  });
  const j = await r.json();
  // A model that does not accept the thinking setting: retry once without it.
  if (!r.ok && !think && /thinking/i.test(String(j.error?.message || ''))) return call<T>(model, key, system, user, schema, temperature, true);
  if (!r.ok) return { ok: false as const, status: r.status, message: String(j.error?.message || r.status) };
  const text = j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  return { ok: true as const, value: JSON.parse(text) as T };
}

/** Calls Gemini and returns parsed JSON that matches the given schema. Falls back to a current model if the configured one is retired. */
export async function geminiJSON<T>(system: string, user: string, schema: Record<string, unknown>, temperature = 0.2): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set.');
  const preferred = PREFERRED();
  const model = resolved && resolved.at > Date.now() - 6 * 3600_000 ? resolved.model : preferred;
  let out = await call<T>(model, key, system, user, schema, temperature);
  if (out.ok) return out.value;
  if (isGone(out.status, out.message)) {
    const alt = await discoverModel(key, model);
    if (alt) {
      out = await call<T>(alt, key, system, user, schema, temperature);
      if (out.ok) { resolved = { model: alt, at: Date.now() }; return out.value; }
    }
  }
  throw new Error(`Gemini error: ${out.message}`);
}
