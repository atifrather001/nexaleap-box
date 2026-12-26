import { Laptop, Monitor, Terminal } from 'lucide-react';
import type { OsKind } from '@shared/types';

export function OsIcon({ os, size = 18 }: { os: OsKind; size?: number }): React.JSX.Element {
  if (os === 'macos') return <Laptop size={size} aria-hidden="true" />;
  if (os === 'windows') return <Monitor size={size} aria-hidden="true" />;
  return <Terminal size={size} aria-hidden="true" />;
}
