/** Formatting helpers shared by every screen. */

export const rs = (n: number | null | undefined) => (n == null ? '' : 'Rs ' + Math.round(n).toLocaleString('en-US'));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const toDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** "20 Dec" */
export const day = (iso: string) => {
  const d = toDate(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** "Sun 20 Dec" */
export const dayLong = (iso: string) => {
  const d = toDate(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** "20–23 Dec" or "30 Dec – 2 Jan" */
export const range = (a: string, b: string) => {
  const x = toDate(a), y = toDate(b);
  return x.getMonth() === y.getMonth() ? `${x.getDate()}–${y.getDate()} ${MONTHS[y.getMonth()]}` : `${day(a)} – ${day(b)}`;
};

export const monthYear = (iso: string) => {
  const d = toDate(iso);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const nightsBetween = (a: string, b: string) => Math.max(0, Math.round((+toDate(b) - +toDate(a)) / 86400000));

/** "2 min ago", "1 hr ago", "Yesterday", "3 Dec" */
export const ago = (iso: string) => {
  const ms = Date.now() - +new Date(iso);
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  if (hr < 48) return 'yesterday';
  return day(iso);
};

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export const guestsLine = (r: { adults: number; children: number; infants: number; family?: boolean }) => {
  const n = r.adults + r.children + r.infants;
  return r.family ? `family of ${n}` : plural(n, 'guest');
};

export const initials = (name: string | null | undefined) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || 'SH';

export const kindLabel: Record<string, string> = {
  guest_house: 'Guest house',
  hotel: 'Hotel',
  cottage: 'Cottage',
  apartment: 'Apartment',
};

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** Pakistani mobile numbers: 3XX XXXXXXX → +923XXXXXXXXX */
export const normalisePhone = (raw: string) => {
  const digits = raw.replace(/\D/g, '').replace(/^0/, '').replace(/^92/, '');
  return { digits, valid: /^3\d{9}$/.test(digits), e164: '+92' + digits };
};
