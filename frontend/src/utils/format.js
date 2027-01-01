export function formatJakartaDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d) + ' WIB'
  );
}

export function formatInterval(minutes) {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m} menit`;
  if (m % 60 === 0) return `${m / 60} jam`;
  return `${(m / 60).toFixed(1)} jam`;
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '-';
  return `${new Intl.NumberFormat('id-ID').format(ms)} ms`;
}

export function formatNumber(n) {
  return new Intl.NumberFormat('id-ID').format(Number(n) || 0);
}
