import { useEffect, useState, type RefObject } from 'react';
import { call } from '../lib/api';
import type { MacPointer } from '../lib/macPointer';
import type { SessionStats, SessionStatsSample } from '../lib/sessionStats';

const SAMPLE_INTERVAL_MS = 1000;
const DELAY_INTERVAL_MS = 3000;

export interface SessionStatsPanelProps {
  statsRef: RefObject<SessionStats | null>;
  /** Empty unless the remote computer is a Mac. */
  pointerRef: RefObject<MacPointer | null>;
  host: string;
  port: number;
  fewerColours: boolean;
  /** Null when the full resolution was chosen. */
  resolutionReduced: boolean | null;
}

export function SessionStatsPanel({ statsRef, pointerRef, host, port, fewerColours, resolutionReduced }: SessionStatsPanelProps): React.JSX.Element {
  const [sample, setSample] = useState<SessionStatsSample | null>(null);
  const [encodings, setEncodings] = useState('');
  const [drawTime, setDrawTime] = useState('…');
  const [delay, setDelay] = useState<string>('…');

  useEffect(() => {
    // Discard what built up while the panel was closed.
    statsRef.current?.sample();
    const timer = window.setInterval(() => {
      const next = statsRef.current?.sample();
      if (!next) return;
      setSample(next);
      // Keep the last known values visible while the remote screen is still.
      if (next.drawMilliseconds !== null) setDrawTime(`${next.drawMilliseconds.toFixed(1)} ms each`);
      if (next.encodings.length > 0) setEncodings(next.encodings.join(', '));
    }, SAMPLE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [statsRef]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const measure = async (): Promise<void> => {
      try {
        const result = await call(window.nexaleap.testConnection({ host, port }));
        if (active) setDelay(result.reachable ? `${result.latencyMs} ms` : 'No answer');
      } catch {
        if (active) setDelay('Unavailable');
      }
      if (active) timer = window.setTimeout(() => void measure(), DELAY_INTERVAL_MS);
    };
    void measure();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [host, port]);

  return (
    <dl className="session-stats" aria-label="Connection stats">
      <dt>Network delay</dt>
      <dd>{delay}</dd>
      <dt>Screen updates</dt>
      <dd>{!sample ? '…' : sample.framesPerSecond === null ? 'Unavailable' : `${sample.framesPerSecond.toFixed(0)} per second`}</dd>
      <dt>App drawing time</dt>
      <dd>{drawTime}</dd>
      <dt>Data received</dt>
      <dd>{sample ? `${sample.megabitsPerSecond.toFixed(1)} Mbps` : '…'}</dd>
      <dt>Remote screen</dt>
      <dd>{sample?.width ? `${sample.width} × ${sample.height}` : '…'}</dd>
      {resolutionReduced === null ? null : (
        <>
          <dt>Lower resolution</dt>
          <dd>{resolutionReduced ? 'On' : 'Not accepted by the Mac'}</dd>
        </>
      )}
      <dt>Colours</dt>
      <dd>{fewerColours ? 'Fewer (faster)' : 'Full'}</dd>
      {pointerRef.current ? (
        <>
          <dt>Pointer shapes</dt>
          <dd>{pointerRef.current.summary}</dd>
        </>
      ) : null}
      <dt>Picture format</dt>
      <dd>{encodings || '…'}</dd>
    </dl>
  );
}