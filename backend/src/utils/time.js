export const PRESET_INTERVALS_MINUTES = [5, 10, 15, 30, 60, 180, 360, 720, 1440];

export function computeNextRunAt(intervalMinutes = 360, fromDate = new Date()) {
  const safeMinutes = Math.min(10080, Math.max(5, Number(intervalMinutes) || 360));
  return new Date(fromDate.getTime() + safeMinutes * 60_000).toISOString();
}

export function startOfJakartaDayIso(reference = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(reference);

  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return new Date(`${y}-${m}-${d}T00:00:00+07:00`).toISOString();
}

export function formatJakartaDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function extractProjectRef(projectUrl = '') {
  try {
    const parsed = new URL(projectUrl);
    const host = parsed.hostname;
    if (host.endsWith('.supabase.co')) {
      return host.split('.')[0];
    }
    return '';
  } catch {
    return '';
  }
}
