# Third-party notices

NexaLeap Box bundles or uses the following third-party software. This file is provided alongside the [MIT Licence](LICENSE) for convenience and does not replace each component's licence.

## Application code

| Component | Role | Licence | Source |
| --- | --- | --- | --- |
| Electron | Desktop runtime | MIT | https://github.com/electron/electron |
| Chromium | Rendering engine | BSD-style and other | https://www.chromium.org/ |
| Node.js | Main-process runtime | MIT | https://nodejs.org/ |
| React | User interface | MIT | https://react.dev/ |
| noVNC | Embedded VNC client (unmodified) | Mozilla Public License 2.0 | https://github.com/novnc/noVNC |
| ws | Loopback WebSocket bridge | MIT | https://github.com/websockets/ws |
| Lucide | Interface icons | ISC | https://lucide.dev/ |
| Vite | Build tooling | MIT | https://vite.dev/ |
| electron-vite | Electron build tooling | MIT | https://github.com/electron-vite/electron-vite |
| electron-builder | Windows packaging | MIT | https://www.electron.build/ |
| TypeScript | Type checking and build tooling | Apache-2.0 | https://www.typescriptlang.org/ |
| Vitest | Unit tests | MIT | https://vitest.dev/ |
| Playwright | Smoke tests | Apache-2.0 | https://playwright.dev/ |

## Embedded assets

| Asset | Role | Licence | Source |
| --- | --- | --- | --- |
| NexaLeap Box logo | Application branding | MIT (NexaSecure Cloud and AI Inc.) | `src/renderer/src/assets/logo.svg` |

noVNC is used unmodified. Its full MPL-2.0 text is retained in `node_modules/@novnc/novnc/LICENSE.txt`.

## Build-time tools

Vite, electron-vite, electron-builder, TypeScript, Vitest and Playwright are development dependencies only and are not distributed with release binaries.
