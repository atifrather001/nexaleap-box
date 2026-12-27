import { randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { AppError } from './errors';

interface ProxySession {
  id: string;
  token: string;
  profileId: string;
  host: string;
  port: number;
  httpServer: http.Server;
  wss: WebSocketServer;
  ws: WebSocket | null;
  target: net.Socket | null;
  cleanup: () => void;
}

const MAX_BUFFERED_AMOUNT = 4 * 1024 * 1024;

/**
 * A per-connection loopback WebSocket-to-TCP bridge for noVNC.
 *
 * Only the loopback interface is bound, the URL contains a single-use random
 * token, and exactly one WebSocket is accepted per session. The VNC data itself
 * is not decrypted or inspected here.
 */
export class VncProxyManager {
  private sessions = new Map<string, ProxySession>();

  async create(profileId: string, host: string, port: number): Promise<{ sessionId: string; wsUrl: string }> {
    const token = randomBytes(24).toString('base64url');
    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
    let session: ProxySession;

    const httpServer = http.createServer((_request, response) => {
      response.writeHead(404, { 'content-type': 'text/plain', connection: 'close' });
      response.end('Not found');
    });

    const cleanup = (): void => {
      try {
        session.ws?.removeAllListeners();
        session.ws?.terminate();
      } catch {
        // Ignore cleanup failures.
      }
      try {
        session.target?.removeAllListeners();
        session.target?.destroy();
      } catch {
        // Ignore cleanup failures.
      }
      try {
        wss.close();
      } catch {
        // Ignore cleanup failures.
      }
      try {
        httpServer.close();
      } catch {
        // Ignore cleanup failures.
      }
      this.sessions.delete(session.id);
    };

    session = {
      id: randomUUID(),
      token,
      profileId,
      host,
      port,
      httpServer,
      wss,
      ws: null,
      target: null,
      cleanup
    };

    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address();
    if (!address || typeof address === 'string') {
      cleanup();
      throw new AppError('VNC_FAILED', 'Could not start the local VNC bridge.');
    }

    let accepted = false;

    httpServer.on('upgrade', (request, socket: Duplex, head) => {
      try {
        const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
        if (accepted || pathname !== `/${token}`) {
          socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        accepted = true;
        wss.handleUpgrade(request, socket, head, (ws) => {
          session.ws = ws;
          this.attach(session, ws);
        });
      } catch {
        socket.destroy();
      }
    });

    this.sessions.set(session.id, session);
    return { sessionId: session.id, wsUrl: `ws://127.0.0.1:${address.port}/${token}` };
  }

  private attach(session: ProxySession, ws: WebSocket): void {
    // Input events and frame requests are tiny; without noDelay they can be held back for a round trip.
    const target = net.createConnection({ host: session.host, port: session.port, noDelay: true });
    session.target = target;
    const queued: Buffer[] = [];
    let connected = false;
    let closed = false;
    let queuedBytes = 0;

    const closeBoth = (code: number, reason: string): void => {
      if (closed) return;
      closed = true;
      if (ws.readyState === ws.OPEN) ws.close(code, reason);
      target.destroy();
    };

    target.setTimeout(15_000, () => {
      target.destroy(new Error('Timed out connecting to the VNC server.'));
    });

    ws.on('message', (data) => {
      const chunk = Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.isBuffer(data)
          ? data
          : Buffer.from(data as ArrayBuffer);
      if (connected) {
        target.write(chunk);
      } else {
        queued.push(chunk);
        queuedBytes += chunk.length;
        if (queuedBytes > 1024 * 1024) closeBoth(1011, 'Connection not established');
      }
    });

    ws.on('close', () => {
      closed = true;
      target.destroy();
      session.cleanup();
    });
    ws.on('error', () => {
      closed = true;
      target.destroy();
      session.cleanup();
    });

    target.on('connect', () => {
      connected = true;
      target.setTimeout(0);
      for (const chunk of queued) target.write(chunk);
      queued.length = 0;
    });

    target.on('data', (chunk: Buffer) => {
      if (ws.readyState !== ws.OPEN) return;
      ws.send(chunk, { binary: true });
      if (ws.bufferedAmount > MAX_BUFFERED_AMOUNT) {
        target.pause();
        setTimeout(() => {
          if (!closed) target.resume();
        }, 25);
      }
    });

    target.on('error', () => {
      closeBoth(1011, 'Could not reach the VNC server');
    });
    target.on('close', () => {
      if (!closed && ws.readyState === ws.OPEN) ws.close(1000, 'VNC server closed the connection');
    });
  }

  stop(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.cleanup();
    return true;
  }

  stopForProfile(profileId: string): void {
    for (const session of [...this.sessions.values()]) {
      if (session.profileId === profileId) session.cleanup();
    }
  }

  closeAll(): void {
    for (const session of [...this.sessions.values()]) session.cleanup();
  }
}
