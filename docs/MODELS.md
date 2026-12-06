# Model coverage

This page inventories which Samsung Tizen TV models and firmware families the
UEP-bypass chain in this repository is demonstrated, reported, or merely
candidate on. The chain documented here is:

1. root foothold via the `SVE-2025-50109` SDB package-name injection
   (the archive-root route published in
   [chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root));
2. uid 0 on the TV;
3. arbitrary physical-memory read/write through the world-rw
   `/dev/sdp_pqe_fdet` mmap primitive (or, on the Mali-G510 platform, the
   `CVE-2025-0072` USER_IO use-after-free route);
4. a compare-before-write flip of the kernel UEP state word (1 = armed,
   0 = disabled), verified by anchor match and readback.

Root access and UEP disable are separate results; a row that proves root does
not prove UEP bypass. Model-year letters follow Samsung's convention
(T = 2020, A = 2021, B = 2022, C = 2023, D = 2024, F = 2025, H = 2026, see
[the model-number guide](https://tv-test.com/samsung-tv-model-numbers));
Tizen versions per model year follow
[Samsung's own specifications](https://developer.samsung.com/smarttv/develop/specifications/general-specifications.html)
and the [year-by-year table](https://en.tab-tv.com/samsung-tv-operating-system-by-year/).
Firmware prefixes per model year are from the
[Samsung TV bounty security-updates page](https://samsungtvbounty.com/securityUpdates)
(2015-2024 groupings; a [SamyGO community list](https://forum.samygo.tv/viewtopic.php?t=14323)
is a secondary cross-check) plus the prefix families observed in the upstream
compatibility matrix and downstream reports cited below. TVs are referenced by
model code; the development host is always `<TV_IP>`.

## Status legend

| Status | Meaning |
| --- | --- |
| TESTED-HERE | This repository's author ran the full chain on the exact model and firmware shown. QN85C only. |
| OWNER-TESTED-UPSTREAM | The samsung-tv-root owner ran the route on his own TV, with device evidence in the upstream reproduction notes. |
| REPORTED-COMMUNITY | A third-party owner supplied a result; reports vary in detail (stock release vs adapted host, exact build vs family). The UEP column says whether that report carries any UEP evidence. |
| LIKELY-UNTESTED | Firmware-family or platform evidence only, with the reasoning stated in the notes. Never a claim that the chain was run on the model. Includes unresolved compatibility questions with no result. |
| BLOCKED | A named prerequisite failure on the exact TV: no `/usr/bin/dotnet`, the `SVE-2025-50109` foothold refused, no reachable SDB path, or no FDET-node evidence. |

## Coverage matrix

Prefix-family reading: `T-PTM*` covers 2022-2024 platforms (Tizen 6.5/7.0/8.0,
32-bit ARM "Pontus" kernels); `T-NKM*`/`T-NKL*` cover 2020-2023 platforms
(Tizen 5.5-7.0); `T-KSU2E*` spans 2021-2024 entry-level sets (Samsung reuses
the platform code across years, so AU7000-era and DU7100-era sets share it);
`T-RSMF*`/`T-PTMF*`/`T-RSLF*` are 2025 platforms (Tizen 9); `T-X22U*`,
`T-PTMH*`, `T-RSMH*`, `T-KSU2EH*` appear on Tizen 10 builds (2026 and upgraded
sets). The 2025/2026 prefix assignments below come from the observed
firmware strings in the cited reports, not from the bounty page, whose TV
groupings currently stop at 2024.

| Family / example models | Firmware prefix | Tizen | SoC / arch hints | Community root route | UEP evidence | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| QN85C - `QN85QN85CDFXZA` (this repo's test device) | T-PTMC (T-PTMCDEUC family) | 7.0 | PontusM, kernel 5.4.77 armv7l, eMMC; `/dev/sdp_pqe_fdet` world-rw (0666) from `sdp_pqe_dp.ko` | SVE-2025-50109 foothold, signed `/usr/bin/dotnet` host, FDET mmap physical R/W | State word VA `0xC097371C` = physical `0x2097371C` verified live; all seven neighborhood anchors matched; compare-before-write 1->0 flip with readback; exec wall lifted in the same operation; the word re-arms at reboot but the tested device's boot-time re-arm loop re-applies the flip (reboot-verified) | TESTED-HERE | The only full-chain device in this repo. FDET module supplies only the R/W primitive; the state word lives in the kernel. Restore to armed: reverse guarded write (`0x1` expected, `0x0` written) at the same physical address. |
| QN90B - `QN55QN90BAFXZA` | T-PTMAKUC-1602.3 | 6.5 | PontusM, kernel 5.4.77 armv7l; same FDET surface | FDET physical-memory route; archive-launcher route also tested | State word physical `0x208c26c4`; payload requires the surrounding state to match; compare-before-write 1->0 verified; volatile | OWNER-TESTED-UPSTREAM | Upstream [QN90B reproduction note](https://github.com/chris-ritsen/samsung-tv-root). The fixed UEP address is restricted to the exact tested build. A newer-build QN90B (`T-PTMAKUC-REL-202602250225`) has a reported archive-root only; FDET and UEP untested on that build. |
| QN90F - `QN75QN90FAFXZA` | T-RSMFAKUC-0090-1203.0 | 9.0 | AArch64 kernel 5.4.261, Mali-G510 r48p0, 32-bit ARM userspace | Mali `CVE-2025-0072` USER_IO UAF route; archive-launcher route also tested | State word physical `0x20b58030`; surrounding kernel state checked; 1->0 transition verified; volatile. Direct ELF exec and anonymous `fexecve` were rejected while UEP was armed; the signed dotnet host loads managed assemblies | OWNER-TESTED-UPSTREAM | Upstream [QN90F reproduction note](https://github.com/chris-ritsen/samsung-tv-root). |
| QN90F regional - `QA55QN90FAUXEG` | T-RSMFUABC-0090-1301.0 | 9.0 | same platform as above | Mali route via public v0.0.3 | Authenticated root plus volatile UEP disable on this build | REPORTED-COMMUNITY | Independent public-release validation documented in the upstream QN90F reproduction note; the TV UI misspelled the family `RSMFUBAC`. Strongest community-tier UEP result: a second exact build with a verified flip. |
| S95B - `QE55S95BATXXH` | T-PTMDEUC-1720.7 | 6.5 | PTM family | FDET physical-memory route (adapted: payloads built for .NET Core 3.1, staged injections) | Owner reports a volatile UEP disable; no state-word address published | REPORTED-COMMUNITY | [Upstream PR #21](https://github.com/chris-ritsen/samsung-tv-root/pull/21). This firmware discards direct injections of 487 bytes and above, so the adapted host was required. |
| S95F (2025 flagship) | not given in report; 2025 flagship family adjacent to T-RSMF | 9 (2025) | not stated | Archive-root route works on this TV | UEP observed armed: it blocks the QN90F SWU-key method | REPORTED-COMMUNITY | [Upstream issue #28](https://github.com/chris-ritsen/samsung-tv-root/issues/28). UEP-presence evidence for the 2025 flagship family; no state word derived for this build. |
| Q60B / Q67B - `QN55Q60BAFXZC`, `QE65Q60BAUXXN`, `GQ50Q60BAUXZG`, `QE43Q67BAUXXH` | T-NKLBAKUC / T-NKLBDEUC (1720.x) | 6.5 | not stated in reports | Archive-launcher route; one owner later added boot-time self-root in an untethered fork | none (UEP untested on every reported build) | REPORTED-COMMUNITY | One Q60B owner supplied a UID-0 proof and a runtime-detection fix; the boot agent is downstream fork software, not release behavior. Vetro reports root lost on 1722.0/1722.1 firmware ([Vetro issue #223](https://github.com/andrearicci93/vetro/issues/223)); a QN90B on 1722.1 could not reconnect under Vetro 0.7.3. |
| Q60C - `QE55Q60CAUXRU` | T-NKLCEUC-0080-2032.1 | 7.0 (2023 C generation, per year mapping) | not stated | Archive-launcher route, unmodified v0.0.12 | none (UEP untested) | REPORTED-COMMUNITY | Authenticated UID 0 and command execution; Windows x86-64 host, automatic runtime 6.0. |
| AU9072 / Q64A / Q60A - `UE50AU9072UXXH`, `QE65Q64AAUXXN`, `QE43Q60AAUXZT` | T-NKLA*EUC (2301.x / 2310.0) | 6.0 | not stated | Archive-launcher route | none; the Q64A report's persistence, UEP and package-signature changes are the owner's own, not release behavior | REPORTED-COMMUNITY | AU9072 needed a .NET 3.1 runtime-path fallback; Q60A was an unmodified v0.0.12 test; the Q64A release version is not given. |
| Q80A / QN90A / QN95A / QN85A / Frame 2021 - `QE50Q80AATXZT`, `QN85QN90AAFXZA`, `QE65QN95AATXXU`, `QA85QN85AAUXZN`, `QE55LS03AAUXXN` | T-NKM2* (2301.x / 2310.0) | 6.0 | not stated | Archive-launcher route (Vetro integration, Couchroot record, unmodified v0.0.12, diagnostic launch script) | none (the QN90A v0.0.12 report states UEP untested; the QN95A UEP tools are downstream additions) | REPORTED-COMMUNITY | 2021 premium/Frame family. The QN85A report's SNAT forced a separate challenge for the UID-0 check. |
| AU7000 / AU7100 / DU7100 / DU7700 - `UA43AU7000KXXD`, `UE55AU7100KXXU`, `UE43DU7100KXXU`, `UA85DU7700WXXY` | T-KSU2E* (2301.x-2310.0; 2130.0 on DU units) | 6.0 (2021 AU generation); 2130.x-generation firmware on 2024 DU units (DU7100 is a 2024 model; Vetro lists DU7700 under Tizen 9) | not stated | Archive-launcher route; AU7000 and DU7700 were unmodified v0.0.11/v0.0.12 tests | none (UEP untested) | REPORTED-COMMUNITY | The T-KSU2E prefix spans 2021-2024 per the bounty page's year groupings, so family membership does not fix the Tizen version; use the exact firmware string. |
| S90C / Serif 2022 / Frame 2024 / S90D / QN85D / QN90D-fork - `QE77S90CATXXN`, `QE50LS01BAUXXH`, `QN43LS03DAFXZA`, `QN55S90DAFXZA`, `QN55QN85DBGXZD`, `QN50QN90DAFXZA` | T-PTMCDEUC / T-PTMDEUC / T-PTMD*UABC (2000.x / 1720.7 / 2130.0) | 7.0 (S90C, Serif); 8.0-generation firmware on 2024 D units | PTM family | Archive-launcher route (adapted wrapper for S90C; unmodified v0.0.12 for Serif; downstream integrations for the rest) | none (the Serif report states FDET and UEP untested) | REPORTED-COMMUNITY | The QN90D fork's HDMI-wake doc describes an archive-root-assisted install on `T-PTMDAKUC-0090-2130.0` without a separate UID-0 proof. Vetro lists S95C, Q65D, QN90D, DU7000, DU7179, DU8100 as root-working on Tizen 7/8. |
| S95C - `QN65S95CAFXZA` | T-PTMCAKUC-0080 | 8.0 (a 2023 model running an 8.0 build) | PTM family | `hyperuart_vddebugmenu` / `BypassListMenu` SDB conversion chain (a different route, not this repo's archive route) | UEP observed armed on this platform: `sh <file>` is refused for an unsigned script because the interpreter opens the file; the route avoids it with `bash -c` | REPORTED-COMMUNITY | [geckods/samsung-tizen-root](https://github.com/geckods/samsung-tizen-root): live uid-0 evidence on this exact build (2026-09-12). Adds UEP-presence evidence for the T-PTM family on an 8.0 build. |
| S90F - `QN48S90FAEXZA`; other S90F/QN90F variants | T-RSMFAKUC-0090 (1301.0 candidates); T-RSMF* (1131.0 / 1296.8 / 1301.0 candidates) | 9.0 | 2025 flagship family; Mali-G510 proven on QN90F only | Archive-launcher route (unmodified v0.0.12 for S90F) | none (the S90F report states no Mali or UEP qualification) | REPORTED-COMMUNITY | The exact S90F report does not qualify other variants, and the QN90F Mali chain is not proven on them. Candidate rows for other `T-RSMF*` builds: SDB and archive-launcher prerequisites found in inspected images, but Mali exploitability and live preflight unverified. |
| S85F - `QA77S85FAEXXY`; Frame 2025 - `TQ55LS03FAUXXC` | T-PTMFUABC / T-PTMFDEUC (1301.0) | 9.0 | 2025 mid-range | Archive-launcher route, unmodified v0.0.12 (S85F: five same-boot sessions; Frame 2025: repeated after a power cycle) | none (both reports state UEP untested) | REPORTED-COMMUNITY | The S85F fifth session used a wrapper around the release; the Frame 2025 host watchdog and telemetry changes are the owner's own. |
| Q7F3A / QEF1 / QEF1A - `TQ43Q7F3AUXXC`, `QN55QEF1AFXZX`, `QA55QEF1AULXL` | T-RSLF* (T-RSLFDEUC-0090 / T-RSLFAKUC-0090-1300.9 / T-RSLFUABC-0090-REL) | 9 (Vetro lists Q7F under Tizen 9; the reports do not state the Tizen version; Q7F/QEF1 are 2025 QLED lines) | not stated | Archive-launcher route (adapted hosts; the QEF1A record uses an adapted wrapper with published evidence) | none (UEP untested) | REPORTED-COMMUNITY | QEF1 = 2025 QLED per Samsung's own listings. On one QEF1 the stock Windows `sdb.exe` showed the same `closed` output while a direct SDB connection ran the injection, so a refusal seen only through the Windows client is weaker evidence. |
| DU6900 - `UN50DU6900FXZA` | not given; Tizen 9.0.0, Linux 5.4.249 | 9.0 | not stated | Archive-launcher route, v0.0.12 Windows host | none (UEP untested) | REPORTED-COMMUNITY | A Windows Firewall Block rule stopped the first callback; a later exit 255 from the archive launcher is unexplained. |
| U8000F - `UN50U8000FFXZA` | T-X22UDFAKUC-0090-REL | 9 (32-bit ARM per the report) | X22U platform; the QN90F Mali route does not apply | Archive-launcher route, then a fork's boot agent | none | REPORTED-COMMUNITY | [Upstream PR #42](https://github.com/chris-ritsen/samsung-tv-root/pull/42). A different U8000 unit in an earlier issue (#24) is a compatibility question only and does not establish a result for it. |
| Odyssey G6 monitor - `LS27BG652EUXEN` | T-PTMLWWC-1720.7 | not stated (1720.x-generation firmware) | Tizen-based gaming monitor | Archive-launcher route, unmodified v0.0.12 | none | REPORTED-COMMUNITY | Monitor firmware shares the PTM-generation platform code; treat monitor and TV results as separate families. Vetro separately lists an Odyssey OLED G8 under Tizen 6.5. |
| QN90B regional - `T-PTMUABC-REL-202602250226` | T-PTMUABC | not given | PTM family | model preflight | none; FDET route not run on this TV | LIKELY-UNTESTED | Rejected by the v0.0.12 model preflight (build prefix and Tizen-release spelling); the preflight now treats regional `T-PTM` builds as compatible-untested. Reasoning for the status: platform compatibility only; no FDET or root result on this build. |
| Other QN90B variants on T-PTMAKUC-1602.3 | T-PTMAKUC | 6.5 | same FDET surface | FDET route | the identical vulnerable handler is present in the decrypted update | LIKELY-UNTESTED | Firmware code is strong evidence, but no other size/region was root-tested. |
| QN80F / Frame 2025 - T-PTMFAKUC-0090 | T-PTMFAKUC (1131.0 / 1301.0) | 9 | 2025 platform | SDB plus archive-launcher route | none | LIKELY-UNTESTED | Static candidate: files and the SDB pattern found offline; no live root result and no proven Mali route. |
| QN80H / Frame 2026 - T-PTMHAKUC-0100 | T-PTMHAKUC (1204.6) | 10 | Tizen 10 platform | SDB plus archive-launcher route | none | LIKELY-UNTESTED | Tizen 10 image inspected offline; no retail root test. The M75H refusal below suggests the package-name foothold is patched on Tizen 10, so this candidate may need the `vddebugmenu` route instead (see the Tizen 10 rows). |
| Tizen 10 sets: M73H - `TU65M73HAUXXC`; U8000H - `UN43U8000HFXZA`; Frame Pro 2026 - `QN65LS03HWFXZA` | T-X22UDHDEUC-0100-1245.5 / T-KSU2EHAKUC-0100-1242.0 / T-RSMHAKUC-0100-1247.5 | 10 | 2026 and upgraded sets | `hyperuart_vddebugmenu` root path (not this repo's chain); Vetro 0.7.1 root-connected test builds on 2103.1 variants (QE65S85F, Q70F, U8000F, QN900F) | no UEP evidence; the geckods route explicitly does not address UEP and unsigned native launches may still be refused | REPORTED-COMMUNITY | [geckods evidence table](https://github.com/geckods/samsung-tizen-root): M73H and U8000H are live independent uid-0 reports; Frame Pro 2026 is a community report without uid-0 evidence; `T-PTMHDEUC-0100` is static-only. These rows are root coverage by a different route, not UEP-bypass coverage. |
| M75H - `UN50M75HAGXZD` | not given; SDB daemon `3.8.12_TV_REL` | 10 | Tizen 10 | none - the foothold is refused | n/a | BLOCKED | The daemon rejects backtick and `$` characters in the package name ([issue #7](https://github.com/chris-ritsen/samsung-tv-root/issues/7)). Consistent with [Bishop Fox scoping SVE-2025-50109 to Tizen 9.0 and earlier](https://bishopfox.com/blog/samsung-tizen-os-version-through-9-0) (demonstrated on 5.5, 7.0, 8.0, 9.0), but that is an exact-build result, not a claim about every Tizen 10 TV. |
| NU7100 - `UA49NU7100`; Q60R - `QE55Q60RATXXC` | T-KTM2LUABC-1360.0 / not given (daemon `3.7.1_TV_REL`) | 4.0 (2018) / 5.0 (2019) | not stated | none - the foothold is refused on both exact TVs | n/a | BLOCKED | [Issue #33](https://github.com/chris-ritsen/samsung-tv-root/issues/33), [issue #22](https://github.com/chris-ritsen/samsung-tv-root/issues/22). Injected requests return `closed` within a fraction of a second. |
| Q70T - `T-NKMAKUC-2743.0`; TU8070; NKL on Tizen 5.5 | T-NKM*, T-NKL* (Tizen 5.5 generation) | 5.5 | not stated | none via this chain: `/usr/bin/dotnet` is missing, so the managed-payload host cannot run | n/a | BLOCKED | [Issue #13](https://github.com/chris-ritsen/samsung-tv-root/issues/13), [#37](https://github.com/chris-ritsen/samsung-tv-root/issues/37), [#38](https://github.com/chris-ritsen/samsung-tv-root/issues/38). The Q70T owner's root came from a separate USB kernel exploit. Bishop Fox demonstrated the same injection class on a Tizen 5.5 set (UN43TU700DFXZA), so the foothold is not the failure point; the missing signed .NET host is. Vetro lists Tizen 5.5 (TU7090, T4300) as root-not-available. |
| TU7092 - `UE55TU7092UXXH` | T-KTSU2DEUC-2743.0 | 5.5 | 2020 platform | patched [tizenpwn](https://github.com/rackrot/tizenpwn) over a remote PC/CIFS share, then a boot hook - not a route in this repository | none | BLOCKED | No `/usr/bin/dotnet`, so the archive-launcher route does not run ([PR #49](https://github.com/chris-ritsen/samsung-tv-root/pull/49)); an earlier report (#40) left the capability-check failure undiagnosed (absent executable vs missing capabilities unresolved). |
| M70D monitor | not given | not given | monitor | none - Developer Mode is on but TCP 26101 refuses connections | n/a | BLOCKED | [Issue #4](https://github.com/chris-ritsen/samsung-tv-root/issues/4). No route can start without the SDB path. |
| NU8000 | T-KTM2AKUC-1355.1 | 4.0 | not stated | offline firmware assessment only | n/a | LIKELY-UNTESTED | [Issues #25, #26](https://github.com/chris-ritsen/samsung-tv-root/issues/25): offline assessment of that firmware; no live result. |
| Open compatibility questions: U7005F (#43), CU8000 (#10), Freestyle (#51), U8000 exact unit of #24 | not given | not given | not stated | none reported | n/a | LIKELY-UNTESTED | Questions without a root result; nothing on these TVs establishes coverage either way. |
| AU7025 | not given | not given | not stated | downstream boot-agent fork | none | REPORTED-COMMUNITY | [Issue #50](https://github.com/chris-ritsen/samsung-tv-root/issues/50): root reported through the fork without giving the firmware. |
| Q90T | not given; 2020 flagship generation | 5.5 generation | not stated | the archive route failed on this TV; the owner's root came from a different USB-root adaptation | none | LIKELY-UNTESTED | [Issue #2 comment](https://github.com/chris-ritsen/samsung-tv-root/issues/2#issuecomment-6297686929). Neither result qualifies this chain. A related analysis also records a boot loop from a verifier-entry kernel patch attempted on a Q90T - a caution for state-word work (see the risk note below). |
| 2015-2017 Tizen families (T-HKM/T-JZM/T-KTM prefixes; J/K/M/Q6F-era sets) | T-HKM*, T-JZM*, T-KTM* | 2.3-3.0 | not stated | no evidence for this chain on these families | UEP present: an academic study tested and disabled UEP on a 2015 Tizen TV (J-series) by writing kernel memory through CVE-2015-1805 | LIKELY-UNTESTED | [MDPI, Applied Sciences 11(24):12031, 2021](https://www.mdpi.com/2076-3417/11/24/12031): UEP is part of the SFD filter driver and blocks unsigned binaries, libraries and kernel modules on Tizen TVs; the same 2021 study's bypass techniques predate modern footholds. Bishop Fox generalizes that "all Tizen OS versions that support SDB are likely to be affected" by the injection class, but no chain result exists for these families here. |
| 2019 Tizen 5.0 family beyond Q60R (e.g. Q80R) | T-KTSR*/T-KTM2* generation | 5.0 | not stated | Vetro reports one Q80R working with a personal port; not this chain | none | LIKELY-UNTESTED | [Vetro compatibility table](https://github.com/andrearicci93/vetro). The Q60R refusal above is the only exact-TV result for 2019 sets in the upstream matrix. |

## Known state-word addresses

The UEP state word is a single kernel word per image: 1 = armed, 0 = disabled.
The addresses do not transfer between images.

| Device | Physical address | Provenance |
| --- | --- | --- |
| QN85C (this repo) | `0x2097371C` (VA `0xC097371C`) | TESTED-HERE: live anchor match, compare-before-write 1->0, readback 0, exec-wall lift, restore command recorded |
| QN90B | `0x208c26c4` | OWNER-TESTED-UPSTREAM: surrounding state required to match; 1->0 compare-before-write verified; restricted to the exact tested build |
| QN90F | `0x20b58030` | OWNER-TESTED-UPSTREAM: surrounding kernel state checked; verified 1->0 transition; volatile |

Self-anchoring neighborhood recipe. The state word sits in a fixed-shape
validation neighborhood. On the QN85C image the neighborhood base is
`0xC0973710` (state word minus `0xC`), and the seven words are
`{0xC0826364, 0xC0826280, 0xC0862A4C, state, 0, 0x4E2, 0xA}`. The check to
run before trusting a derived address on any model:

- `[base + 0x00] == 0xC0826364` (the "uep" string VA),
- `[base + 0x04] == 0xC0826280` (the version string VA),
- `[base + 0x18] == 0xA`,
- state word = `base + 0xC`.

All seven words were read live through the FDET primitive on the QN85C before
any write. The anchor literals are image-specific (they are string/code VAs):
on a new image, re-derive the neighborhood from the carved kernel and confirm
the same seven-word shape with that image's own literals before writing. The
upstream QN90B and QN90F payloads enforce the same rule - they require the
surrounding state to match and perform the transition only after the check
passes.

Risk note: writing the wrong word can boot-loop. A related analysis records a
verifier-entry kernel patch boot-looping on a Q90T. The compare-before-write
guard plus the anchor check is the mitigation; the flip is volatile, so a
reboot restores the stock armed state.

## Deriving the address on a new model

The full disassembly procedure - the FDET fops layout and mmap handler, the
SFD/UEP function family, and the xref-scan details - lives in
[docs/STATE-WORD.md](STATE-WORD.md). In summary:

- Carve the kernel image for the exact build: decrypt and extract the update
  package (or work from a full eMMC/rootfs dump), and locate the kernel blob
  (on the QN85C it was carved from the p6 slot-B uImage).
- Find the SFD/UEP code region through the `SfdUep*` name blob and log strings
  ("UEP has been disabled", "Verification correct", "file %s is not signed");
  the family's only RSA check is `SfdUepVerifyFileSignature`.
- Scan for the movw/movt pair that builds the state-word VA (e.g. `movw
  #0x3718` paired with `movt #0xC097` on the QN85C image); reject hits whose
  paired movt immediate differs. On the QN85C image the true references were
  confined to the UEP/SFD code region.
- Confirm the disable arbiter: the store that writes 0 after the verifier
  returns state 8, adjacent to Samsung's own "UEP has been disabled" log call.
- Record the validation neighborhood (the seven words around the state word)
  and its anchor literals for the live self-anchoring check above.
- Adjudicate the VA-to-physical displacement from the device tree and image
  headers: on ARM32 the linear-map coupling forces the image VA base to the
  lowest DT RAM bank plus `TEXT_OFFSET` (QN85C: bank `0x20000000`, offset
  `0x8000`, displacement `0xA0000000`); cross-check the DTB RAM-bank literals
  and the uImage load address, because a stale uImage load field can mislead.
- Convert to physical, then verify read-only through the FDET primitive on
  the live TV before any write: read the neighborhood, require the anchors to
  match, and require the state word to read 1.
- Flip with compare-before-write (expected 1, write 0), read back, and confirm
  the exec wall lifts (a fresh unsigned binary that was EPERM now executes).
  Restore to armed with the reverse guarded write (expected 0, write 1).
- Keep every step off-device until the live read-only check passes; the
  boot chain itself is Samsung-signed, so nothing here modifies flash.

## What would qualify a new model as tested

A new model earns a TESTED-HERE row only with the same evidence standard this
repo applied to the QN85C: the exact model code and exact firmware build
string (not a family or a displayed version); an authenticated uid-0 readback
obtained through the chain and captured from the TV; the neighborhood anchor
match read live before the write; a compare-before-write flip whose expected
value was enforced and whose readback is 0; and exec-wall lift evidence - an
unsigned binary that failed with EPERM before the flip executes after it, with
service health confirmed afterwards. The restore path (reverse guarded write,
readback 1) should be recorded as well, along with the volatility note that
the TV re-arms UEP at reboot. Results that stop at root, at a family
membership, or at a host-side assertion do not qualify; they belong in the
REPORTED-COMMUNITY or LIKELY-UNTESTED tiers above. This mirrors the upstream
compatibility rule: record the exact model, firmware/build, route, release or
local changes, and an authenticated UID-0 readback - and treat root acquisition
as a separate result from UEP bypass.

## Alternative chains observed in the wild

- [commit-regrets/samsung_tizen_tv_root](https://github.com/commit-regrets/samsung_tizen_tv_root)
  (2024 Neo QLED, Tizen 9, `T-PTMxxxx` 01400): browser RCE (CVE-2024-2887,
  Chromium 120 WasmGC) + V4L2 `/dev/video*` unvalidated-pfn physmap + kernel
  credential zeroing via an `init_task` walk + stock on-boot-app IL
  replacement with a per-boot payload and an unauthenticated TCP 31337 root
  channel. The V4L2 physmap is the same bug family as this repo's FDET
  primitive (and the older `/dev/ntksys` technique); their kernel facts
  (PHYS_OFFSET `0x20000000`, PAGE_OFFSET `0xC0000000`, 5.4.249 ARM32)
  independently cross-validate the `0xa0000000` displacement adjudication in
  [STATE-WORD.md](STATE-WORD.md). Two useful negatives for this matrix: on
  that build the SVE-2025-50109 package-name foothold never executes
  (whitelist-only shell), and a GPL-source `s_uepStatus` kill switch cleared
  in RAM (physical `0x20971954`, 1→0, readback 0) did **not** lift the exec
  wall — the shipped kernel differs from the released source. They never
  flipped the state word: unsigned exec stayed blocked even as root; their
  escape hatches are managed IL (invisible to UEP) and `cat <script> | sh`.
  Candidate foothold for the Tizen-10 rows above only subject to their
  browser gate (Chromium ~120 + WasmGC); not demonstrated on any Tizen-10 set.
- [levkropp/samsung-tv-root-untethered](https://github.com/levkropp/samsung-tv-root-untethered)
  — a fork of chris-ritsen/samsung-tv-root (it embeds that README and the
  same research notes) adding **untethered boot-root**: the stock vendor unit
  `AT-HUB.service` (`starter.target.wants`, no `User=` → uid 0) has its
  ExecStart script `/opt/etc/parseinfo.sh` replaced with a `#!/usr/bin/gawk -f`
  hook, because kernel UEP excludes `#!` scripts from its target types and the
  signed gawk is not linked against `libkUEPUser.so`; a `cat|bash` stdin runner
  follows, plus a token-gated sdb bridge that keeps the Developer Mode Host IP
  at 127.0.0.1 and a module system for debloat/telemetry kills. Proven across
  cold boots on QN55Q60BAFXZC / T-NKLBAKUC-1720.7 (Tizen 6.5.0 armv7l), root at
  ~10 s uptime, SMACK `System::Privileged`. **UEP stays armed**: the hook
  sidesteps the exec wall rather than lifting it (no state-word work) —
  contrast commit-regrets' failed bash-form `parseinfo.sh` replacement on
  Tizen 9, i.e. the script-form check is build- and form-dependent. Relevant
  as a persistence-carrier alternative to a per-arm service (no arm budget, no
  dev-mode dependency) and as a second UEP-armed execution route; not proven on
  Tizen-10 sets.

## References

- Upstream compatibility matrix and reproduction notes:
  [chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root)
  (`docs/user/COMPATIBILITY.md`, `docs/research-notes/QN90B_REPRODUCTION.md`,
  `docs/research-notes/QN90F_REPRODUCTION.md`).
- [Bishop Fox - Samsung Tizen OS through version 9.0](https://bishopfox.com/blog/samsung-tizen-os-version-through-9-0)
  (SVE-2025-50109 scope; demonstrated on Tizen 5.5, 7.0, 8.0, 9.0).
- [geckods/samsung-tizen-root](https://github.com/geckods/samsung-tizen-root)
  (Tizen 10 `vddebugmenu` route; S95C, M73H, U8000H, Frame Pro 2026 evidence
  labels).
- [Vetro compatibility table](https://github.com/andrearicci93/vetro)
  (Tizen 6-10 family reports; 1722.x regression; Tizen 10 root on 2103.1
  builds).
- [MDPI - Analysis of Tizen Security Model and Ways of Bypassing It on Smart
  TV Platform](https://www.mdpi.com/2076-3417/11/24/12031) (UEP/SFD/SMACK on
  Tizen TVs; 2015 J-series test device; kernel-memory UEP disable).
- [Samsung TV bounty - security updates](https://samsungtvbounty.com/securityUpdates)
  (firmware prefix groupings per model year, 2015-2024).
- [Samsung Developer - general specifications](https://developer.samsung.com/smarttv/develop/specifications/general-specifications.html)
  (Tizen version per model year).
- [Samsung TV OS versions by year](https://en.tab-tv.com/samsung-tv-operating-system-by-year/)
  (year-to-Tizen table; OS upgrades from 2023 on).
- [Samsung TV model numbers explained](https://tv-test.com/samsung-tv-model-numbers)
  (year-letter convention).
- [SamyGO 2024 firmware list](https://forum.samygo.tv/viewtopic.php?t=14323)
  (secondary community prefix cross-check).