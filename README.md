# NexaLeap Box

NexaLeap Box is a free, open source remote desktop client for Windows. Use it to control a Mac from a Windows PC through macOS Screen Sharing (VNC), to open other Windows PCs with RDP, and to connect to any standard VNC server. There is no agent to install on the other computer, no relay server and no account. Save your computers, choose a colour theme, and back up your settings to a file, Google Drive or OneDrive.

**[Download NexaLeap Box for Windows](https://github.com/atifrather001/nexaleap-box/releases/latest)**

![NexaLeap Box computer list](docs/screenshots/home.png)

## Why NexaLeap Box

- **Mac to Windows first:** Native macOS Screen Sharing is VNC. NexaLeap Box embeds [noVNC 1.7](https://github.com/novnc/noVNC), so the remote screen appears inside the app window — no helper installed on the Windows PC.
- **Windows PCs too:** RDP profiles launch Microsoft Remote Desktop (`mstsc.exe`) directly. Passwords are entered in Windows, never stored by NexaLeap Box.
- **Portable configuration:** Export a `.nxbox` file to move your computer list and preferences to another PC. Encrypted backups protect saved VNC passwords with your passphrase.
- **Optional cloud sync:** Sign in with Google or Microsoft for manual backup/restore to your private cloud app folder. Tokens never leave your PC's encrypted vault.
- **Eleven colour themes:** Terracotta Clay, Rose Quartz, Midnight Sapphire, Olive Grove, Sea Glass, Royal Amethyst, Solar Bronze, Graphite Noir, Crimson Velvet, Polar Pearl and Sage & Ivory.
- **Local-first and open source:** MIT-licensed. No analytics. No required account. Direct connections between your computers only.

## Install

Download `NexaLeap-Box-<version>-x64.exe` from the [latest release](https://github.com/atifrather001/nexaleap-box/releases/latest) and run it. The installer isn't code-signed, so Windows may show a warning first.

### From source

Requirements: Node.js 22.12+, Python 3.12 for the Python smoke tooling (optional), and a copy of Microsoft Remote Desktop for RDP profiles.

```powershell
git clone https://github.com/atifrather001/nexaleap-box.git
cd nexaleap-box
npm install
npm run typecheck      # type-check Electron, renderer and shared code
npm test               # unit tests for profiles, settings, backups, vault, RDP
npm run dev            # start in development
```

### Building a Windows release

```powershell
npm run build
npm run dist:win
```

`release/NexaLeap-Box-0.5.0-x64.exe` and `release/NexaLeap-Box-0.5.0-x64.zip` are produced.

### First connection to a Mac

See [`docs/macos-setup.md`](docs/macos-setup.md). In brief: turn on Screen Sharing on the Mac, add the Mac's hostname (`mac-mini.local` or its Tailscale address) to NexaLeap Box, enter your Mac username or VNC-only password, and connect.

## Screenshots

| Computer list | About screen | Themes | Account & sync | Backup & portability |
|---|---|---|---|---|
| ![Home](docs/screenshots/home.png) | ![About](docs/screenshots/about.png) | ![Themes](docs/screenshots/themes.png) | ![Account & sync](docs/screenshots/account-sync.png) | ![Backup](docs/screenshots/backup.png) |

![Saved computers](docs/screenshots/computers.png)

## What this release includes

- Embedded VNC / Screen Sharing client (noVNC 1.7) for Macs and standard VNC servers.
- RDP integration with Windows Remote Desktop.
- Encrypted local vault for VNC passwords using Electron safeStorage.
- `.nxbox` backup import/export with AES-256-GCM + scrypt for encrypted backups.
- Optional Google / Microsoft sign-in for cloud backups (device-code flow; no client secret stored).
- A lower resolution for each Mac, while the Mac's own screen keeps its resolution.
- The Mac's own pointer shapes, with settings for pointer size and scrolling speed.
- A session toolbar like Apple's Screen Sharing: control or only watch, Apps, Mission Control, Show desktop, zoom and fit to window.
- Copy text in Windows and paste it on the Mac with Ctrl+V.
- Check for updates in About. GitHub is contacted only when you click it.
- Eleven coordinated colour themes applied live.
- GitHub Actions CI and Windows release workflows (`npm run dist:win`).

## What this release does not include

- Jump Desktop's proprietary protocol, relay service, Teams account system, or any code copied from Phase Five Systems. NexaLeap Box is an independent, clean-room reconstruction inspired by Jump Desktop's workflow.
- RDP password storage: Windows Remote Desktop prompts for passwords itself.
- Encrypted remote sessions: VNC traffic is not encrypted by itself. Use Tailscale, a VPN or an SSH tunnel across untrusted networks.

## Security notes

- Passwords and OAuth tokens are stored only in Windows-protected local storage.
- Plain VNC has no built-in transport encryption.
- Backups that include saved passwords are always encrypted with a passphrase you choose.
- Cloud backups contain profiles and preferences only — never passwords or tokens.

See [`SECURITY.md`](SECURITY.md) and [`docs/oauth-setup.md`](docs/oauth-setup.md).

## Licence

NexaLeap Box is free and open source under the [MIT Licence](LICENSE). Third-party components remain under their own licences: see [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).

NexaLeap Box is by NexaSecure Cloud and AI Inc. It is not affiliated with Phase Five Systems (Jump Desktop) or RealVNC.
