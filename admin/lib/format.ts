import type { PlaceKind, Role } from './api/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Dates like "2026-12-20" are calendar days: read them without a time-zone shift. */
function toDate(iso: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00') : new Date(iso);
}

export const rs = (n: number) => 'Rs ' + Math.round(n).toLocaleString('en-US');
export const day = (iso: string) => { const d = toDate(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const longToday = () => { const d = new Date(); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`; };
export const time = (iso: string) => { const d = toDate(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function range(a: string, b: string) {
  const x = toDate(a); const y = toDate(b);
  return x.getMonth() === y.getMonth() ? `${x.getDate()}–${y.getDate()} ${MONTHS[y.getMonth()]}` : `${day(a)} – ${day(b)}`;
}

export function ago(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - toDate(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return day(iso);
}

/** Audit-log style: "10:42" today, "Yesterday 18:20", else "4 Dec". */
export function when(iso: string) {
  const d = toDate(iso); const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay) return time(iso);
  if (d.toDateString() === y.toDateString()) return `Yesterday ${time(iso)}`;
  return day(iso);
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const duration = (s: number) => `0:${String(Math.round(s)).padStart(2, '0')}`;
export const initials = (name: string | null | undefined) =>
  (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '–';
export const phone = (e164: string | null | undefined) => (e164 ? e164.replace(/^\+92(\d{3})(\d{3})(\d{4})$/, '+92 $1 $2 $3') : '');
export const pct = (x: number) => `${Math.round(x * 100)}%`;

export const kindLabel: Record<PlaceKind, string> = {
  guest_house: 'Guest house', hotel: 'Hotel', holiday_home: 'Cottage / holiday home', apartment: 'Apartment',
  villa: 'Villa', resort: 'Resort', hostel: 'Hostel', other: 'Other',
};

/** Amounts as stored by the API; only formatted here, never calculated. */
export const money = (n: number, currency = 'PKR') => (currency === 'PKR' ? rs(n) : `${currency} ${Math.round(n).toLocaleString('en-US')}`);
export const bytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
export const roleLabel: Record<Role, string> = { traveller: 'Traveller', host: 'Host', admin: 'Admin' };
