# The chain

End-to-end description of the UEP-disable chain on Samsung Tizen TVs, as
executed and verified on a QN85C (Tizen 7.0, T-PTMC, kernel 5.4.77 armv7l).
Each stage is attributed: root acquisition is upstream work; the FDET
primitive analysis, state-word derivation, live verification, and exec-wall
resolution are this repo's contribution.

| Stage | Attribution |
| --- | --- |
| SVE-2025-50109 foothold, archive-root route, signed-dotnet payload pattern | upstream, [github.com/chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root) |
| FDET module analysis (physical R/W primitive) | this repo, [FDET-PRIMITIVE.md](FDET-PRIMITIVE.md) |
| UEP state-word derivation for this firmware image | this repo, [STATE-WORD.md](STATE-WORD.md) |
| Live compare-before-write flip and verification | this repo, [REPRO.md](REPRO.md) |
| Per-boot re-arm loop (reboot-verified persistence) | TAP service `uepflip` module; install steps in [REPRO.md](REPRO.md) |
| Exec-wall observations and resolution | this repo, [EXEC-WALL.md](EXEC-WALL.md) |

## Stages

1. **Foothold (upstream).** Developer mode is on and the host IP is in the
   dev-mode allow-list. Samsung's SDB daemon listens on TCP 26101 and accepts
   the internal `0 appinstall tpk <package-name>` request. Samsung's
   package-install path interpolates the attacker-controlled package filename
   into a shell command without safe quoting, so backtick command
   substitution inside the filename is evaluated. The decoded command opens a
   TCP callback: command execution as uid 901 (sdk) with the Tizen System
   SMACK label. This is SVE-2025-50109.

2. **Root (upstream).** The archive-root route escalates from the same SDB
   foothold through Samsung's capability-bearing archive launcher. The payload
   is a managed assembly executed as data under Samsung's signed runtime; the
   result is an authenticated root agent at uid 0. (The upstream QN90B/QN90F
   releases use model-specific kernel exploits for the same step; the
   archive-root route is the model-agnostic one used here.)

3. **Exec wall (observed here).** Even as uid 0, `execve` of a freshly created
   binary fails with EPERM. System binaries at their original paths exec fine,
   and dmesg carries no uep/sfd/smack denial. The denial follows fresh inodes,
   not paths. See [EXEC-WALL.md](EXEC-WALL.md).

4. **Payload under the wall (upstream pattern).** The bypass for the wall is
   not to cross it: a managed assembly is data handed to Samsung's signed
   `/usr/bin/dotnet`. UEP gates `execve` of ELF images; loading a managed
   assembly crosses no execve boundary, so the payload runs while UEP is
   still armed. The root agent and this repo's flip PoC both run this way.

5. **Physical R/W primitive (analysis here).** The payload opens
   `/dev/sdp_pqe_fdet` — mode 0666, world-rw — and calls ARM `mmap2` with an
   offset that encodes an arbitrary physical page. The handler passes
   `vm_pgoff` straight to `remap_pfn_range` with no validation, mapping that
   physical page into the process: unrestricted physical memory R/W.
   See [FDET-PRIMITIVE.md](FDET-PRIMITIVE.md).

6. **Anchor and flip (here).** Using the primitive, read the UEP neighborhood
   at physical `0x20973710` and confirm all seven anchor words, including the
   state word reading `1` (armed). Then a compare-before-write flip: write `0`
   to the state word at physical `0x2097371C` only if it currently reads `1`.
   This reproduces in RAM the transition Samsung's own SFD/UEP packet handler
   performs when it accepts an authorized device-specific UEP-disable
   certificate. See [STATE-WORD.md](STATE-WORD.md).

7. **Verification (here).** Independent read-back in a fresh process reads `0`
   with every anchor intact; the exec wall lifts (a fresh `/tmp` copy of a
   signed system binary execs at uid 0, `EXEC_RC=0`); the service health
   endpoint reports "Everything looks healthy." and root stays connected.
   Exact commands and the verbatim evidence block are in
   [REPRO.md](REPRO.md).

8. **Volatility and persistence.** Two facts, neither alone:
   - The *word* is volatile: the kernel re-arms it to `1` at every boot, and
     the root agent dies with the reboot. Without a re-arm mechanism the flip
     is a one-shot per boot.
   - On this device the *disable* is persistent: the sideloaded TAP service
     ("Tizen Tap Service", build 0.2.2+4d2f945.20261206T0240) re-acquires
     root automatically right after cold boot (archive-root injection chain),
     and on every successful arm its `uepflip` module installs and starts a
     boot-time re-arm loop that re-applies `1 -> 0` within one loop interval.
     The probe payload ships inside the service package and is diff-copied to
     the reboot-surviving `/opt/etc/tap`, so a reboot or a service
     self-update never loses it. Verified across a real soft reboot
     (2026-12-05/06): the post-reboot exec test printed
     `WALL_LIFTED_POST_REBOOT RC=0`.

   Honest boundary: a full firmware OTA re-arms the word to `1` at the next
   boot (kernel re-init); the loop re-disables it seconds after the arm, so
   the exposure window is boot-to-arm, not permanent. An OTA that also resets
   dev-mode/host IP or replaces the TAP service needs the bootstrap re-run —
   the only known route to full reassertion of control. Update-side blocking
   (the OTA-block service and DNS filtering; details in
   [REPRO.md](REPRO.md)) narrows the window but is not a guarantee. The
   restore command re-arms the word without a reboot, but while the loop is
   active it re-flips any armed word within one loop interval.

## Flow

```mermaid
flowchart TD
    A["Prerequisites: dev mode ON,<br/>host IP in dev-mode allow-list,<br/>sdb reachable on port 26101"] --> B["SVE-2025-50109 foothold<br/>package-name injection into unquoted shell command<br/>command exec as uid 901 sdk"]
    B --> C["Archive-root injection (upstream)<br/>capability-bearing archive launcher runs managed payload<br/>authenticated uid-0 agent"]
    C --> D["Exec wall observed<br/>fresh-binary execve returns EPERM even as uid 0<br/>system binaries at original paths fine, dmesg silent"]
    D --> E["Bypass without crossing the wall<br/>managed assembly is data handed to signed<br/>/usr/bin/dotnet - no execve boundary"]
    E --> F["Open /dev/sdp_pqe_fdet, mode 0666<br/>mmap2 with arbitrary pfn from the offset<br/>unvalidated remap_pfn_range: physical R/W"]
    F --> G["Anchor the UEP neighborhood<br/>read words at 0x20973700,<br/>all seven anchors must match"]
    G --> H{"State word at<br/>0x2097371C == 1 ?"}
    H -- "no: stop and re-derive" --> G
    H -- yes --> I["Compare-before-write flip<br/>write-words-if 0x2097371C 0 0x1 0x0<br/>state word 1 to 0"]
    I --> J["Verify<br/>independent read-back = 0, anchors intact<br/>fresh /tmp copy execs: UEP_WALL_LIFTED, EXEC_RC=0<br/>service health: Everything looks healthy."]
    J --> K["Word re-arms to 1 at every boot<br/>boot-time re-arm loop re-applies 1 to 0<br/>within one loop interval, reboot-verified<br/>restore: write-words-if 0x2097371C 0 0x0 0x1"]
```

## Sources

- `fdet-module-disassembly.md` §5 and `uep-disable-report.md` — the local
  companion analyses (under samsung-tv-root-elevation; not in this repo)
  behind the FDET primitive, state-word, and exec-wall facts cited above.
- [github.com/chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root) —
  upstream foothold, archive-root route, and per-image state-word addresses.