# Backup, export and import

## Export a configuration

Open **Settings → Backup & portability → Export configuration** (or the Import button on the home screen).

Choose whether to:

- **Include saved VNC passwords** — only available with a passphrase. The backup file is encrypted with scrypt and AES-256-GCM.
- **Encrypt with a passphrase** — recommended. Keep the passphrase separate from the backup file.

The exported `.nxbox` file contains computer profiles, preferences, theme and OAuth app IDs. It never contains RDP passwords or OAuth tokens.

## Import on another PC

1. Install NexaLeap Box on the other PC.
2. Click **Import** and choose the `.nxbox` file.
3. If it is encrypted, enter the passphrase.
4. Choose **Merge with this PC** (recommended) or **Replace everything on this PC**.
5. Click **Import**.

Merge keeps computers only on this PC, updates computers with matching IDs and adds computers from the backup.

## Cloud backup (optional)

Sign in with Google or Microsoft in **Settings → Account & sync**, then:

- **Back up now** — write profiles and preferences to your private cloud app folder.
- **Restore from cloud** — merge the latest cloud backup into this PC.

Cloud backups never contain passwords or sign-in tokens.

## Passwords after import

If you did not include saved passwords in an encrypted backup, you will be asked for a VNC password when connecting on the new PC. RDP passwords are always requested by Windows Remote Desktop itself.
