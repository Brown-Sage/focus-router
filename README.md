# ◎ Focus Router

**DNS-level distraction blocker with gamified focus sessions. Local-first. No accounts. No tracking.**

Focus Router blocks distracting websites at the DNS layer for your *entire system* during
pomodoro focus sessions — every browser and app obeys, and encrypted-DNS ("Secure DNS")
bypass attempts are blackholed too. Complete sessions to earn XP, build daily streaks,
and stockpile **focus coins** you can spend on temporary unblock passes when you truly
need a site mid-session.

```
 ┌──────────────┐   focus session    ┌─────────────────┐
 │  Electron UI  │ ─────────────────▶│ Privileged DNS   │
 │  timer/XP/    │   localhost API   │ helper (root)    │
 │  stats        │◀──────────────────│ 127.0.0.1:53     │
 └──────────────┘    heartbeat       └─────────────────┘
                                            │
                                     reddit.com → 0.0.0.0
                                     everything else → real answer
```

## Highlights

- **System-wide blocking** — a tiny root helper becomes the machine's DNS resolver
  during focus; nothing escapes by switching browsers or apps.
- **DoH bypass mitigation** — major encrypted-DNS resolvers are blocked during
  sessions, forcing "Secure DNS" back through Focus Router.
- **Gamification that costs you something** — XP, levels, streaks… and unblock
  passes *cost coins*, so distraction has a price.
- **Crash-safe by construction** — watchdog timers revert your DNS even if the app
  is killed mid-session. Your internet always comes back.
- **Strict mode** — optional lockdown where focus sessions can't be skipped.
- **Local-first** — blocklists and stats live in an on-device SQLite database.
  There is no server and no telemetry.

## Install

Grab the latest artifact for your distro from
[Releases](https://github.com/Brown-Sage/focus-router/releases):

| Package | Distro |
| --- | --- |
| `.deb` | Debian / Ubuntu / Mint |
| `.rpm` | Fedora / openSUSE |
| AUR `focus-router-bin` | Arch / Manjaro / EndeavourOS |
| `Setup.exe` | **Windows 10+** (unsigned beta) |
| `.zip` | Portable, any glibc Linux |

On first focus session the app asks once for admin rights to install the
`focus-router-helper` service (the DNS resolver). Removing it later:

```bash
sudo systemctl disable --now focus-router-helper
sudo rm -f /etc/systemd/system/focus-router-helper.service /opt/focus-router/helper.js
```

Windows notes:
- The build is **not code-signed yet**, so SmartScreen shows "unrecognized app"
  on first run — choose *More info → Run anyway*. This goes away as download
  reputation accumulates (or with a future signing cert).
- First focus session shows one UAC prompt to install the `FocusRouterHelper`
  service; declining it means blocking can't start (retry anytime).
- Known Windows limitations: IPv4 DNS is enforced; a *statically configured*
  IPv6 DNS server can still bypass blocking. Some antivirus tools flag netsh
  DNS changes — the watchdog reverts everything if the app stops heartbeating.

Uninstalling the Windows helper:

```powershell
sc.exe stop FocusRouterHelper; sc.exe delete FocusRouterHelper
Remove-Item -Recurse -Force "$env:ProgramData\Focus Router"
```

## Development

```bash
npm install          # note: unset NODE_ENV=production if set!
npm start            # dev run with hot reload
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # unit tests via scripts/run-tests.sh (electron-as-node)
npx electron-forge make --platform linux   # .deb/.rpm/.zip artifacts
```

The privileged helper builds standalone (`npm run build:helper`) and talks to the
app over a token-authenticated localhost API. Integration tests:
`scripts/test-helper.sh` (unprivileged ports).

## Security model

- The helper binds `127.0.0.1:53` only and requires a bearer token for its
  control API; tokens live in the app's userData with `0600`.
- If the app stops heartbeating mid-session, the helper auto-lifts blocking and
  reverts system DNS within 15 seconds.
- System DNS changes are reverted on clean quit, SIGTERM, watchdog fire, and
  helper shutdown.

## Roadmap

- [x] v1.0 beta — Linux (`.deb`, `.rpm`, AUR)
- [x] Windows (`.exe` installer, v1.5.0, unsigned beta)
- [ ] macOS port (direct distribution, signed + notarized)
- [ ] Pro tier (license key): custom-blocklist presets sync, themes, extra stats

## License

MIT — see [LICENSE](LICENSE).
