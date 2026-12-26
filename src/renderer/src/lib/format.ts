import type { ComputerProfile } from '@shared/types';
import { profileLocation } from '@shared/profiles';

export function timeAgo(value: string | null | undefined, now = Date.now()): string {
  if (!value) return 'Never connected';
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp)) return 'Never connected';
  const diff = now - stamp;
  const future = diff < 0;
  const seconds = Math.round(Math.abs(diff) / 1000);
  if (seconds < 45) return future ? 'in a moment' : 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return future ? `in ${minutes} min` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return future ? `in ${hours} hr` : `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return future ? `in ${days} days` : `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDateTime(value);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
}

export function initials(name: string, email = ''): string {
  const source = name.trim() || email.trim();
  if (!source) return 'N';
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  if (words.length === 0) return 'N';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function shortAddress(profile: Pick<ComputerProfile, 'host' | 'port' | 'protocol'>): string {
  return profileLocation(profile);
}

export function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
