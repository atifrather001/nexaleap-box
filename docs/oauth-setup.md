# Optional sign-in: Google and Microsoft

Sign-in is optional. You can add, edit and connect to computers without an account. Signing in only backs up your computer list and preferences to your own private cloud app folder — never passwords or sign-in tokens.

## Bring your own OAuth app IDs

NexaLeap Box does not ship with a shared OAuth client ID. Add one (or both) in **Settings → Account & sync → OAuth app setup**:

- **Google:** Google Cloud console → Credentials → Create credentials → OAuth client ID → Desktop app. Use the resulting client ID. No client secret is stored.
- **Microsoft:** Azure portal → App registrations → New registration → Mobile and desktop applications → enable public client flows → Application (client) ID.

Use **common** as the Microsoft tenant for personal and work accounts, or enter your tenant ID or domain.

Environment variables `NEXALEAP_GOOGLE_CLIENT_ID`, `NEXALEAP_MICROSOFT_CLIENT_ID` and `NEXALEAP_MICROSOFT_TENANT` can provide defaults at launch.

## Sign-in flow

- **Microsoft:** device-code flow — enter the one-time code at the Microsoft page that opens in your browser.
- **Google:** authorization code with PKCE and a loopback redirect — complete sign-in in the browser window that opens.

After signing in, use **Back up now** in Account & sync to write a profiles-and-preferences backup to your Google Drive appDataFolder or OneDrive app folder. Restore on another PC with **Restore from cloud**.

## What is stored where

| Data | Stored where | Encrypted? |
| --- | --- | --- |
| OAuth client ID | Local app settings (`config.json`) | No (public identifier) |
| Access / refresh token | User-scoped Windows vault (`vault.bin`) | Yes (Electron safeStorage / DPAPI) |
| Cloud backup | Your private Drive / OneDrive app folder | Not by the app (your cloud account protects it) |
| VNC password | User-scoped Windows vault | Yes |
