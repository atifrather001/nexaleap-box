import type { ComputerProfile } from './types';

/** RDP files are plain-text and must not contain control characters or line breaks. */
function cleanRdpValue(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function rdpAddress(host: string, port: number): string {
  const neatHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  const formattedHost = neatHost.includes(':') ? `[${neatHost}]` : neatHost;
  return `${formattedHost}:${port}`;
}

/**
 * Build a Microsoft Remote Desktop connection file. NexaLeap Box intentionally
 * delegates RDP to the signed Windows Remote Desktop client, so no password is
 * written into this file.
 */
export function buildRdpFileContent(profile: ComputerProfile): string {
  const vncIsPrimary = profile.protocol === 'vnc';
  if (vncIsPrimary) {
    throw new Error('RDP files can only be generated for RDP profiles.');
  }

  const lines: Array<[string, string | number]> = [
    ['full address', `s:${rdpAddress(profile.host, profile.port)}`],
    ['prompt for credentials', 'i:1'],
    ['promptcredentialonce', 'i:1'],
    ['authentication level', 'i:2'],
    ['enablecredsspsupport', 'i:1'],
    ['negotiate security layer', 'i:1'],
    ['screen mode id', `i:${profile.rdp.fullScreen ? 2 : 1}`],
    ['use multimon', `i:${profile.rdp.allMonitors ? 1 : 0}`],
    ['audiomode', `i:${profile.rdp.audio ? 0 : 2}`],
    ['redirectclipboard', `i:${profile.rdp.clipboard ? 1 : 0}`],
    ['redirectprinters', 'i:0'],
    ['redirectcomports', 'i:0'],
    ['redirectsmartcards', 'i:0'],
    ['autoreconnection enabled', 'i:1'],
    ['bandwidthautodetect', 'i:1'],
    ['networkautodetect', 'i:1'],
    ['compression', 'i:1'],
    ['keyboardhook', 'i:2'],
    ['displayconnectionbar', 'i:1'],
    ['allow font smoothing', 'i:1'],
    ['allow desktop composition', 'i:1']
  ];

  if (profile.username) lines.push(['username', `s:${cleanRdpValue(profile.username)}`]);
  if (profile.domain) lines.push(['domain', `s:${cleanRdpValue(profile.domain)}`]);

  return lines.map(([key, value]) => `${key}:${value}`).join('\r\n') + '\r\n';
}
