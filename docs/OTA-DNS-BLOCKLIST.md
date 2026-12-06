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
   id) and `domain_by_id` (domain id → name). Window used: ~7 weeks. The
   `query_storage.status` integers decode empirically as 1 = GRAVITY/adlist
   block, 2 = FORWARDED, 3 = CACHE, 4 = REGEX block (17 seen, unidentified);
   they say a block happened but not which list caused it, so attribute
   blocks with live resolve tests plus a grep of the resolver's adlist cache
   (`/etc/pihole/listsCache`).
2. **On-device firmware grep.** Root exec over the TAP channel; `grep -ao`
   hostnames over `/usr/bin` and `/usr/sbin`. The update-client binaries
   (`fw-update-service`, `fw-update-init-download`, `vdsystem-update-manager`,
   `was_background_update`) carry **no** hardcoded OTA hostnames — they
   reference an off-list file that is not on the mounted rootfs — so log and
   community evidence carry the list.
3. **Community cross-check** (AVSForum S95B OTN thread, CleanYourTV, wassname
   gist, Perflyst SmartTV.txt) to catch OTA endpoints that never appear inside
   your log window, and to attribute which list blocks what.
4. **Live resolve tests** against a public resolver for upstream IPs.

Operational note from the tested box: the `pihole` CLI and `gravity.db`
require root there (cli_pw is `pihole:pihole` mode 640); run as non-root the
CLI spins an empty-password auth retry loop instead of answering.

### Key mining finding

A plain query-log mine **under-counts** OTA endpoints. Two non-exclusive
explanations for the zero `samsungotn` / `otn*` rows in the seven-week
window, neither proven: (a) before the iptables bypass-kill was installed the
TV's OTA DNS went straight to `8.8.8.8:53` and never reached the resolver
(the bypass is observed live in `ota-block.sh`); (b) the window is simply too
short for sparse weekly/monthly OTA checks — the only recent `samsungotn` /
`otnprd` log rows are the miner's own test queries. Firmware grep and
community cross-checks close the gap either way. After the bypass-kill,
sparse OTA checks surface in the log going forward; re-mine after any
OTA-check window or firmware bump.

## Deny list (regex)

Added as first-class regex deny entries (Pi-hole v6: `pihole --regex`, stored
in `gravity.db` `domainlist` `type=3`). Upstream IPs resolved 2026-12-06
through a public resolver for reference only — the endpoints move; block the
pattern, not the IP.

| Pattern | Upstream IP (2026-12-06) | Status | Role / evidence |
| --- | --- | --- | --- |
| `otn.*\.samsungcloudcdn\.com$` | NXDOMAIN | precautionary — retired/rotated | OTN CDN mirrors; `otn-prd.samsungcloudcdn.com` NX at 1.1.1.1 (2026-12-06); pattern kept against rotation |
| `.*samsungotn\.net$` | 210.118.88.205 | confirmed-observed (community) | OTN update check; "samsung fw update server" |
| `qoe\.samsungcloud\.tv$` | 54.77.184.27 (+7 more) | confirmed-observed, 7,130 queries in window | QoE telemetry channel |
| `otn-prd-proxy\.cloudapp\.net$` | ENOTFOUND | precautionary — retired/legacy | OTN production proxy, legacy Azure; NX at 1.1.1.1 (2026-12-06), not an active cut |
| `az[0-9]+\.vo\.msecnd\.net$` | `az1` ENOTFOUND | precautionary — retired/legacy | Azure CDN used for firmware updates, legacy; NX at 1.1.1.1 (2026-12-06), not an active cut |
| `otn[a-z0-9-]*\.samsungcloudsolution\.net$` | 52.171.195.236 (Azure) | confirmed-observed via community lists | `otnprd8-11.samsungcloudsolution.net` carries firmware **and security** updates (CleanYourTV, AVSForum). Per-host cut, not a zone-kill — see next section. |

Live endpoints as of 2026-12-06: `samsungotn.net` (210.118.88.205) and
`otnprd8-11.samsungcloudsolution.net` (52.171.195.236). Rows 3, 6 and 7 are
precautionary against retired or rotated endpoints, not active cuts.

## The `lcprd1` / list-swap situation

`lcprd1.samsungcloudsolution.net` (34.160.212.185) is the Smart Hub
app/content CDN — 57,328 queries in the window, the top Samsung domain for the
TV. Community lists disagree about it:

- **Perflyst SmartTV.txt** deliberately comments out `lcprd1` *and* the
  `otnprd*` firmware hosts.
- **The wassname gist** blocks them.

On the tested box `lcprd1` has therefore been blocked by the wassname adlist
since ~Oct 2026 — pre-existing, with no observed breakage — and remains a
keep-list candidate if app download/install or the Smart Hub connectivity test
ever breaks: allow BOTH `lcprd1` and `lcprd2` (gist exact entries, lines
31/32). Two rules of thumb:

- **Never zone-allow `samsungcloudsolution.net`.** The `otnprd*` firmware and
  security-update hosts live in the same zone; the cut must stay per-host
  (`otn[a-z0-9-]*`), which is why the regex deny row above is shaped that way.
- **Swapping or refreshing adlists can flip `lcprd1` between blocked and
  allowed** without any change to your own regex rows. When app-store symptoms
  appear, check the adlist contents, not only your deny list.
- **Pi-hole exact entries do not cascade to subdomains.** The wassname gist
  also exact-lists `lcprd2.samsungcloudsolution.net` and the apex zones
  `samsungcloudsolution.com` / `.net`; an apex entry does not block
  `cdn.samsungcloudsolution.com`. Zone-level coverage is therefore only
  available from regex rows — the per-host regex above is the mechanism that
  actually covers the whole `otnprd*` family.
- **Blocked by adlist exact entries, pre-existing (not this repo's rows):**
  `oempprd.samsungcloudsolution.com` — exact-listed by both wassname (line 41)
  and Perflyst (line 424); its 406 window queries were gravity blocks and
  live resolve is NXDOMAIN (verified 2026-12-06). Keep it blocked unless OEM
  provisioning misbehaves.

## Observed but deliberately unblocked

Role not confirmed as firmware OTA, so left alone pending evidence:

| Host | Upstream IP (2026-12-06) | Queries | Note |
| --- | --- | --- | --- |
| `empdownprd.samsungcloudsolution.com` | 18.160.67.52 | 200 | CloudFront; name suggests downloads, no firmware evidence |
| `api.sesupdate.com`, `gpms.sesupdate.com`, `cdn-api.sesupdate.com` | 3.170.73.73 | 86 combined | "SES update"; role unconfirmed |
| `kms.sec.samsung.net` | — | on-device refs | signing/DRM KMS (`glibc_post_upgrade`, `ldconfig`); blocking risks playback |

## TV-side counterpart

The DNS layer only sees traffic the TV sends to the resolver. On the tested
TV, `tv-ota-block.service` re-asserts every 60 s (idempotent `iptables -C`;
10 rules verified active, RAM-only, rewritten per root arm):

```text
OUTPUT ! -d <LAN_SUBNET> -p udp --dport 53 -j DROP
OUTPUT ! -d <LAN_SUBNET> -p tcp --dport 53 -j DROP
OUTPUT -p tcp --dport 853 -j DROP
OUTPUT -p tcp --dport 443 -d 8.8.8.8    -j DROP   (and tcp/udp to 8.8.4.4,
OUTPUT -p udp --dport 443 -d <same set> -j DROP    1.1.1.1, 1.0.0.1, 9.9.9.9)
```

That kills the observed `8.8.8.8:53` bypass. See [REPRO.md](REPRO.md) for the
pattern and its honest boundaries.

## Layering summary

1. Resolver regex deny list (this page) — durable on the Pi/DNS box.
2. TV-side iptables bypass-kill — makes layer 1 see everything.
3. TV UI auto-update toggle (buxton `db/menu/support/softwareupdate/autoupdate`,
   daemon-cached — flip via the TV UI only) + SmartThings auto-update if paired.
4. The UEP state-word flip ([STATE-WORD.md](STATE-WORD.md)) is orthogonal:
   exec wall, not DNS.

## Verification

- Blocked hosts resolve NXDOMAIN through the resolver. Keep-list hosts resolve
  normally — with one exception: `lcprd1`, which the wassname adlist blocks on
  the tested box (pre-existing since ~Oct 15, TV working). If the app store
  ever breaks, allow BOTH `lcprd1` and `lcprd2` (gist exact entries, lines
  31/32); never zone-allow `.samsungcloudsolution.net`.
- Gravity state query (Pi-hole v6):
  `sqlite3 /etc/pihole/gravity.db "select id, domain, type, enabled from domainlist"`.
- Block-source attribution: live resolve + adlist-cache grep, not
  `query_storage.status` (see Mining method).
- Regex rows verified independently of any adlist: probe hostnames present in
  no list (e.g. `otnprd99.…`, `otnfoo.…`) return NXDOMAIN through the
  resolver while an unrelated domain (e.g. wikipedia) still resolves — the
  regex row does the blocking, not the community list.

## Provenance

Mined by the companion session of this project on 2026-12-06 from the live
Pi-hole query log, an on-device firmware grep, community cross-checks, adlist
cache greps and live resolve tests; canonical working copy kept beside the
device-analysis notes (`samsung-tv-root-elevation/pihole-ota-dns.md`, local,
not shipped here). Query counts quoted above are from the 2026-10-15 →
2026-12-06 window on the tested TV.

## LG webOS: a different failure mode

The Samsung method above assumes the TV resolves through your DNS server. An
LG webOS TV on a direct link to a research PC breaks that assumption twice
over, and the defences have to move on-device.

### Topology first

A webOS TV wired straight to a PC's motherboard port has **no LAN address**:
it self-assigns a link-local auto-IP (`169.254.x.x`, re-rolled on every wake
and reboot) and its routing table carries only the link route — no default
route at all. Its resolver is a local stub (`resolv.conf` = `::1` +
`127.0.0.1`, "Generated by Connection Manager"). Consequences:

- Pi-hole query mining for such a TV is structurally impossible; absence of
  update queries in the log proves nothing about the TV's intent.
- DNS-layer blocking cannot reach it while it stays off-LAN.
- OTA therefore fails today for lack of a route — the block below is what
  keeps it failing when the TV later gains internet (router Wi-Fi, LAN
  cable, PC sharing).

### Firmware-grounded endpoints

Unlike the Samsung update binaries, this webOS updater **does** carry its
endpoints in strings (`/usr/sbin/update`, kernel 5.4.96-223.29.1):
`http://156.147.69.32` (hardcoded IP fallback), `http://nsu.lge.com`,
`http://su.lge.com/`, `https://su-ssl.lge.com/`, and the `snu`/`snu-dev`
check endpoints (`/CheckSWAutoUpdate.laf`, `/CheckSWManualUpdate.laf`,
`/DownLoadFeedback.laf`, `/DownloadResult.laf`, `/SWDownloadStartLog.laf`,
`/SWDownloadEndLog.laf`). Community-sourced additions kept but not seen in
this firmware: `rone-tv-*`/`rone-*.lge.com`, bare IPs `165.244.62.249`,
`165.244.99.174`, `54.186.247.229:443`, DoT on 853.

### Layered defence actually applied

1. **DNS layer (for any TV that does use Pi-hole):** exact deny on
   `snu.lge.com nsu.lge.com su.lge.com su-ssl.lge.com su-dev.lge.com
   snu-dev.lge.com lgtvonline.lge.com rdx2.lgtvsdp.com security.lgtvsdp.com
   smartshare.lgtvsdp.com` plus regex `rone[a-z0-9-]*\.lge\.com$`. Verify
   with `nslookup <host> 127.0.0.1` (expect 0.0.0.0/::) or `pihole -q`;
   `getent` lies, because a blocked answer (0.0.0.0) still "resolves".
2. **On-device hosts override:** rootfs is read-only squashfs, so the
   override file lives in `/tmp` and is bind-mounted over `/etc/hosts`,
   sinking every domain endpoint to `127.0.0.1`.
3. **Bare-IP fallbacks:** this kernel ships no `ip_tables` module, so the
   Samsung iptables chain is impossible here; `ip route add blackhole` for
   each hardcoded IP substitutes for the IP-level rules.
4. **Boot persistence:** the re-apply script lives in the writable developer
   partition (`/media/developer/apps/usr/palm/services/com.local.otablock/`)
   and is hooked from the Homebrew Channel service `startup.sh` — the same
   boot mechanism that persists the root shell. One-shot at boot; a staged
   60 s re-assert loop (same pattern as the Samsung `tv-ota-block` unit)
   covers runtime wipes, because a network event can recreate the tmpfs
   `/etc/hosts` and flush the routing table without a reboot. On the tested
   unit the hook's boot-time firing is UNVERIFIED: after a cold boot the
   webOS NIC stays napped until an app wakes it, which blocked the
   verification line; the unit in question never reaches the internet, so
   the unverified state is acceptable there but should be re-proven on any
   unit that can.

### Caveats

- The updater daemon (`update`, launched by `ls-hubd` as a luna service)
  keeps running; the block starves it of names and routes, it is not killed.
- DoT (853) egress is not blocked on-device here (no packet filtering
  available); a firmware that resolved through DoH would sidestep layer 1.
  The local-stub resolver in observed firmware does not, so this is theoretical.
- Link-local addresses change on every wake: re-discover the TV's SSAP
  endpoint after any power cycle (sweep `169.254.0.0/16:3001`, or read the
  IP from the TV's network status screen).