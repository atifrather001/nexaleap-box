import net from 'node:net';
import type { ConnectionTestResult } from '@shared/types';
import { AppError } from './errors';

function friendlyNetworkError(error: NodeJS.ErrnoException): string {
  switch (error.code) {
    case 'ECONNREFUSED':
      return 'Connection refused. Is Screen Sharing or Remote Desktop enabled on that computer?';
    case 'ENOTFOUND':
      return 'That hostname could not be found. Check the spelling or use the IP address.';
    case 'ETIMEDOUT':
      return 'The connection timed out. Check the address, firewall and network.';
    case 'ENETUNREACH':
      return 'That network is unreachable from this computer.';
    case 'EHOSTUNREACH':
      return 'That host is unreachable from this computer.';
    case 'ECONNRESET':
      return 'The connection was reset by the remote computer.';
    default:
      return error.message || 'Could not reach that computer.';
  }
}

export function testTcpConnection(hostInput: string, portInput: number, timeoutMs = 6000): Promise<ConnectionTestResult> {
  const host = typeof hostInput === 'string' ? hostInput.trim() : '';
  const port = Number(portInput);
  if (!host || host.length > 253) throw new AppError('INVALID_INPUT', 'Enter a valid hostname or IP address.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError('INVALID_INPUT', 'Enter a valid port between 1 and 65535.');
  }

  return new Promise((resolve) => {
    const started = Date.now();
    let settled = false;
    const socket = net.createConnection({ host, port });

    const finish = (result: ConnectionTestResult): void => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      finish({ reachable: true, latencyMs: Date.now() - started, message: 'Reachable — the port accepted a connection.' });
    });
    socket.once('timeout', () => {
      finish({
        reachable: false,
        latencyMs: Date.now() - started,
        message: `No response within ${Math.round(timeoutMs / 1000)} seconds. Check the address and firewall.`
      });
    });
    socket.once('error', (error: NodeJS.ErrnoException) => {
      finish({ reachable: false, latencyMs: Date.now() - started, message: friendlyNetworkError(error) });
    });
  });
}
