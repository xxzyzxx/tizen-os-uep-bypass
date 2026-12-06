# Exec wall — observations and resolution

Samsung's kernel UEP/SFD check blocks `execve` of unsigned ELF images even
from uid 0. This note records what the wall looked like on the tested QN85C
before the state-word flip, and how the flip resolved it.

## Observations (pre-flip, uid 0)

`execve` of any freshly created binary failed with EPERM. The denial followed
**fresh inodes, not paths**:

| source path | filesystem / note | result |
| --- | --- | --- |
| `/tmp` | tmpfs, rw, no noexec | EPERM — includes a copy of signed `/bin/bash` |
| `/opt` | vdfs, rw | EPERM |
| `/home/owner/share/tmp/sdk_tools` | the archive-root chain's own staging dir | EPERM |
| the app bin dir (TAP service) | | EPERM |
| system binaries at their original paths | | exec fine |

Additional facts:

- dmesg carried no uep/sfd/smack denial on either side of the wall.
- Copies of signed binaries were denied too: the gate is not about signature
  at the file level for fresh inodes — the original inode of a signed system
  binary is allowed, its copy is not.
- SMACK labels were present on the relevant files, but the device had no
  label tooling (toybox ships no `getfattr`/`setfattr`/`chsmack`), so a
  label-vs-per-file-authorization explanation could not be settled on-device.

## What the wall is not

- Not a path allow-list: four distinct writable paths all denied, including
  `/tmp` (rw tmpfs, no noexec).
- Not a package-domain rule: the archive-root chain's own staging directory
  was denied, and copies of signed system binaries were denied from user
  paths.
- Not path-scoped at all: the same binary content is allowed at its original
  path and denied as a fresh inode.

The pattern is per-inode authorization, consistent with UEP's per-file
signature verification keyed on the inode being exec'd.

## Resolution (this repo's contribution)

The wall was resolved by the state-word flip itself, not by inference:

- After flipping the UEP state word `1 -> 0` (see [STATE-WORD.md](STATE-WORD.md)
  and [REPRO.md](REPRO.md)), the wall lifted: a fresh copy of a signed system
  binary placed in `/tmp` executed successfully at uid 0
  (`UEP_WALL_LIFTED`, `EXEC_RC=0`).
- Therefore the **UEP state-word gate is proven to be the enforcing
  component**: while the word is `1`, fresh inodes are denied; once it is `0`,
  they exec. This is the same gate Samsung's own disable path clears.
- dmesg is silent on both sides because the arbiter's
  "UEP has been disabled" log fires only on the arbiter's own certificate-driven
  disable path, which a direct FDET write bypasses. No denial log exists for
  the exec gate on this build.

## Implications

- While the flip holds, ad-hoc native code may exec directly. The word itself
  re-arms to `1` at every boot, but on this device the boot-time re-arm loop
  re-applies the flip within one loop interval (reboot-verified:
  `WALL_LIFTED_POST_REBOOT RC=0`), so the wall stays lifted across reboots;
  see [REPRO.md](REPRO.md).
- If the flip is not re-applied (no loop, or the loop stopped), after a reboot
  use the managed-assembly route: hand the payload as data to Samsung's signed
  `/usr/bin/dotnet`. Loading a managed assembly does not cross the execve
  boundary, so UEP does not gate it. This is how the root agent and the flip
  PoC in this repo run while UEP is armed.