# samsung-tv-uep-bypass

Findings and a working proof of concept for disabling **UEP (Unauthorized
Execution Prevention)** on Samsung Tizen TVs — the kernel feature that refuses
to `execve` unsigned native binaries even for root — and for the physical-memory
exploit that makes the flip possible.

Tested end-to-end on a **Samsung QN85C (2023 C-series, Tizen 7.0, kernel 5.4.77
armv7l)**. Other models are enumerated with honest status labels in
[docs/MODELS.md](docs/MODELS.md); nothing there is claimed as tested unless it
was.

## The chain, in one picture

```mermaid
flowchart LR
  A["dev mode + sdb foothold<br/>SVE-2025-50109"] --> B["uid 0 agent<br/>upstream archive-root"]
  B --> C["exec wall observed<br/>fresh binaries EPERM"]
  C --> D["signed dotnet loads<br/>managed assembly<br/>no execve crossed"]
  D --> E["/dev/sdp_pqe_fdet mmap<br/>unvalidated pfn = phys R/W"]
  E --> F["self-anchor on UEP<br/>config neighborhood"]
  F --> G["compare-before-write<br/>state word 1 to 0"]
  G --> H["verified: read-back,<br/>exec wall lifted, health"]
```

Full write-ups:

| doc | contents |
| --- | --- |
| [docs/CHAIN.md](docs/CHAIN.md) | the end-to-end exploit chain |
| [docs/FDET-PRIMITIVE.md](docs/FDET-PRIMITIVE.md) | the `/dev/sdp_pqe_fdet` physical R/W primitive |
| [docs/STATE-WORD.md](docs/STATE-WORD.md) | locating and deriving the UEP state word |
| [docs/EXEC-WALL.md](docs/EXEC-WALL.md) | the EPERM wall: observations and what lifted it |
| [docs/REPRO.md](docs/REPRO.md) | step-by-step reproduction on a live TV |
| [docs/MODELS.md](docs/MODELS.md) | model coverage matrix with tested/reported/likely labels |
| [docs/OTA-DNS-BLOCKLIST.md](docs/OTA-DNS-BLOCKLIST.md) | keeping a rooted TV from updating: deny/keep DNS lists + the TV-side bypass-kill |

## PoC

[poc/UepFlip.cs](poc/UepFlip.cs) is a compact standalone implementation of the
primitive and the flip:

```sh
dotnet build -c Release                       # host; copy UepFlip.dll + the
                                              # runtimeconfig.json onto the TV
/usr/bin/dotnet UepFlip.dll anchors 20973710  # verify the neighborhood first
/usr/bin/dotnet UepFlip.dll read 20973700 24  # dump around the state word
/usr/bin/dotnet UepFlip.dll flip 2097371C 0x1 0x0   # disable UEP for this boot
```

The flip refuses to write unless the word already holds the expected value, so
a wrong address or a re-armed state fails safe.

## Important properties

- **The word is volatile; the disable does not have to be.** The kernel
  re-arms the state word to 1 at every boot, so a bare flip is a one-shot. On
  the tested TV a boot-time loop (systemd unit `tv-uep-flip.service`, 300 s,
  script under `/opt/etc`) re-applies the flip after each boot — verified
  across a real reboot (docs/REPRO.md, persistence step).
- **No flash touched.** Nothing on eMMC is modified; the bootloader and UEP
  module are unpatched, so an OTA update reverts to stock behavior with no
  trace left behind.
- **The root foothold is upstream work.** The uid-0 agent comes from
  [chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root)
  (SVE-2025-50109 archive-root route). This repo's contribution is the FDET
  primitive analysis, the state-word derivation procedure, the live
  verification, and the exec-wall resolution.
- The command channel used during testing was
  [lvndry/tizen-tap](https://github.com/lvndry/tizen-tap); any PIN-gated root
  exec channel works.

Raw evidence from the tested run lives in
[evidence/live-read-2026-12-05.txt](evidence/live-read-2026-12-05.txt).

## Safety notes

- Derive the state word per kernel image; never reuse a published address
  without passing the `anchors` self-check.
- Keep a way back in: the restore write (`flip <phys> 0x0 0x1`) and a reboot
  both return the TV to stock.
- Defer OTA updates while rooted; a firmware update can remove the foothold
  prerequisites.

## License

MIT — see [LICENSE](LICENSE).

## Credits and prior work

- [lvndry/tizen-tap](https://github.com/lvndry/tizen-tap) — the command
  channel (PIN-gated root exec and status endpoint) that carried every test
  command behind this repo; the TAP service's `uepflip` and `ota-block`
  modules supplied the persistence pattern documented in
  [docs/REPRO.md](docs/REPRO.md).
- [chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root)
  — the preceding work the steps were derived from: the SVE-2025-50109
  foothold, the archive-root route, the signed-dotnet payload pattern, the
  QN90B/QN90F reproduction notes, and the compatibility matrix that
  [docs/MODELS.md](docs/MODELS.md) extends.
- Community reports and research cited in
  [docs/MODELS.md](docs/MODELS.md) (Bishop Fox, geckods, Vetro, MDPI, SamyGO).

## Disclaimer

Research and educational material, provided as-is. Everything documented here
touches hardware you own: physical-memory edits, root injection and
update-blocking can leave a TV unbootable or unusable. **You are responsible
for anything you choose to do with your own hardware** — the authors and
contributors accept no responsibility for damage, bricking, warranty loss or
data loss.