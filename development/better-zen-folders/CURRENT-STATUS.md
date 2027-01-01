# Current status

Rewrite this page when something changes. What each release changed, and how it was tested,
is in the [release history](RELEASE-HISTORY.md).

- **Released:** 0.3.57 (27 December 2026), on `main`. Nothing is waiting to be released.
- **Checked on:** Zen 1.28b, in disposable Linux profiles. Zen's update changed nothing in
  how links from folder tabs open.
- **Stage:** alpha. The mod is used every day, but there was never a complete check by
  hand of every feature.

## Good to know before you change something

- **Closing tabs in folders** follows Zen by default since 0.3.52. **Always Close** is a
  setting.
- **Undo with subfolders** is the mod's own work since 0.3.36
  ([design](NESTED-UNDO-OPTIONS.md)). Zen is working on the same thing in
  [zen-browser/desktop#17152](https://github.com/zen-browser/desktop/pull/17152). Once a Zen
  release has it, test it and remove the mod's version, because one undo could otherwise
  restore things twice.
- **"Links open in new tabs":** first ask which site it is, and check whether its links
  carry `target="_blank"`. One report in December came from the website alone.

## Known and left as it is

- Zen itself opens a closed folder once all its tabs are in use, so a folder with one tab
  can still open when a link is opened from it. In a second synced window the folder can
  open too, and a background tab gets no row when only a parent folder is closed (0.3.56).
- Keeping a pinned URL when a split view leaves its folder wasn't checked in a second
  synced window (0.3.55).

## Still open or not exhaustively accepted

1. **Possible persistent custom-colour darkening / swatch mismatch.** Several
   revisions improved this and exercised gradient-ID isolation and paint. User
   reports were not conclusively closed across themes/configurations. The collective
   colour change caused by native window focus is intentionally excluded from the
   bug list; leave Zen's focus effect alone. Reproduce and compare matching rendered
   artwork before claiming any remaining colour discrepancy fixed.
2. **Intermittent startup/rename crash or loader attachment anomaly.** Previous
   synthetic rename comparisons did not reproduce the reported xul.dll crash.
   Negative reproduction is not a repair or attribution. Preserve Sine-only
   compatibility; isolate versions, startup order and synthetic inputs if revisiting.
3. **Perceived pinned/regular spacing.** Source/isolated measurements and artwork
   sizing informed prior fixes. The user still perceived a difference. Do not claim
   that source measurements settle the appearance in every live configuration.
4. **Drag chooser usability.** The user regarded an earlier iteration as roughly
   95% satisfactory; later fixes improved unloaded-tab initiation and intermediate
   ancestor choices. Final everyday-profile acceptance is limited. Distinguish
   native drag admission, source restoration, chooser eligibility and delay when
   diagnosing; multi-reason diagnostics are intentional.
5. **Broader persistence, recovery and compatibility acceptance.** Several concrete
   recovery defects were repaired and tested; an exhaustive final user checklist
   has not been returned. Do not mark the whole mod finalised. Compatibility with
   arbitrary sidebar mods remains unproven.

The folder preview's anchor beside the reported example was later accepted as
working. The default marker and reorganised settings were also liked; they are
not outstanding defects merely because older historical notes asked for checks.

## Separate projects and deferred scope

**Better Pins** owns the proposed independent URL pinning plus upper/lower tab-zone
redesign and folders in either zone. Its feasibility experiments are not shipped
folder-mod features. Keep folder-specific pin/navigation/close/recovery fixes here.
Do not delay the folder release for the larger redesign or silently introduce it.

**Tall-folder sidebar scrolling** concerns external split-scrolling rules. Expanding a
tall folder made ordinary tabs inaccessible; collapse restored them. The supported
CSS mechanism can drive the regular-tab viewport to zero height while content
remains present. Early attribution was inferential; later separate native and
temporary everyday-window evidence superseded that limitation. See the
[tall-folder investigation recovery summary](../tall-folder-sidebar/README.md) and its
public SuperPins repair links. This is not a fixed Better Zen Folders bug, and
shared scrolling must not be added here as its workaround.
