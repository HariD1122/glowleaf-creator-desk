export const inr = (v: number | null | undefined) =>
  v == null ? '–' : '₹' + Math.round(v).toLocaleString('en-IN');

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Subject format agreed with the manager: [INV-001] Glowleaf: Name – scope */
export function subjectFor(inviteCode: string, name: string, deliverables: string) {
  const scope = deliverables.length > 48 ? deliverables.slice(0, 45).trim() + '…' : deliverables;
  return `[${inviteCode}] Glowleaf: ${name} – ${scope}`;
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export function minutesSince(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 0;
  return (now - new Date(iso).getTime()) / 60000;
}

export function timeIST(iso: string | Date) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}
