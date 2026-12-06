# FDET primitive — /dev/sdp_pqe_fdet

The device interface that supplies arbitrary physical-memory R/W on the tested
Samsung QN85C (Tizen 7.0, T-PTMC, kernel 5.4.77 armv7l). Facts below come from
static disassembly of the kernel module carved from a full eMMC dump of the
device (notes: `fdet-module-disassembly.md`; kernel RE notes:
`uep-disable-report.md`).

## Module identification

- The module is `sdp_pqe_dp.ko`, installed at
  `/usr/lib/modules/5.4.77/kernel/soc/sdp_pqe_dp.ko` in the rootfs. No file
  with a literal `*fdet*` name exists anywhere in the rootfs; of 177 `.ko`
  files this is the only one carrying the fdet symbol family, and it is the
  module that creates `/dev/sdp_pqe_fdet`.
- File facts: 205,338 bytes, ELF32 ARM relocatable, not stripped, 395 text
  symbols, SHA-256
  `65e0cc954b8ca41c3f8b380a87764de95ad91857469ea2e52301bd4746b82da3`.
- The sibling `sdp_pqe_frc.ko` (frame-rate conversion, 745,138 bytes) has no
  fdet strings and is not this module.

## Device node

- Node: `/dev/sdp_pqe_fdet`.
- `sdp_pqe_fdet_devnode` @ `0x1ec58` sets `*mode = 0x1b6` = `0o666` — world
  read and write. There is no capability or group gate on the node itself.
- `sdp_pqe_fdet_device_open` @ `0x1e90c` is a **no-op** (`return 0`). Opening
  the device does nothing; the entire primitive lives in `mmap`.

## file_operations table

` sdp_pqe_fdet_fops` @ `0x26f18`:

| slot | handler | addr |
| --- | --- | --- |
| owner | `__this_module` | `0x32d40` |
| read | `sdp_pqe_fdet_read` | `0x1ef1c` |
| poll | `sdp_pqe_fdet_poll` | `0x1e924` |
| ioctl | `sdp_pqe_fdet_ioctl` | `0x1edb4` |
| **mmap** | **`sdp_pqe_fdet_mmap`** | **`0x1ebf0`** |
| open | `sdp_pqe_fdet_device_open` | `0x1e90c` |
| release | `sdp_pqe_fdet_device_release` | `0x1ef04` |

Layout note: this is the mainline `file_operations` layout shifted +4 — one
extra pointer appears before `poll`, so **mmap sits at +0x30, not mainline
+0x2c**. Slot-to-handler wiring is authoritatively confirmed by `.rel.data`
`R_ARM_ABS32` relocations resolving each slot to the handler above; the empty
static cross-references are an unlinked-`.ko` artifact, not missing wiring.

## The mmap handler — the primitive

`sdp_pqe_fdet_mmap` @ `0x1ebf0`, in effect:

```c
remap_pfn_range(vma,
                vma->vm_start,          /* addr */
                vma->vm_pgoff,          /* pfn = user mmap offset >> PAGE_SHIFT, UNVALIDATED */
                vma->vm_end - vma->vm_start,
                prot);
```

- The pfn is passed through with **no bounds or validity check**. On 32-bit
  ARM the `mmap2` offset is already expressed in pages, so supplying
  `physical_address` as the offset makes `vm_pgoff` the chosen physical
  page-frame number. The device is effectively unrestricted `/dev/mem`.
- The only conditional rewrite is `vm_page_prot`, gated on
  `file->f_flags & 0x101000`. The mask resolves to ARM `O_SYNC`
  (`__O_SYNC 0o4000000 | __O_DSYNC 0o10000`, per asm-generic/fcntl.h and
  glibc `bits/fcntl-linux.h` for armhf): the standard O_SYNC-mmap
  attribute-forcing path, which clears `0x23c` and sets `0x204` in the
  protection. It is not a security gate.
- The handler installs `vma->vm_ops = fdet_mmap_mem_ops` @ `0x22f40`
  (verified: the `.text+0xea14` literal-pool word holds addend `0x13c8`,
  fdet_mmap_mem_ops's `.rodata` offset, under an `R_ARM_ABS32 .rodata`
  relocation, loaded by `ldr r12,[0x1ec54]`).

Usage pattern (what this repo does): open the node as any uid (it is 0666),
then `mmap2` with `MAP_SHARED`, read/write protection, and the offset set to
the target physical address. The kernel maps that physical RAM directly into
the process.

## ioctls

`sdp_pqe_fdet_ioctl` @ `0x1edb4`:

| cmd | decode | action |
| --- | --- | --- |
| `0xC0044601` | `_IOC(RW,'F',1,4)` = FdetGetDescriptor | copies a 24-byte descriptor from `g_pqe_data+0x4e648` to user (`copy_to_user`, 0x18 bytes) |
| `0xC0044602` | `_IOC(RW,'F',2,4)` | `copy_from_user` 4 bytes, writes `g_pqe_data+0x4e668` |

Both touch the module's **own** `fdet_data` (NPU/capture descriptor) state.
Neither touches the UEP state word. Any other command hits
`printk("...Invalid ioctl")`.

## What the module is not

- Not the UEP enforcer. The UEP state word lives in the kernel image, not in
  this module; the module's role is solely to supply the R/W primitive. The
  derivation of the word itself is in [STATE-WORD.md](STATE-WORD.md).
- Not `sdp_pqe_frc.ko` (see above).