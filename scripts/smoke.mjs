import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';

/**
 * End-to-end smoke test for the Windows app.
 *
 * It launches the built Electron app, exercises the main screens, and connects
 * its embedded noVNC client to a tiny RFB server started by this script. The
 * server uses the standard "None" VNC security type and serves a test pattern;
 * it is not a real remote desktop.
 *
 * Run with: npm run build && npm run smoke
 */

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTH = 800;
const HEIGHT = 500;
const CLIENT_CLIPBOARD = 'NexaLeap smoke: clipboard from Windows';
const REMOTE_CLIPBOARD = 'NexaLeap smoke: clipboard from the remote Mac';

if (!existsSync(path.join(projectRoot, 'out', 'main', 'index.js'))) {
  console.error('Build output is missing. Run "npm run build" before "npm run smoke".');
  process.exit(1);
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value, 0);
  return buffer;
}

function createFramebuffer() {
  const frame = Buffer.alloc(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = (y * WIDTH + x) * 4;
      const inCard = x > 140 && x < 660 && y > 120 && y < 380;
      frame[offset] = inCard ? 235 : 18 + Math.floor((x / WIDTH) * 55);
      frame[offset + 1] = inCard ? 243 : 38 + Math.floor((y / HEIGHT) * 70);
      frame[offset + 2] = inCard ? 255 : 92 + Math.floor(((x + y) / (WIDTH + HEIGHT)) * 90);
      frame[offset + 3] = 0;
    }
  }
  return frame;
}

function startRfbTestServer() {
  const frame = createFramebuffer();

  return new Promise((resolve, reject) => {
    const state = {
      clientClipboard: null,
      keys: [],
      clicks: 0,
      scrollSteps: 0,
      encodings: [],
      lastClick: null,
      scale: 1,
      updatesSent: 0,
      connections: 0
    };

    const sockets = new Set();
    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      state.connections += 1;
      // Apple's pointer format: hotspot and size, an id, a length, then zlib(BGRX + opacity).
      state.sendPointer = (side, hot) => {
        const shape = zlib.deflateSync(Buffer.concat([Buffer.alloc(side * side * 4), Buffer.alloc(side * side, 255)]));
        const header = Buffer.alloc(24);
        header.writeUInt16BE(1, 2);
        header.writeUInt16BE(hot, 4);
        header.writeUInt16BE(hot, 6);
        header.writeUInt16BE(side, 8);
        header.writeUInt16BE(side, 10);
        header.writeInt32BE(1104, 12);
        header.writeUInt32BE(5, 16);
        header.writeUInt32BE(shape.length, 20);
        socket.write(Buffer.concat([header, shape]));
      };
      let phase = 'version';
      let buffer = Buffer.alloc(0);
      let clipboardTimer = null;

      // Like a Mac: announce the smaller size, then send it only when asked for the whole picture.
      let resizePending = false;
      const sendScaled = () => {
        const width = Math.round(WIDTH * state.scale);
        const height = Math.round(HEIGHT * state.scale);
        const header = Buffer.alloc(16);
        header.writeUInt16BE(1, 2);
        header.writeUInt16BE(width, 8);
        header.writeUInt16BE(height, 10);
        if (resizePending) {
          header.writeInt32BE(-223, 12);
          socket.write(header);
        } else {
          state.updatesSent += 1;
          socket.write(Buffer.concat([header, Buffer.alloc(width * height * 4, 200)]));
        }
        resizePending = false;
      };
      const sendFrame = () => {
        state.updatesSent += 1;
        const header = Buffer.alloc(16);
        header.writeUInt16BE(1, 2);
        header.writeUInt16BE(WIDTH, 8);
        header.writeUInt16BE(HEIGHT, 10);
        socket.write(Buffer.concat([header, frame]));
      };
      const consume = () => {
        for (;;) {
          if (phase === 'version') {
            if (buffer.length < 12) return;
            buffer = buffer.subarray(12);
            socket.write(Buffer.from([1, 1]));
            phase = 'security';
          } else if (phase === 'security') {
            if (buffer.length < 1) return;
            const type = buffer[0];
            buffer = buffer.subarray(1);
            if (type !== 1) {
              socket.destroy();
              return;
            }
            socket.write(Buffer.alloc(4));
            phase = 'client-init';
          } else if (phase === 'client-init') {
            if (buffer.length < 1) return;
            buffer = buffer.subarray(1);
            const pixelFormat = Buffer.alloc(16);
            pixelFormat[0] = 32;
            pixelFormat[1] = 24;
            pixelFormat[3] = 1;
            pixelFormat.writeUInt16BE(255, 4);
            pixelFormat.writeUInt16BE(255, 6);
            pixelFormat.writeUInt16BE(255, 8);
            pixelFormat[10] = 0;
            pixelFormat[11] = 8;
            pixelFormat[12] = 16;
            const name = Buffer.from('NexaLeap Test Mac', 'utf8');
            const dimensions = Buffer.alloc(4);
            dimensions.writeUInt16BE(WIDTH, 0);
            dimensions.writeUInt16BE(HEIGHT, 2);
            socket.write(Buffer.concat([dimensions, pixelFormat, u32(name.length), name]));
            phase = 'normal';

            clipboardTimer = setTimeout(() => {
              if (!socket.destroyed) {
                const text = Buffer.from(REMOTE_CLIPBOARD, 'utf8');
                socket.write(Buffer.concat([Buffer.from([3, 0, 0, 0]), u32(text.length), text]));
              }
            }, 700);
          } else {
            if (buffer.length < 1) return;
            const messageType = buffer[0];
            if (messageType === 0) {
              if (buffer.length < 20) return;
              buffer = buffer.subarray(20);
            } else if (messageType === 2) {
              if (buffer.length < 4) return;
              const length = 4 + 4 * buffer.readUInt16BE(2);
              if (buffer.length < length) return;
              state.encodings = Array.from({ length: (length - 4) / 4 }, (_, i) => buffer.readInt32BE(4 + i * 4));
              buffer = buffer.subarray(length);
            } else if (messageType === 3) {
              if (buffer.length < 10) return;
              const whole = buffer[1] === 0;
              buffer = buffer.subarray(10);
              if (state.scale !== 1) {
                if (resizePending || whole) sendScaled();
              } else if (state.updatesSent === 0) sendFrame();
            } else if (messageType === 4) {
              if (buffer.length < 8) return;
              state.keys.push(`${buffer[1] ? '+' : '-'}${buffer.readUInt32BE(4).toString(16)}`);
              buffer = buffer.subarray(8);
            } else if (messageType === 5) {
              if (buffer.length < 6) return;
              if (buffer[1] === 16) state.scrollSteps += 1;
              if (buffer[1] === 1) {
                state.clicks += 1;
                state.lastClick = [buffer.readUInt16BE(2), buffer.readUInt16BE(4)];
                // Redraw after a click, as a real desktop would.
                if (state.scale === 1) sendFrame();
                else sendScaled();
              }
              buffer = buffer.subarray(6);
            } else if (messageType === 6) {
              if (buffer.length < 8) return;
              const length = buffer.readUInt32BE(4);
              if (buffer.length < 8 + length) return;
              // Like a Mac: standard clipboard text is ignored.
              buffer = buffer.subarray(8 + length);
            } else if (messageType === 0x1f) {
              if (buffer.length < 16) return;
              const length = buffer.readUInt32BE(12);
              if (buffer.length < 16 + length) return;
              const item = zlib.inflateSync(buffer.subarray(16, 16 + length), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
              assert.equal(item.length, buffer.readUInt32BE(8));
              const data = 8 + item.readUInt32BE(4) + 12;
              state.clientClipboard = item.subarray(data, data + item.readUInt32BE(data - 4)).toString('utf8');
              buffer = buffer.subarray(16 + length);
            } else if (messageType === 8) {
              if (buffer.length < 10) return;
              state.scale = buffer.readDoubleBE(2);
              buffer = buffer.subarray(10);
              resizePending = true;
              sendScaled();
            } else if (messageType === 251) {
              if (buffer.length < 8) return;
              const length = 8 + buffer[6] * 16;
              if (buffer.length < length) return;
              buffer = buffer.subarray(length);
            } else {
              socket.destroy();
              return;
            }
          }
        }
      };

      // RFB 3.8: the server sends its protocol version first.
      socket.write(Buffer.from('RFB 003.889\n'));
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        consume();
      });
      socket.on('close', () => {
        if (clipboardTimer) clearTimeout(clipboardTimer);
      });
      socket.on('error', () => undefined);
    });

    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        state,
        close: () => {
          for (const socket of sockets) socket.destroy();
          server.close();
        }
      });
    });
  });
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForValue(read, predicate, timeoutMs, description) {
  const deadline = Date.now() + timeoutMs;
  let lastValue;
  while (Date.now() < deadline) {
    lastValue = await read();
    if (predicate(lastValue)) return lastValue;
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${description}. Last value: ${JSON.stringify(lastValue)}`);
}

async function main() {
  const resultsDirectory = path.join(projectRoot, 'test-results');
  mkdirSync(resultsDirectory, { recursive: true });
  const userData = mkdtempSync(path.join(resultsDirectory, 'smoke-userdata-'));
  const rfb = await startRfbTestServer();
  const env = { ...process.env, NEXALEAP_USER_DATA: userData };
  delete env.ELECTRON_RUN_AS_NODE;

  let app = null;
  let page = null;
  const consoleErrors = [];

  try {
    app = await electron.launch({
      executablePath: electronPath,
      args: ['--no-sandbox', '.'],
      cwd: projectRoot,
      env,
      timeout: 60_000
    });
    page = await app.firstWindow();
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(error.message));
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(900);

    await page.locator('.home').waitFor();
    assert.match(await page.locator('.hero').innerText(), /Your Mac/);
    const gearBox = await page.locator('.gear-button').boundingBox();
    assert.ok(gearBox && gearBox.x < 100, 'The Settings gear should sit at the top left of the app.');
    console.log('✓ Home screen renders with the Settings gear at the top left');

    await page.getByRole('button', { name: 'About NexaLeap Box', exact: true }).click();
    await page.locator('.about-modal').waitFor();
    const aboutText = await page.locator('.about-modal').innerText();
    assert.match(aboutText, /NexaLeap Box/);
    assert.match(aboutText, /An App by NexaSecure Cloud and AI/);
    const { version } = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    assert.ok(aboutText.includes(`Version ${version}`));
    assert.match(aboutText, /noVNC 1\.7\.0/);
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-about.png') });
    await page.keyboard.press('Escape');
    await page.locator('.about-modal').waitFor({ state: 'detached' });
    console.log('✓ About screen matches the NexaSecure about layout');

    // Stand in for GitHub, Windows and quitting; everything between them is real.
    await app.evaluate(({ app: electronApp, net: electronNet, shell }) => {
      const body = new Uint8Array(3_000_000).fill(7);
      const digest = 'sha256:' + process.getBuiltinModule('node:crypto').createHash('sha256').update(body).digest('hex');
      const name = 'NexaLeap-Box-99.0.0-x64.exe';
      const url = `https://github.com/atifrather001/nexaleap-box/releases/download/v99.0.0/${name}`;
      globalThis.smokeUpdate = { opened: null, quit: false };
      electronNet.fetch = async (address) =>
        address === url
          ? new Response(body)
          : Response.json({ tag_name: 'v99.0.0', assets: [{ name, size: body.length, digest, browser_download_url: url }] });
      shell.openPath = async (file) => {
        globalThis.smokeUpdate.opened = file;
        return '';
      };
      electronApp.quit = () => {
        globalThis.smokeUpdate.quit = true;
      };
    });
    await page.getByRole('button', { name: 'About NexaLeap Box', exact: true }).click();
    await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
    await page.getByText('NexaLeap Box 99.0.0 is available.').waitFor();
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-update.png') });
    await page.getByRole('button', { name: 'Download and install', exact: true }).click();
    await page.getByText('Opening the installer.').waitFor();
    const update = await waitForValue(() => app.evaluate(() => globalThis.smokeUpdate), (value) => value.quit, 5000, 'the app to close');
    assert.match(update.opened, /NexaLeap-Box-99\.0\.0-x64\.exe$/);
    await page.keyboard.press('Escape');
    await page.locator('.modal').waitFor({ state: 'detached' });
    console.log('✓ Check for updates downloads, verifies and opens the installer');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('.settings-page').waitFor();
    await page.getByRole('button', { name: /Rose Quartz/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'rose-quartz', null, {
      timeout: 5000
    });
    const savedTheme = await page.evaluate(async () => {
      const result = await window.nexaleap.getBootstrap();
      return result.ok ? result.data.state.settings.theme : null;
    });
    assert.equal(savedTheme, 'rose-quartz');
    console.log('✓ Colour theme switch applies instantly and persists');

    await page.getByRole('button', { name: /Connection/ }).first().click();
    await page.getByLabel('Pointer size on Macs').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-connection.png') });
    await page.getByRole('button', { name: 'Back to computers', exact: true }).click();
    await page.locator('.home').waitFor();

    await page.getByRole('button', { name: 'Add computer', exact: true }).click();
    await page.locator('.modal').waitFor();
    await page.getByLabel('Name', { exact: true }).fill('Smoke Test Mac');
    await page.getByLabel('Hostname or IP address').fill('127.0.0.1');
    await page.getByLabel('Port', { exact: true }).fill(String(rfb.port));
    await page.getByRole('button', { name: 'Save computer', exact: true }).click();
    await page.locator('.computer-card').waitFor();
    console.log('✓ Computer profile can be added through the form');

    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.locator('.session-status.status-connected').waitFor({ timeout: 15_000 });
    assert.equal(await page.locator('.session-overlay').count(), 0);
    assert.ok((await page.locator('.session-screen canvas').count()) === 1);
    assert.equal(rfb.state.updatesSent, 1);
    console.log('✓ Embedded noVNC client connects to the RFB test server');

    // This server never describes a pointer, so the app must supply a visible one.
    // noVNC uses a CSS cursor, or a canvas that follows the mouse on PCs with a touchscreen.
    await page.locator('.session-screen canvas').hover();
    const pointerVisible = await page.evaluate(() => {
      if (document.querySelector('.session-screen canvas').style.cursor.startsWith('url(')) return true;
      const drawn = document.querySelector('body > canvas');
      return Boolean(drawn && drawn.width > 0 && getComputedStyle(drawn).visibility === 'visible');
    });
    assert.ok(pointerVisible, 'A pointer should be visible over the remote screen.');
    console.log('✓ A pointer is visible when the remote computer sends none');

    await page.locator('.session-screen canvas').click();
    await waitForValue(() => rfb.state.clicks, (value) => value > 0, 3000, 'the RFB test server to receive a mouse click');
    console.log('✓ Mouse clicks reach the remote computer');

    assert.ok(rfb.state.encodings.includes(1104), 'A Mac should be asked for its pointer shapes.');
    rfb.state.sendPointer(18, 9);
    await waitForValue(
      () =>
        page.evaluate(() => {
          const { cursor } = document.querySelector('.session-screen canvas').style;
          return cursor.startsWith('url(') ? /\D18 18, default$/.test(cursor) : document.querySelector('body > canvas')?.width === 36;
        }),
      Boolean,
      3000,
      'the pointer to take the shape the Mac sent, at twice the size'
    );
    console.log('✓ The pointer takes the shape the Mac sends');

    await page.mouse.wheel(0, 100);
    await waitForValue(() => rfb.state.scrollSteps, (value) => value === 5, 3000, 'one wheel notch to scroll five steps');
    console.log('✓ A wheel notch scrolls several steps on a Mac');

    await page.evaluate(async (text) => {
      const result = await window.nexaleap.copyText(text);
      if (!result.ok) throw new Error(result.error.message);
    }, CLIENT_CLIPBOARD);
    await page.getByRole('button', { name: 'Send clipboard', exact: true }).click();
    await waitForValue(
      () => rfb.state.clientClipboard,
      (value) => value === CLIENT_CLIPBOARD,
      6000,
      'the RFB test server to receive the Windows clipboard'
    );
    await waitForValue(
      () =>
        page.evaluate(async () => {
          const result = await window.nexaleap.readText();
          return result.ok ? result.data.text : '';
        }),
      (value) => value === REMOTE_CLIPBOARD,
      8000,
      'the Windows clipboard to receive text from the remote computer'
    );
    console.log('✓ Clipboard works in both directions through the VNC toolbar');

    await page.evaluate((text) => window.nexaleap.copyText(text), `${CLIENT_CLIPBOARD} ✓`);
    rfb.state.keys.length = 0;
    await page.locator('.session-screen canvas').focus();
    await page.keyboard.press('Control+v');
    await waitForValue(() => rfb.state.keys.join(' '), (value) => value.includes('+ffeb +76 -76 -ffeb'), 3000, 'Ctrl+V to paste on the Mac');
    assert.equal(rfb.state.clientClipboard, `${CLIENT_CLIPBOARD} ✓`);
    console.log('✓ Ctrl+V sends newly copied text and pastes it on a Mac');

    await page.getByRole('button', { name: 'Show connection stats', exact: true }).click();
    const statsPanel = page.locator('.session-stats');
    await page.locator('.session-screen canvas').click();
    await waitForValue(
      () => statsPanel.innerText(),
      (value) => value.includes(`${WIDTH} × ${HEIGHT}`) && /\d+ ms/.test(value) && /\d+ per second/.test(value) && /\d+\.\d ms each/.test(value),
      8000,
      'the connection stats to show the screen size, delay, update rate and drawing time'
    );
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-stats.png') });
    await page.getByRole('button', { name: 'Hide connection stats', exact: true }).click();
    console.log('✓ Connection stats show the delay, update rate and screen size');

    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-connected.png') });

    const setWidth = (width) =>
      app.evaluate(({ BrowserWindow }, value) => {
        const [window] = BrowserWindow.getAllWindows();
        window.setSize(value, window.getSize()[1]);
      }, width);
    const fullWidth = await page.evaluate(() => window.outerWidth);
    await setWidth(1024);
    await page.waitForFunction(() => window.innerWidth <= 1024, null, { timeout: 5000 });
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-narrow.png') });
    assert.ok((await page.locator('.session-toolbar').boundingBox()).height < 70, 'The toolbar should stay on one row in the smallest window.');
    await setWidth(fullWidth);
    await page.waitForFunction((width) => window.outerWidth === width, fullWidth, { timeout: 5000 });
    console.log('✓ The session toolbar fits the smallest window');

    rfb.state.keys.length = 0;
    for (const name of ['Apps', 'Mission Control', 'Show desktop']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await waitForValue(() => rfb.state.keys.length, (value) => value >= 3, 3000, 'the Mac view buttons');
    assert.deepEqual(rfb.state.keys, ['+1008fd00', '+1008fd02', '+1008fd01']);
    console.log('✓ Apps, Mission Control and Show desktop each reach the Mac once');

    const picture = page.locator('.session-screen canvas');
    const control = page.getByRole('button', { name: 'Control the remote computer', exact: true });
    await control.click();
    const clicksBefore = rfb.state.clicks;
    await picture.click();
    await page.keyboard.press('a');
    assert.ok(await page.getByRole('button', { name: 'Mission Control', exact: true }).isDisabled());
    await control.click();
    await page.keyboard.press('b');
    await waitForValue(() => rfb.state.keys.length, (value) => value >= 5, 3000, 'typing after taking control again');
    assert.deepEqual(rfb.state.keys.slice(3), ['+62', '-62']);
    assert.equal(rfb.state.clicks, clicksBefore);
    console.log('✓ Only watching holds back clicks and keys until control is taken again');

    // A click in the middle of the window must reach the same place at every zoom.
    const clickMiddle = async () => {
      const stage = await page.locator('.session-screen').boundingBox();
      const before = rfb.state.clicks;
      await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
      await waitForValue(() => rfb.state.clicks, (value) => value > before, 3000, 'a click while zoomed');
      return rfb.state.lastClick;
    };
    const nearMiddle = ([x, y]) => Math.abs(x - WIDTH / 2) <= 3 && Math.abs(y - HEIGHT / 2) <= 3;
    const shownWidth = async () => (await picture.boundingBox()).width;
    await page.getByRole('button', { name: 'Actual size', exact: true }).click();
    assert.equal(await shownWidth(), WIDTH);
    for (let i = 0; i < 2; i += 1) await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    assert.equal(await shownWidth(), WIDTH * 0.75);
    assert.ok(nearMiddle(await clickMiddle()), `Zoomed out, a click reached ${rfb.state.lastClick}.`);
    for (let i = 0; i < 10; i += 1) await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
    while (await zoomIn.isEnabled()) await zoomIn.click();
    assert.ok(nearMiddle(await clickMiddle()), `Zoomed in, a click reached ${rfb.state.lastClick}.`);
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-zoomed.png') });
    // At 4x, dragging by 100 window pixels moves the picture by 25 remote ones.
    const [xBefore] = rfb.state.lastClick;
    const stageBox = await page.locator('.session-screen').boundingBox();
    await page.mouse.move(stageBox.x + 400, stageBox.y + 300);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + 300, stageBox.y + 300, { steps: 50 });
    await page.mouse.up();
    const [xAfter] = await clickMiddle();
    assert.ok(Math.abs(xAfter - xBefore - 25) <= 1, `Dragging moved the picture by ${xAfter - xBefore}.`);
    await page.getByRole('button', { name: 'Fit to window', exact: true }).click();
    assert.ok(nearMiddle(await clickMiddle()));
    console.log('✓ Zoom, actual size and fit keep the picture centred and clicks in place');
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await page.locator('.home').waitFor();

    const finalState = await page.evaluate(async () => {
      const result = await window.nexaleap.getBootstrap();
      return result.ok
        ? {
            profiles: result.data.state.profiles.map((profile) => ({
              name: profile.name,
              lastConnectedAt: profile.lastConnectedAt
            }))
          }
        : null;
    });
    assert.equal(finalState?.profiles.length, 1);
    assert.ok(finalState?.profiles[0].lastConnectedAt, 'Connecting should update the last-connected timestamp.');
    console.log('✓ Disconnect returns home and records the last-connected time');

    await page.getByRole('button', { name: 'Edit Smoke Test Mac', exact: true }).click();
    await page.getByLabel('Resolution in NexaLeap').selectOption('medium');
    await page.getByLabel('Resolution in NexaLeap').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-resolution.png') });
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    const updatesBefore = rfb.state.updatesSent;
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.locator('.session-status.status-connected').waitFor({ timeout: 15_000 });
    const remote = page.locator('.session-screen canvas');
    await waitForValue(
      () => remote.evaluate((canvas) => [canvas.width, canvas.height]),
      ([width, height]) => width === WIDTH / 2 && height === HEIGHT / 2,
      5000,
      'the remote picture to shrink to half size'
    );
    await waitForValue(() => rfb.state.updatesSent, (value) => value > updatesBefore, 5000, 'the smaller picture');
    await remote.click();
    await waitForValue(
      () => rfb.state.lastClick,
      ([x, y]) => Math.abs(x - WIDTH / 2) <= 3 && Math.abs(y - HEIGHT / 2) <= 3,
      3000,
      'a click in the middle to reach the middle of the full-size remote screen'
    );
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await page.locator('.home').waitFor();
    console.log('✓ A lower resolution shrinks the picture and keeps clicks in place');

    assert.deepEqual(consoleErrors, [], 'The renderer should not report console errors.');
    console.log('\nSmoke test passed.');
  } catch (error) {
    if (page) {
      try {
        mkdirSync(path.join(projectRoot, 'test-results'), { recursive: true });
        await page.screenshot({ path: path.join(projectRoot, 'test-results', 'smoke-failure.png') });
      } catch {
        // Best effort only.
      }
      console.error('Page text at failure:\n', (await page.locator('body').innerText().catch(() => '')).slice(0, 2000));
    }
    if (consoleErrors.length > 0) console.error('Renderer errors:\n', consoleErrors.join('\n'));
    throw error;
  } finally {
    if (app) await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => undefined);
    if (app) await app.close().catch(() => undefined);
    rfb.close();
    rmSync(userData, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
