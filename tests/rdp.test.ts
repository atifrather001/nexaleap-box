import { describe, expect, it } from 'vitest';
import { buildRdpFileContent, rdpAddress } from '@shared/rdp';
import { makeProfile } from './helpers';

describe('RDP connection files', () => {
  const rdpProfile = makeProfile({
    id: 'pc-1',
    name: 'Office PC',
    os: 'windows',
    protocol: 'rdp',
    host: 'pc.example.test',
    port: 3389,
    username: 'AYESHA',
    domain: 'WORKGROUP',
    rdp: { fullScreen: true, allMonitors: false, clipboard: true, audio: false }
  });

  it('builds an embedded-free Windows Remote Desktop file with the expected options', () => {
    const content = buildRdpFileContent(rdpProfile);
    expect(content).toContain('full address:s:pc.example.test:3389\r\n');
    expect(content).toContain('username:s:AYESHA\r\n');
    expect(content).toContain('domain:s:WORKGROUP\r\n');
    expect(content).toContain('screen mode id:i:2\r\n');
    expect(content).toContain('use multimon:i:0\r\n');
    expect(content).toContain('audiomode:i:2\r\n');
    expect(content).toContain('redirectclipboard:i:1\r\n');
    expect(content).toContain('prompt for credentials:i:1\r\n');
    expect(content).not.toContain('password');
  });

  it('formats IPv6 addresses and preserves custom ports', () => {
    expect(rdpAddress('2001:db8::10', 3389)).toBe('[2001:db8::10]:3389');
    expect(rdpAddress('[2001:db8::10]', 3390)).toBe('[2001:db8::10]:3390');
    expect(rdpAddress('pc.example.test', 3389)).toBe('pc.example.test:3389');
  });

  it('does not allow a VNC profile to be launched through the RDP builder', () => {
    expect(() => buildRdpFileContent(makeProfile())).toThrow(/RDP profiles/);
  });
});
