# Connecting to your Mac

NexaLeap Box speaks VNC, the protocol behind Apple's built-in Screen Sharing. No agent is installed on the Windows PC — only Screen Sharing must be turned on the Mac.

## Turn on Screen Sharing (macOS)

1. Open **System Settings → General → Sharing**.
2. Turn on **Screen Sharing**.
3. Click the **i** button next to Screen Sharing.
4. Choose one:
   - **Allow access for:** specific users — use your Mac account name and login password.
   - **VNC viewers may control screen with password:** set a separate VNC-only password — useful if you don't want to use your Mac login password for remote access.

## Find the address

Use one of these as the host in NexaLeap Box:

- `mac-mini.local` (Bonjour/local name)
- `192.168.x.x` (local IP address from System Settings → Network)
- A Tailscale address, if both computers are in the same Tailscale network

The default VNC port is **5900**.

## Add the computer in NexaLeap Box

1. Open Settings (gear at the top left) or click **Add computer**.
2. Choose **VNC / Screen Sharing**, enter the Mac name or IP address, and leave port **5900** unless your Mac uses a different one.
3. Enter your Mac username. If you set a VNC-only password, leave the username blank and enter that password.
4. Tick **Remember on this computer** to store the password in Windows-protected local storage.
5. Click **Save computer**, then **Connect**.

## Use a lower resolution only in NexaLeap Box

Edit the computer and set **Resolution in NexaLeap** to High, Medium or Low. The Mac sends a smaller picture, which is faster, and its own screen keeps its resolution. If the Mac does not accept the request, NexaLeap Box shows it at full size and says so.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Connection refused | Screen Sharing is off, the Mac is asleep, or a firewall is blocking port 5900. |
| Credentials rejected | macOS Screen Sharing uses your Mac account unless you enabled a VNC-only password. |
| Scrolling too slow or too fast | Change **Settings → Connections → Scrolling speed on Macs**. |
| Pointer too small or too large | Change **Settings → Connections → Pointer size on Macs**. |
| Black or slow screen | Try **Picture quality → Fastest** and connect over Tailscale or a VPN. |

## Security

VNC authentication is encrypted for some methods, but the screen stream itself is not encrypted. Use Tailscale, a VPN or an SSH tunnel on untrusted networks.
