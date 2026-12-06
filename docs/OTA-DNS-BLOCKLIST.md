# OTA / update DNS blocking

Keeping a rooted TV from updating itself, at the DNS layer. This is the
durable half of the update-defence story: the TV-side `tv-ota-block` iptables
rules (see [REPRO.md](REPRO.md)) kill the direct public-DNS bypass so that
*every* query the TV makes reaches your Pi-hole (or equivalent), and the deny
patterns below are what actually blocks the update endpoints there.

Mined on a QN85C (Tizen 7.0) with Pi-hole v6 as the LAN resolver; the method
below transfers to any DNS-filtering setup.

## Mining method

1. **Resolver query log.** Pi-hole FTL v6 stores clients and domains as
   integer ids: join `query_storage` through `network_addresses` (client ip →
   id) and `domain_by_id` (domain id → name). Window used: ~7 weeks.
2. **On-device firmware grep.** Root exec over the TAP channel; `grep -ao`
   hostnames over `/usr/bin` and `/usr/sbin`. The update-client binaries
   (`fw-update-service`, `fw-update-init-download`, `vdsystem-update-manager`,
   `was_background_update`) carry **no** hardcoded OTA hostnames — they
   reference an off-list file that is not on the mounted rootfs — so log and
   community evidence carry the list.
3. **Community cross-check** (AVSForum S95B OTN thread, CleanYourTV, wassname
   gist) to catch OTA endpoints that never appear inside your log window.

### Key mining finding

A plain query-log mine **under-counts** OTA endpoints: before the iptables
bypass-kill was installed, the TV's OTA DNS went straight to `8.8.8.8:53` and
never reached the resolver at all (zero `samsungotn` / `otn*` queries in a
seven-week window). Firmware grep and community cross-checks close that gap.
After the bypass-kill, sparse weekly/monthly OTA checks surface in the log
going forward; re-mine after any OTA-check window or firmware bump.

## Deny list (regex)

Added as first-class regex deny entries (Pi-hole v6: `pihole --regex`, stored
in `gravity.db` `domainlist` `type=3`):

| Pattern | Role / evidence |
| --- | --- |
| `otn.*\.samsungcloudcdn\.com$` | OTN CDN mirrors under cloudcdn.com |
| `.*samsungotn\.net$` | Samsung OTN update endpoint (community: "samsung fw update server") |
| `qoe\.samsungcloud\.tv$` | QoE telemetry channel (7,130 queries in the window) |
| `otn-prd-proxy\.cloudapp\.net$` | OTN production proxy (Azure) |
| `az[0-9]+\.vo\.msecnd\.net$` | Azure CDN used for firmware updates (community cross-check) |
| `otn[a-z0-9-]*\.samsungcloudsolution\.net$` | `otnprd8-11.samsungcloudsolution.net` carries firmware **and security** updates (CleanYourTV, AVSForum). Per-host cut, not a zone-kill — see keep list. |

## Keep list — do NOT block

- `lcprd1.samsungcloudsolution.net` — Smart Hub app/content CDN; 57,328
  queries in the window (top Samsung domain). Blocking it breaks app
  download/install and the Smart Hub connectivity test. **Same zone as the
  `otnprd*` regex above** — hence per-host patterns, never
  `.*samsungcloudsolution\.net$`.
  Caution learned the hard way: two popular community Samsung adlists began
  matching this host, which started returning NXDOMAIN for Smart Hub; the fix
  was an explicit allow exception, not a narrower deny. Check your adlists'
  keep behaviour before shipping a deny list to others.
- `scs.samsungqbe.com` — keep (retry-storm evidence from an earlier episode).
- `cdn.samsungcloudsolution.com`, `time.samsungcloudsolution.com`,
  `time.samsungcloudsolution.net` — app CDN + time sync (referenced on-device
  by `vd-net-config` / `network-status`).
- Push/auth hosts: `gld.push.samsungosp.com`, `us-auth2.samsungosp.com` — app
  functionality.

## Observed but deliberately unblocked

Role not confirmed as firmware OTA, so left alone pending evidence:

| Host | Queries | Note |
| --- | --- | --- |
| `empdownprd.samsungcloudsolution.com` | 200 | CloudFront; name suggests downloads, no firmware evidence |
| `api.sesupdate.com`, `gpms.sesupdate.com`, `cdn-api.sesupdate.com` | 86 combined | "SES update"; role unconfirmed |
| `oempprd.samsungcloudsolution.com` | 406 | OEM provisioning |
| `kms.sec.samsung.net` | on-device refs | signing/DRM KMS (`glibc_post_upgrade`, `ldconfig`); blocking risks playback |

## TV-side counterpart

The DNS layer only sees traffic the TV sends to the resolver. On the tested
TV, `tv-ota-block.service` re-asserts every 60 s (idempotent `iptables -C`):

- DROP udp/tcp `:53` outside the LAN subnet
- DROP `:853`
- DROP tcp/udp `:443` to public DoH/DoT resolvers
  (`8.8.8.8`, `8.8.4.4`, `1.1.1.1`, `1.0.0.1`, `9.9.9.9`)

That kills the observed `8.8.8.8:53` bypass. The unit is RAM-only and
rewritten per root arm; see [REPRO.md](REPRO.md) for the pattern and its
honest boundaries.

## Layering summary

1. Resolver regex deny list (this page) — durable on the Pi/DNS box.
2. TV-side iptables bypass-kill — makes layer 1 see everything.
3. TV UI auto-update toggle (buxton `db/menu/support/softwareupdate/autoupdate`,
   daemon-cached — flip via the TV UI only) + SmartThings auto-update if paired.
4. The UEP state-word flip ([STATE-WORD.md](STATE-WORD.md)) is orthogonal:
   exec wall, not DNS.

## Verification

- Blocked hosts resolve NXDOMAIN through the resolver; keep-list hosts resolve
  normally (check from the PC with the resolver as the only nameserver).
- Gravity state query (Pi-hole v6):
  `sqlite3 /etc/pihole/gravity.db "select id, domain, type, enabled from domainlist"`.

## Provenance

Mined by the companion session of this project on 2026-12-06 from the live
Pi-hole query log, an on-device firmware grep, and community cross-checks;
canonical working copy kept beside the device-analysis notes. Query counts
quoted above are from the 2026-10-15 → 2026-12-06 window on the tested TV.