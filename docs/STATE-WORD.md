# UEP state word — derivation

The UEP state word is a single 32-bit word in kernel data, convention
**1 = armed, 0 = disabled**. Samsung's own SFD/UEP packet handler clears it
after accepting an authorized device-specific UEP-disable certificate. This
chain reproduces that transition in RAM: flip `1 -> 0` through the FDET
physical R/W primitive ([FDET-PRIMITIVE.md](FDET-PRIMITIVE.md)).

Target image: Samsung QN85C (QN85QN85CDFXZA), Tizen 7.0 (T-PTMC), kernel
5.4.77 armv7l, kernel VA base `0xC0008000`, kernel blob inside the p6 slot-B
uImage.

## Static derivation

1. **Verifier.** `SfdUepVerifyFileSignature` @ VA `0xC02A66E0` (kernel file
   offset `0x29E6E0`) — the SFD/UEP family's only RSA-2048 per-file signature
   check. It is a state machine whose return value carries the decision:

   | return | log string | meaning |
   | --- | --- | --- |
   | 2 | `Verification correct` | ALLOW, signature valid |
   | 6 | `doesn't has magic number` | BLOCK |
   | 8 | `UEP has been disabled` | ALLOW, UEP off |
   | 0 | `unexpected result` | not a real state |
   | -2 | `inode is null` | error |

2. **Read gate @ `0xC02A67C0`.** `ldr r2, [r3, #4]` where `r3 = 0xC0973718`,
   built by a `movw #0x3718` / `movt #0xc097` pair at `0xC02A67B4`. The loaded
   word is compared, and a non-zero value diverts to the signature-decode path
   at `0xC02A68D8`. This is where the armed/disarmed word is consumed on the
   verification path.

3. **Arbiter @ `0xC02A7630`.** The decision function calls the verifier at
   `0xC02A7690`; when it returns `8`, `str r2, [r3, #4]` at `0xC02A76B8`
   stores `0` at VA `0xC097371C`, then the log call carries
   `[%s] UEP has been disabled` (string @ `0xC0826948`) under the
   `SfdUepPacketHandler` literal. That store is Samsung's own disable
   transition, and the word it writes is the same word the read gate reads:
   VA `0xC097371C`.

4. **Xref adjudication.** A whole-image scan for the `movw #0x3718` paired
   with `movt #0xc097` yields **19 true references, all inside the UEP/SFD
   code region `0xC02A67B4`–`0xC02A76A0`**. Five further `movw` hits pair with
   different `movt` immediates (`0xC082`/`0xC084`/`0xC086`) and are excluded
   as false positives. No other consumer of the word exists in the image.

## VA to physical

**State word: VA `0xC097371C` -> physical `0x2097371C`.** Displacement
`0xa0000000` (VA minus physical). Adjudication:

- The kernel image loads at physical `0x20008000` = the lowest device-tree
  RAM bank `0x20000000` (identical across all 10 p8 DTB variants, 64-bit
  cells) + `TEXT_OFFSET 0x8000`.
- On ARM32 the kernel's text and data *are* the linear-map start; for a
  non-relocatable image this coupling forces the displacement. The p3/p4
  seret partitions carry the `0x20000000`/`0x80000000` bank literals, and the
  same `0xa0000000` displacement is device-validated on the 32-bit SDP family
  (upstream QN90B work).
- The p6 uImage header field `load = entry = 0x40008000` is **stale**:
  honoring it would require memstart `0x40000000`, contradicting every DTB
  variant and the seret.
- The displacement was confirmed on the live QN85C by the anchor read below.

## Verification neighborhood

The state word sits in a fixed seven-word neighborhood at base VA
`0xC0973710` (physical `0x20973710`). This is the anchor checklist that must
match before any write:

| offset | VA | value (armed state) | note |
| --- | --- | --- | --- |
| +0x00 | `0xC0973710` | `0xC0826364` | pointer to "uep" string |
| +0x04 | `0xC0973714` | `0xC0826280` | pointer to "v.0.1..." string |
| +0x08 | `0xC0973718` | `0xC0862A4C` | context pointer |
| +0x0C | `0xC097371C` | `1` | **UEP state word (armed)** |
| +0x10 | `0xC0973720` | `0` | |
| +0x14 | `0xC0973724` | `0x4E2` | |
| +0x18 | `0xC0973728` | `0xA` | |

The state word is the 4th word (base + `0xC`), at page offset `0x71C` of
physical page `0x20973000`.

## Addresses per firmware image

| model | physical state word | status |
| --- | --- | --- |
| QN85C (Tizen 7.0, kernel 5.4.77) | `0x2097371C` | **TESTED-HERE** — live read and flip, 2026-12-05 |
| QN90B | `0x208c26c4` | upstream, [github.com/chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root) |
| QN90F | `0x20b58030` | upstream, [github.com/chris-ritsen/samsung-tv-root](https://github.com/chris-ritsen/samsung-tv-root) |

Addresses are **per-image**. The upstream QN90B/QN90F values do not transfer
to the QN85C image, and the QN85C value has not been tested on any other
model. A new firmware image needs re-derivation (xref scan plus anchor
adjudication) before any write.

## Convention and traps

- Only two values belong in the word: `1` (armed) and `0` (disabled).
- **`8` is the verifier's RETURN code** — its own "UEP disabled" state, which
  the arbiter tests with `cmp r4, #8` — and is **never a state-word value**.
  Writing `8` to the word is wrong. (The staged-kernel-patch alternative
  forces the verifier to return 8; that is a different mechanism, documented
  in `uep-disable-report.md`, and it cannot boot on the live TV with software
  alone because Samsung's verified boot signs every boot component.)
- Superseded candidates on this image, neither of which is the disable
  transition word: `0xC08264E8` (read only inside the armed path, at
  `0xC02A6900`) and the `0x6B6B6B00`-magic context field read by `0xC01ABB0C`.
- **A GPL-source-named kill switch is not a reliable locator.** On a Tizen 9
  QNX1D build (`T-PTMxxxx` 01400; commit-regrets/samsung_tizen_tv_root,
  `docs/FAILED.md`) a word named `s_uepStatus` in the released GPL source was
  found and cleared in RAM (physical `0x20971954`, 1→0, readback 0) and the
  exec wall did **not** lift: the shipped kernel's UEP data layout differs
  from the released source. Trust only the shipped image's own xref scan and
  the live anchor match.

## Live confirmation

2026-12-05, QN85C: `read-words 0x20973700 24` under Samsung's signed
`/usr/bin/dotnet` (Core 3.1) — all seven anchors match, displacement
`0xa0000000` confirmed on the live device, state word = `1` (armed). Then a
one-shot `write-words-if 0x2097371C 0 0x1 0x0` (compare-before-write accepted
only the exact `1`); read-back `0`, all anchors and neighbors intact,
`WRI_RC=0`. Exact steps and the verbatim evidence block are in
[REPRO.md](REPRO.md).