# Security

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |

## Reporting a vulnerability

Please open a GitHub issue or email security through the repository's contact channel. Do not post credentials, keys or screenshots containing them.

## Threat model and trust boundaries

| Boundary | Protection | Residual risk |
| -------- | --------- |-------------- |
| Saved VNC passwords | Electron safeStorage (Windows DPAPI / macOS Keychain), scoped to this user | Available to any process running as this Windows user |
| OAuth access / refresh tokens | Encrypted in the same user-scoped vault | Same user-scope limit |
| Cloud backup | Manual backups only; contains profiles, preferences and OAuth app IDs — never passwords or tokens | A restored backup moves the whole computer list |
| Remote session | Direct VNC or RDP between your PCs | VNC screen traffic is not encrypted by default |

## Recommendations

- Use Tailscale, a VPN or an SSH tunnel when connecting across untrusted networks.
- Keep the backup passphrase separate from the backup file.
- Review OAuth scopes before granting consent. NexaLeap Box requests only the minimum Microsoft Graph scope needed for Drive app-folder access.

## RDP launch

NexaLeap Box writes a temporary `.rdp` file in `%TEMP%\nexaleap-box\rdp` and launches the signed Windows Remote Desktop client. It never places passwords in that file.
