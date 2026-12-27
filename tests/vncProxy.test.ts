import net from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { VncProxyManager } from '../src/main/vncProxy';

afterEach(() => vi.restoreAllMocks());

describe('VncProxyManager', () => {
  it('connects to the VNC server without delaying small messages, and relays both ways', async () => {
    const server = net.createServer((socket) => {
      socket.on('error', () => undefined);
      socket.pipe(socket);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as net.AddressInfo;
    const createConnection = vi.spyOn(net, 'createConnection');
    const manager = new VncProxyManager();
    try {
      const { wsUrl } = await manager.create('profile', '127.0.0.1', port);
      const ws = new WebSocket(wsUrl);
      await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject));
      const reply = new Promise<string>((resolve) => ws.once('message', (data) => resolve(data.toString())));
      ws.send(Buffer.from('ping'));
      expect(await reply).toBe('ping');
      expect(createConnection).toHaveBeenCalledWith(expect.objectContaining({ port, noDelay: true }));
    } finally {
      manager.closeAll();
      server.close();
    }
  });
});