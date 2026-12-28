import { describe, expect, it } from 'vitest';
import { buildProfileRecord, normalizeProfileInput, normalizeStoredProfile, profileLocation, sortProfiles, validateProfileDraft } from '@shared/profiles';
import { FIXED_NOW, makeProfile } from './helpers';

describe('profile input validation', () => {
  it('normalizes whitespace, IPv6 brackets and option defaults', () => {
    const result = normalizeProfileInput({
      name: '  Studio Mac  ',
      os: 'macos',
      protocol: 'vnc',
      host: '  [fe80::1]  ',
      port: '5900',
      username: ' studio ',
      vnc: { quality: 'fast', shared: false },
      rdp: {}
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input).toMatchObject({
      name: 'Studio Mac',
      host: 'fe80::1',
      port: 5900,
      username: 'studio',
      vnc: { quality: 'fast', shared: false, viewOnly: false },
      rdp: { fullScreen: false, allMonitors: false, clipboard: true, audio: true }
    });
  });

  it('keeps a known resolution and treats older or unknown ones as full', () => {
    const resolution = (vnc: object): unknown => {
      const result = normalizeProfileInput({ name: 'Mac', os: 'macos', protocol: 'vnc', host: 'mac.local', port: 5900, vnc });
      return result.ok ? result.input.vnc.resolution : null;
    };
    expect(resolution({ resolution: 'medium' })).toBe('medium');
    expect(resolution({ quality: 'fast' })).toBe('full');
    expect(resolution({ resolution: 'tiny' })).toBe('full');
  });

  it('rejects missing names, embedded ports, schemes and invalid ports', () => {
    const missingName = normalizeProfileInput({ name: ' ', host: 'mac-mini.local', port: 5900 });
    expect(missingName.ok).toBe(false);
    expect(missingName.errors.join(' ')).toMatch(/name/i);

    const embeddedPort = normalizeProfileInput({ name: 'Mac', host: 'mac-mini.local:5900', port: 5900 });
    expect(embeddedPort.ok).toBe(false);
    expect(embeddedPort.errors.join(' ')).toMatch(/host and port separately/i);

    const scheme = normalizeProfileInput({ name: 'Mac', host: 'vnc://mac-mini.local', port: 5900 });
    expect(scheme.ok).toBe(false);

    const badPort = normalizeProfileInput({ name: 'Mac', host: 'mac-mini.local', port: 70000 });
    expect(badPort.ok).toBe(false);

    const fractional = normalizeProfileInput({ name: 'Mac', host: 'mac-mini.local', port: 5900.5 });
    expect(fractional.ok).toBe(false);
  });

  it('keeps passwords out of persisted records', () => {
    const built = buildProfileRecord(
      {
        name: 'Studio Mac mini',
        os: 'macos',
        protocol: 'vnc',
        host: 'mac-mini.local',
        port: 5900,
        username: 'studio',
        domain: '',
        notes: 'Desk by the window',
        vnc: { quality: 'balanced', shared: true, viewOnly: false },
        rdp: { fullScreen: false, allMonitors: false, clipboard: true, audio: true },
        password: 'super-secret-value'
      },
      { id: 'new-id', existing: makeProfile(), now: '2026-05-06T07:08:09.000Z' }
    );

    expect(built.password).toBe('super-secret-value');
    expect(JSON.stringify(built.profile)).not.toContain('super-secret-value');
    expect(built.profile.id).toBe('profile-1');
    expect(built.profile.createdAt).toBe(FIXED_NOW);
    expect(built.profile.updatedAt).toBe('2026-05-06T07:08:09.000Z');
    expect(built.profile.vnc.quality).toBe('balanced');
  });

  it('returns validation errors for the form and accepts valid drafts', () => {
    const errors = validateProfileDraft({
      name: '',
      os: 'macos',
      protocol: 'vnc',
      host: '',
      port: 0,
      username: '',
      domain: '',
      notes: '',
      vnc: { quality: 'auto', resolution: 'full', shared: true, viewOnly: false },
      rdp: { fullScreen: false, allMonitors: false, clipboard: true, audio: true }
    });
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });

  it('accepts RDP profiles and maps the default port', () => {
    const result = normalizeProfileInput({ name: 'Office PC', os: 'windows', protocol: 'rdp', host: 'pc.example.test', port: 3389 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.protocol).toBe('rdp');
    expect(profileLocation({ ...result.input, port: 3389 })).toBe('pc.example.test');
    expect(profileLocation({ ...result.input, port: 3390 })).toBe('pc.example.test:3390');
  });
});

describe('stored profiles', () => {
  it('rejects records without a usable id and normalizes optional timestamps', () => {
    expect(normalizeStoredProfile({ name: 'No id', host: 'mac-mini.local', port: 5900 })).toBeNull();
    const normalized = normalizeStoredProfile({
      ...makeProfile(),
      lastConnectedAt: 'not-a-date',
      createdAt: 'also-bad'
    });
    expect(normalized?.lastConnectedAt).toBeNull();
    expect(Number.isFinite(Date.parse(normalized!.createdAt))).toBe(true);
  });

  it('sorts most recently used profiles first and falls back to updatedAt', () => {
    const recent = makeProfile({ id: 'recent', name: 'Recent', lastConnectedAt: '2026-06-01T00:00:00.000Z' });
    const older = makeProfile({ id: 'older', name: 'Older', lastConnectedAt: null, updatedAt: '2026-01-01T00:00:00.000Z' });
    const middle = makeProfile({ id: 'middle', name: 'Middle', lastConnectedAt: '2026-03-01T00:00:00.000Z' });
    expect(sortProfiles([older, middle, recent]).map((entry) => entry.id)).toEqual(['recent', 'middle', 'older']);
  });
});
