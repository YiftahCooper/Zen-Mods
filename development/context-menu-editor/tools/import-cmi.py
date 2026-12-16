"""Regenerate adopted SVG packs/catalogue from the pinned source ZIP."""
import argparse, hashlib, json, re, sys, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

REVISION = "71750239d6fd114800989d91f2567cd4c47635e9"
ROOT = Path(__file__).resolve().parent.parent

def digest(data):
    return hashlib.sha256(data).hexdigest()

# Local additions, not from CMI. Fluent glyphs are adopted from Microsoft's
# Fluent UI System Icons (MIT, licenses/FluentUI-System-Icons-MIT.txt) by
# tools/adopt-fluent.py: the 20 px regular outline, filled with context-fill like
# the other Fluent assets and drawn at 16 px. ZenUI entries reference artwork the
# installed browser already ships; nothing is copied. A missing browser
# resource falls back to the Fluent file with the same ID.
FLUENT_REVISION = "e15fc0de25fab983e3e42bac8798be69a85c23bf"
FLUENT_GLYPHS = {
    "qr-code": {"label":"QR code", "file":"assets/QR Code/SVG/ic_fluent_qr_code_20_regular.svg",
                "originalSha256":"69f9c0a55a5362e7299af893426f5096156c6ad459f02642a53f5b325284b55a",
                "sha256":"11e48eb53204308f92c3f3870c3eed1346cf059935dbf88f6904fb82be3d475b"},
    "comment": {"label":"Comment", "file":"assets/Comment/SVG/ic_fluent_comment_20_regular.svg",
                "originalSha256":"553257ec69c1337652f6627c7901dec1cd263483c9f04ae669f074353c65bccb",
                "sha256":"687f821a514978371ec958fda95eb531f649e2648243bdf525e159d5da22936d"},
    "highlight": {"label":"Highlight", "file":"assets/Highlight/SVG/ic_fluent_highlight_20_regular.svg",
                  "originalSha256":"32a83b8b6ecfc870fd1b633dfaa0a997128f7d3fe168affec723045a29f71d0d",
                  "sha256":"e8c3d9e211f673f7238eb04ae7d853a5296e7678659c5aa6abbeca8389710cfb"},
    # 0.2.11: icon audit (b20). Outline glyphs for rows that had a filled badge, a
    # placeholder, a wrong meaning or the same icon as a neighbour.
    "dismiss-square-multiple": {"label":"Close multiple", "file":"assets/Dismiss Square Multiple/SVG/ic_fluent_dismiss_square_multiple_20_regular.svg",
                               "originalSha256":"98319dcb07acb8755f3fb383f1be13acb6d4f5c63f479f05ea5c4a45414b9fcf",
                               "sha256":"2795ac7304d10f411e9a0acf4d765afc180442d18680db4aecb6e55e09103867"},
    "dismiss-square": {"label":"Close one", "file":"assets/Dismiss Square/SVG/ic_fluent_dismiss_square_20_regular.svg",
                      "originalSha256":"a10d7236f10c914ef5f3a5f9892061fefe443a5ee7dbc6d69cd2b32cadf55b50",
                      "sha256":"b63d4810dbd5c94e2092898e7b7eaee8e8fb75486b07bbaee9f9b6bf817ee39f"},
    "link-edit": {"label":"Edit link", "file":"assets/Link Edit/SVG/ic_fluent_link_edit_20_regular.svg",
                 "originalSha256":"ae34728b8b4ac92f14cf665546cafc0ae8e311c43f17a33ae6c1c33e27a8bf91",
                 "sha256":"b7fcf6b9849a38c982aa038717d53c9dea970abfd2e2af6d7fcddce0b4133666"},
    "arrow-reset": {"label":"Reset", "file":"assets/Arrow Reset/SVG/ic_fluent_arrow_reset_20_regular.svg",
                   "originalSha256":"8f7ee75b0194f186e8de8de57272c0237f10fae1c9dcd0d579ec241848324296",
                   "sha256":"04ed9dae80b0dc166a7b1c101ab3abf5acd8a8f60fc14c78202798f98ceb8d50"},
    "window-new": {"label":"New window", "file":"assets/Window New/SVG/ic_fluent_window_new_20_regular.svg",
                  "originalSha256":"5fcced8c614f8d4567fc23c04e249b381d0dfcfe0dd88ec6a8446eb28d16e6b3",
                  "sha256":"39987678284c0b560d80a8654cd64b719eaa71e002d9e3facbc244ddd2be0705"},
    "phone": {"label":"Phone", "file":"assets/Phone/SVG/ic_fluent_phone_20_regular.svg",
             "originalSha256":"f8986c14a1f92b5d3f63defe21d0f6467c8f41896ca6d4f569ea2f52a0bc30de",
             "sha256":"fdcd5b1a0b5644e53767b30dba6e37da796b51ce12239f806b82ac6bd4c1a7b4"},
    "scan-text": {"label":"Text from image", "file":"assets/Scan Text/SVG/ic_fluent_scan_text_20_regular.svg",
                 "originalSha256":"1f404973deb35a021f7636b65ae74f1b9b8a16bedc5a0a9a220c23e11fdfe672",
                 "sha256":"6b2613d630550ceba6c6eb80449549fba932ba73714e6172ab2c52f29526f4bf"},
    "line-horizontal-1": {"label":"Separator line", "file":"assets/Line Horizontal 1/SVG/ic_fluent_line_horizontal_1_20_regular.svg",
                         "originalSha256":"a2efe091b8f47a4eac4dd3fedc8c43a7c964c60d0feb0bbfe8762f1fd6331bc7",
                         "sha256":"65c8ea31871be29633a5bf089353fd5e8b9dc4d99fb6753d2352890c7ca3d4db"},
    "rss": {"label":"Feed", "file":"assets/RSS/SVG/ic_fluent_rss_20_regular.svg",
           "originalSha256":"36271764bccc1b2672cfaf4a3fa081fc89cccf336e7acf472e169f9d12266b5b",
           "sha256":"241228c71d6a7f679f7b30ef3876115365c018a76d722082a3c96f445ce0c8aa"},
    "book-open": {"label":"Open book", "file":"assets/Book Open/SVG/ic_fluent_book_open_20_regular.svg",
                 "originalSha256":"902200bc2ca473ed6a3087029fb36638feeca826531e1f92a1d0da2a4a11cb96",
                 "sha256":"f371ace55d546b013c1f261d9b9e77565ecb80ac346effc53e07bfe3193f89d4"},
    "panel-top-contract": {"label":"Close above", "file":"assets/Panel Top Contract/SVG/ic_fluent_panel_top_contract_20_regular.svg",
                          "originalSha256":"978aeeea49221a54faf36e351730e47d83e4a0f171bc93242dab7a7e40642da3",
                          "sha256":"21c2214819dbbe5ee86ee75febcfb8e970f5b19f19c614f407e9481d242ef8a8"},
    "panel-bottom-contract": {"label":"Close below", "file":"assets/Panel Bottom Contract/SVG/ic_fluent_panel_bottom_contract_20_regular.svg",
                             "originalSha256":"a988b45bbb2225aa36b7c909b7e87dc4a522d12c5313d97c14033dc5b53ed8a0",
                             "sha256":"bac204c00e04ef222e29c0649fb9611633d764e0d598a9fc64863420cad00790"},
}
# Zen ships no unload, AI, sort, comment or highlight glyph under these names;
# these are the closest artwork it does ship (moon for a sleeping tab, sparkles
# as Zen uses for its own AI-style actions, the filter bars for sorting).
ZEN_SKIN = "chrome://browser/skin/zen-icons/"
ZEN_REFERENCES = {
    "qr-code": "chrome://browser/content/sharing/qr-code.svg",
    "unloadTab": ZEN_SKIN + "selectable/moon.svg",
    "AI-chat": ZEN_SKIN + "sparkles.svg",
    "AI-summarize": ZEN_SKIN + "sparkles.svg",
    "sort": ZEN_SKIN + "circle-bars-filter.svg",
    "comment": ZEN_SKIN + "selectable/chat.svg",
    "highlight": ZEN_SKIN + "paintbrush.svg",
}
# Exact mappings added to both packs (pack-specific values where they differ).
LOCAL_BY_L10N = {
    # SharingUtils' ID-less Share rows (Gecko 159+ dropped their artwork, Firefox bug 2009747).
    "menu-share-copy-links":"link", "menu-file-share-qrcode3":"qr-code", "menu-share-windows":"share",
    # The ID-less container submenu actions under their current Fluent IDs (CMI maps the older ones).
    "user-context-add-container2":"container-tab", "user-context-manage-containers2":"manage",
    # 0.2.3: ID-less rows of unmanaged menus (src/decorated-menus.mjs pairs each with its class, anonid or command).
    "urlbar-input-dismiss-autofill":"close", "urlbar-input-remove-from-history":"forget", "clear-search-history":"forget",
    "downloads-cmd-pause":"media-pause", "downloads-cmd-resume":"media-play", "downloads-cmd-unblock":"checkmark",
    "downloads-cmd-use-system-default":"open", "downloads-cmd-show-menuitem-2":{"fluent":"folder-open","zen":"folder"},
    "downloads-cmd-go-to-download-page":"ext-link", "downloads-cmd-remove-from-history":"forget",
    "downloads-cmd-clear-list":{"fluent":"dismiss-square-multiple","zen":"close-all"},
    "downloads-cmd-clear-downloads":{"fluent":"dismiss-square-multiple","zen":"close-all"},
    "zen-site-data-manage-addons":"extension",
    # Zen Library rows (paired with their data-action) and the library button's download stack.
    "library-history-menu-open":"ext-link", "library-history-menu-forget":"edit-delete", "places-forget-domain-data":"forget",
    "library-downloads-menu-retry":"reload", "library-downloads-menu-clear-preview":"close",
    # The Picture-in-Picture toggle's Move row names the side it moves to.
    "picture-in-picture-move-toggle-left":"arrow-left", "picture-in-picture-move-toggle-right":"arrow-right",
}
def both(icon_id): return icon_id
LOCAL_BY_ID = {
    # Zen has these glyphs under another ID, or now through ZEN_REFERENCES.
    **{key:{"zen":"unloadTab"} for key in ("context_unloadTab","context_zenUnloadWorkspace",
        "context_zenFolderUnloadAll","context_zenUnloadAllOtherWorkspace")},
    "context_askChat":{"zen":"AI-chat"}, "context-ask-chat":{"zen":"AI-chat"},
    "toolbar-context-customize":{"zen":"customize"}, "toolbar-context-customize-sidebar":{"zen":"customize"},
    "zen-toolbar-context-tabs-right":{"zen":"sidebar-right"}, "sidebar-reverse-position":{"zen":"sidebar-right"},
    "BMB_viewBookmarksSidebar":{"zen":"sidebar"}, "PanelUI-historyMore":{"zen":"manage"},
    "context_zenSpaceRoutingSettings":{"zen":"settings"},
    # Tab menu.
    "context_moveTabToGroupNewGroup":{"fluent":"TabGroup-add","zen":"plus"},
    "context_moveTabToSavedGroup":both("history"),
    "context_ungroupSplitView":{"fluent":"TabGroup-remove","zen":"remove-tab"},
    "context_askChatSummarize":both("AI-summarize"), "context_createAITab":both("AI-chat"),
    "context_moveToStart":both("arrow-up"), "context_moveToEnd":both("arrow-down"),
    "context_fullscreenAutohide":both("fullscreen"), "context_fullscreenExit":both("fullscreen-exit"),
    # Page menu.
    "context-bookmarkpage":both("bookmark-hollow"), "context-viewsource-goToLine":both("search-page"),
    "spell-undo-add-to-dictionary":both("edit-undo"), "context-viewimagedesc":both("info"),
    "use-relay-mask":both("mail"), "context-pdfjs-comment-selection":both("comment"),
    "context-pdfjs-highlight-selection":both("highlight"), "context-reveal-password":both("passwords"),
    "context-use-mini-window":both("popup"), "context-create-aitab":both("AI-chat"),
    "context-showonlythisframe":both("window"), "context-viewframeinfo":both("info"),
    "context-media-eme-learnmore":both("help"),
    # Bookmarks menu (CMI's selectors escape the colons, which the importer cannot read).
    "placesContext_openBookmarkContainer:tabs":both("tab"), "placesContext_openBookmarkLinks:tabs":both("tab"),
    "placesContext_show_bookmark:info":both("edit"), "placesContext_deleteBookmark":both("edit-delete"),
    "placesContext_sortBy:name":both("sort"), "placesContext_new:folder":{"fluent":"folder-add","zen":"folder"},
    "placesContext_showAllBookmarks":both("library"),
    # Folder and Space menus.
    "context_zenLiveFolderOptions":both("settings"),
    "context_zenManageWorkspaces":both("manage"),
    # Toolbar menu.
    "toolbar-context-manage-extension":both("extension"), "toolbar-context-report-extension":both("report"),
    "toolbar-context-toggle-vertical-tabs":both("sidebar"), "toolbar-context-move-to-panel":both("pin"),
    "toolbar-context-autohide-downloads-button":both("downloads"),
    "toolbar-context-always-open-downloads-panel":both("downloads"),
    "toolbar-context-always-show-extensions-button":both("extension"), "toolbar-context-pin-to-toolbar":both("pin"),
    "toolbar-context-full-screen-autohide":both("fullscreen"), "toolbar-context-full-screen-exit":both("fullscreen-exit"),
    "zen-context-menu-compact-mode":both("sidebar"), "zen-toolbar-context-set-profile":both("container-tab"),
    # 0.2.3 unmanaged menus (src/decorated-menus.mjs). Text field menu (address bar and other fields).
    "edit-contextmenu-undo":both("edit-undo"), "edit-contextmenu-redo":both("edit-redo"),
    "edit-contextmenu-cut":both("edit-cut"), "edit-contextmenu-copy":both("edit-copy"),
    "edit-contextmenu-paste":both("edit-paste"), "edit-contextmenu-delete":both("edit-delete"),
    "edit-contextmenu-select-all":both("edit-select-all"), "strip-on-share":both("link"),
    # Extensions panel menu (the same actions as the toolbar menu's extension rows).
    "unified-extensions-context-menu-move-widget-up":both("arrow-up"),
    "unified-extensions-context-menu-move-widget-down":both("arrow-down"),
    "unified-extensions-context-menu-manage-extension":both("extension"),
    "unified-extensions-context-menu-remove-extension":both("edit-delete"),
    "unified-extensions-context-menu-report-extension":both("report"),
    # Zen site panel actions.
    "context_zenClearSiteData":both("forget"), "context_zenOpenGetAddons":both("plus"), "context_zenOpenSiteSettings":both("settings"),
    # Tab group list menus.
    "open-tab-group-context-menu_moveToThisWindow":both("move-tab"), "open-tab-group-context-menu_moveToNewWindow":both("window"),
    "open-tab-group-context-menu_share":both("share"), "open-tab-group-context-menu_delete":both("edit-delete"),
    "saved-tab-group-context-menu_openInThisWindow":both("open"), "saved-tab-group-context-menu_openInNewWindow":both("window"),
    "saved-tab-group-context-menu_delete":both("edit-delete"),
    # Zen ships no hide (crossed-eye) glyph; that row stays bare in the Zen pack.
    "context_HidePictureInPictureToggle":{"fluent":"hide"},
    # 0.2.11 icon audit (b20): one outline style, the right meaning, and no
    # repeated icon among neighbouring rows where a distinct glyph exists.
    # Tab menu: the dark badge goes; the close rows get distinct glyphs.
    "context_closeTabOptions":{"fluent":"dismiss-square-multiple"},
    "context_closeDuplicateTabs":{"fluent":"dismiss-square"},
    "context_closeTabsToTheStart":{"fluent":"panel-top-contract","zen":"close"},
    "context_closeTabsToTheEnd":{"fluent":"panel-bottom-contract","zen":"close"},
    "context_closeOtherTabs":both("close"),
    # The row says Mute Tab (Unmute Tab only while muted): show the action.
    "context_toggleMuteTab":both("media-mute"), "context_toggleMuteSelectedTabs":both("media-mute"),
    # Edit Pinned URL had Add to Essentials' heart; Reset Pinned Tab repeated Reload Tab.
    "context_zen-edit-pinned-page":{"fluent":"link-edit","zen":"link"},
    "context_zen-reset-pinned-tab":{"fluent":"arrow-reset"},
    "context_openTabInWindow":{"fluent":"window-new","zen":"window"}, "context_openTabInMiniWindow":both("popup"),
    # Page menu.
    "context-copyaudiourl":both("link"), "context-pdfjs-copy":both("edit-copy"),
    "context-copyemail":both("mail"), "context-copyphone":{"fluent":"phone","zen":"edit-copy"},
    "context-imagetext":{"fluent":"scan-text","zen":"edit-copy"}, "context-video-saveimage":both("camera"),
    "context-openframeintab":both("tab"), "context-openframe":both("window"),
    "context-bookmarkframe":both("bookmark-hollow"), "context-openlinkinsplitview":both("split"),
    # Bookmarks menu: each Open row names where it opens, instead of one shared glyph.
    "placesContext_open:newtab":both("tab"), "placesContext_open:newcontainertab":both("container-tab"),
    "placesContext_openContainer:tabs":both("tab"), "placesContext_openLinks:tabs":both("tab"),
    "placesContext_open:newwindow":both("window"), "placesContext_open:newprivatewindow":both("private-window"),
    "placesContext_new:bookmark":both("bookmark-hollow"), "placesContext_new:separator":{"fluent":"line-horizontal-1"},
    # Toolbar menu: Live Folder is a feed folder, not a second New Folder.
    "zen-panel-ui-live-folder-create":{"fluent":"rss"},
    # The owner's mods. Their own artwork is drawn for menus without this editor;
    # here the rows take the pack's outline glyph so the menu has one style.
    # Better Zen Folders: Sticky Tab/Folder draw their own sticky mark, so they
    # get no second icon (the 0.2.2 pin mapping doubled it).
    "better-zen-folders-folder-colour":{"fluent":"color","zen":"customize"},
    "better-zen-folders-move-folder":{"fluent":"folder-open","zen":"folder"},
    "better-zen-folders-new-tab-menu":{"fluent":"new-tab","zen":"plus"},
    "better-zen-folders-url-pin-menu":both("link"), "better-zen-folders-pin-url":both("pin"),
    "better-zen-folders-reset-url":{"fluent":"arrow-reset","zen":"reload"},
    "better-zen-folders-edit-url":both("edit"), "better-zen-folders-update-url":both("reload"),
    # Define Word's open book, in the pack's outline style.
    "define-word-menu":{"fluent":"book-open"},
    # Verified Zen 1.26b commands that used to depend on English keywords.
    "context_zen-edit-pinned-url":both("edit"), "context_shareSelectedTabs":both("share"),
    "context_zenSpaceLock":both("security"), "context_zenLockSpacesNow":both("security"),
    "contentsharing_sharefolder":both("share"), "placesContext_show:info":both("edit"),
    "placesContext_show_folder:info":both("edit"), "placesContext_deleteFolder":both("edit-delete"),
    "placesContext_delete_history":both("edit-delete"), "placesContext_deleteHost":both("forget"),
    "toolbar-context-remove-extension":both("edit-delete"), "toolbar-context-remove-from-toolbar":both("unpin"),
    "context-pdfjs-copy-page":both("edit-copy"), "context-pdfjs-cut-page":both("edit-cut"),
    "context-pdfjs-delete-page":both("edit-delete"), "context-pdfjs-save-page":both("save"),
    "context-saveframe":both("save"), "context-reloadframe":both("reload"), "context-printframe":both("print"),
    "context-openlinksmartwindow":both("window"), "spell-add-dictionaries-main":both("add-to-dictionary"),
    "spell-no-suggestions":both("spell-check"), "context-remove-highlight":both("highlight"),
    "context_addTabToGroup":{"fluent":"TabGroup-add","zen":"container-tab"},
    "context_addTabToGroupNewGroup":{"fluent":"TabGroup-add","zen":"plus"},
    "context_addTabToSavedGroup":both("history"),
    # The Zen pack has no crossed-eye glyph. Keep the native radio dots there.
    **{f"zen-context-menu-compact-mode-hide-{part}":{"fluent":"hide"} for part in ("sidebar","toolbar","both")},
}
# Rows another of the owner's mods adds without an ID, by mod ID and exact label.
# The editor already identifies such rows by their label (B2), so a renamed row
# simply falls back to the usual rules.
MOD_LABELS = {
    "glance-bubbles":{"Open as Glance":both("ext-link"), "Open as tab":both("tab"), "Close page":both("close")},
}

def local_icons(pack_id, existing):
    icons = []
    for icon_id, glyph in FLUENT_GLYPHS.items():
        if icon_id in existing: raise ValueError("Local glyph shadows CMI: " + icon_id)
        words = re.sub(r"([a-z])([A-Z])", r"\1 \2", icon_id).replace("-", " ").lower()
        entry = {"id":icon_id, "label":glyph["label"], "tags":words.split()}
        if pack_id == "zen":
            if icon_id in ZEN_REFERENCES:
                icons.append({**entry, "browserPath":ZEN_REFERENCES[icon_id]})
            continue
        path = f"assets/packs/fluent/{icon_id}.svg"
        if digest((ROOT/path).read_bytes()) != glyph["sha256"]:
            raise ValueError("Unexpected local Fluent asset: " + icon_id)
        icons.append({**entry, "path":path, "sha256":glyph["sha256"], "originalSha256":glyph["originalSha256"],
                      "source":{"repository":"https://github.com/microsoft/fluentui-system-icons",
                                "revision":FLUENT_REVISION, "file":glyph["file"]}})
    for icon_id, uri in ZEN_REFERENCES.items():
        if pack_id == "zen" and icon_id not in FLUENT_GLYPHS:
            if icon_id in existing: raise ValueError("Local reference shadows CMI: " + icon_id)
            icons.append({"id":icon_id, "label":icon_id.replace("-", " ").capitalize(), "tags":icon_id.split("-"), "browserPath":uri})
    for uri in ZEN_REFERENCES.values():
        if not re.fullmatch(r"chrome://browser/(?:skin|content/sharing)/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.svg", uri):
            raise ValueError("Unexpected browser icon URI")
    return icons

def local_mapping(table, pack_id):
    """Exact local mappings for one pack; a dict value names per-pack choices."""
    return {key:(value.get(pack_id) if isinstance(value, dict) else value) for key, value in table.items()
            if not isinstance(value, dict) or pack_id in value}

# The upstream files are horizontal animation strips. Only the first frame
# belongs in a static picker or menu.
FIRST_FRAMES = {"reload-to-stop": ("reload", "Reload outline"), "stop-to-reload": ("close", "Stop outline")}

def adopt_svg(data, icon_id):
    text = data.decode("utf-8")
    if re.search(r"<!DOCTYPE|<!ENTITY|<script\b|<foreignObject\b|\bon\w+\s*=", text, re.I):
        raise ValueError("Active SVG content")
    element = ET.fromstring(text)
    for node in element.iter():
        for attribute, value in node.attrib.items():
            if attribute.rsplit("}",1)[-1] in {"href", "src"} and not value.startswith("#"):
                raise ValueError("External SVG reference")
            if re.search(r"url\(\s*['\"]?(?!#)", value, re.I):
                raise ValueError("External CSS reference")
    if icon_id in FIRST_FRAMES:
        frame, _ = FIRST_FRAMES[icon_id]
        path = element.find(f".//{{*}}path[@id='{frame}']")
        first = element.find(".//{*}use")
        if path is None or first is None or first.get("href") != "#" + frame:
            raise ValueError(f"Unexpected first frame in {icon_id}")
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" '
                f'fill="none" stroke="context-fill" stroke-width="1.001" stroke-linecap="round" stroke-linejoin="round">\n'
                f'  <path d="{path.attrib["d"]}"/>\n</svg>\n').encode("utf-8")
    # The artwork keeps the browser's context paint (0.2.12, r2-8): menus, the
    # editor's list and its icon gallery set fill and stroke to the text colour
    # with -moz-context-properties, so an icon takes its row's text colour
    # (light on the highlighted row, dimmed on a disabled one). Up to 0.2.11
    # every icon was filled with a fixed #667b91, which almost vanished on the
    # highlighted row. Contextual opacity stays fixed at 1.
    text = text.replace("context-fill-opacity", "1").replace("context-stroke-opacity", "1")
    # A few upstream icons pick black or white in their own prefers-color-scheme
    # rules, which outrank the context paint: spell-check.svg stayed black on the
    # white-text highlighted row. Their fills become the context paint too.
    text = re.sub(r"<style>.*?</style>", lambda m: re.sub(r"fill:\s*#[0-9a-fA-F]{3,8}\s*;", "fill: context-fill;", m.group(0))
                  if "prefers-color-scheme" in m.group(0) else m.group(0), text, flags=re.S)
    return text.encode("utf-8")

def build(archive):
    archive = Path(archive).resolve()
    output = {"revision":REVISION, "archiveSha256":digest(archive.read_bytes()), "packs":[], "mappings":{}, "unresolvedReferences":[]}
    browser_icons=json.loads((ROOT/"assets/zen-browser-icons.json").read_text(encoding="utf-8"))
    output["zenBrowserReference"]=browser_icons["verifiedBrowser"]
    with zipfile.ZipFile(archive) as z:
        prefix = f"Context-Menu-Icons-{REVISION}/"
        if prefix+"LICENSE" not in z.namelist():
            raise ValueError("Wrong source archive identity")
        license_bytes=z.read(prefix+"LICENSE")
        license_path=ROOT/"licenses"/"Context-Menu-Icons-MIT.txt"
        license_path.parent.mkdir(parents=True,exist_ok=True)
        license_path.write_bytes(license_bytes)
        for pack_id, source_dir, label in [("fluent","FluentUI","FluentUI"),("zen","ZenUI","ZenUI")]:
            source_prefix=prefix+f"CMI/{source_dir}/"
            pack={"id":pack_id,"label":label,"icons":[]}
            for path in sorted(n for n in z.namelist() if n.startswith(source_prefix) and n.endswith(".svg")):
                relative=path[len(source_prefix):]
                if "/" in relative or not re.fullmatch(r"[A-Za-z0-9_.-]+\.svg",relative):
                    raise ValueError("Unexpected asset path")
                original=z.read(path)
                target=f"assets/packs/{pack_id}/{relative}"
                icon_id=relative[:-4]
                words=re.sub(r"([a-z])([A-Z])",r"\1 \2",icon_id).replace("-"," ").replace("_"," ").lower()
                entry={"id":icon_id,"label":words.capitalize(),"tags":words.split()}
                if pack_id=="zen":
                    uri=browser_icons["icons"][icon_id]
                    if not uri.startswith("chrome://browser/skin/") or not uri.endswith(".svg") or ".." in uri:
                        raise ValueError("Unexpected browser icon URI")
                    entry.update(browserPath=uri)
                else:
                    adopted=adopt_svg(original, icon_id)
                    if icon_id in FIRST_FRAMES:
                        entry["label"]=FIRST_FRAMES[icon_id][1]
                    destination=ROOT/target
                    destination.parent.mkdir(parents=True,exist_ok=True)
                    destination.write_bytes(adopted)
                    entry.update(path=target,sha256=digest(adopted),originalSha256=digest(original))
                pack["icons"].append(entry)
            ids={icon["id"] for icon in pack["icons"]}
            css=z.read(source_prefix+f"{source_dir.split('UI')[0]}-icons.css").decode("utf-8")
            css=re.sub(r"/\*.*?\*/","",css,flags=re.S)
            by_id,by_l10n={},{}
            aliases={"sidebars-right":"sidebar-right","edit-theme":"color"} if pack_id=="fluent" else {"new-tab":"plus"}
            for block in re.finditer(r"([^{}]+)\{([^{}]*)\}",css,re.S):
                selectors,body=block.groups()
                image=re.search(r"--menu-image\s*:\s*url\(\s*['\"]?([^)'\"]+)['\"]?\s*\)",body)
                if not image or "/" in image.group(1) or not image.group(1).endswith(".svg"):
                    continue
                icon_id=image.group(1)[:-4]
                if icon_id not in ids:
                    replacement=aliases.get(icon_id)
                    output["unresolvedReferences"].append({"pack":pack_id,"requested":icon_id,"replacement":replacement})
                    if replacement not in ids:continue
                    icon_id=replacement
                # Exact first ID selectors only: do not accidentally use an ID
                # from :not(), an ancestor or a descendant of another widget.
                for selector in selectors.split(","):
                    selector=selector.strip()
                    match=re.match(r"^#([A-Za-z0-9_-]+)(?=\s*$|[:\[])",selector)
                    if match and not re.search(r"[>+~]|\s+#",selector):
                        by_id[match.group(1)]=icon_id
                    for match in re.finditer(r"\[data-l10n-id=['\"]([^'\"]+)['\"]\]",selector):
                        by_l10n[match.group(1)]=icon_id
            # Flattened navigation keeps its own semantic icons in either pack.
            by_id.update({"context-back":"arrow-left","context-forward":"arrow-right",
                          "context-reload":"reload","context-stop":"close",
                          "context_zenMoveToFolder":"folder-open" if pack_id=="fluent" else "folder",
                          "better-zen-folders-move-space":"move-tab"})
            # SharingUtils' Share submenu has no ID; its localization ID is stable.
            by_l10n.setdefault("tab-context-share-url","share")
            # Local glyphs and exact mappings for rows CMI does not cover.
            pack["icons"].extend(local_icons(pack_id, ids))
            by_id.update(local_mapping(LOCAL_BY_ID, pack_id))
            by_l10n.update(local_mapping(LOCAL_BY_L10N, pack_id))
            output["packs"].append(pack)
            by_mod_label={mod:local_mapping(rows, pack_id) for mod, rows in MOD_LABELS.items()}
            output["mappings"][pack_id]={"byId":by_id,"byL10n":by_l10n,"byModLabel":by_mod_label}
    output["localAdditions"]={"fluentGlyphs":sorted(FLUENT_GLYPHS),"zenReferences":sorted(ZEN_REFERENCES)}
    output["transformation"]="Fluent SVG context-fill/context-stroke kept, so icons follow the text colour; fills in prefers-color-scheme style rules replaced by context-fill; contextual opacity replaced by 1. Zen artwork referenced from the installed browser, not copied."
    (ROOT/"assets"/"catalog.json").write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8",newline="\n")
    print(f"Catalogued {sum(len(p['icons']) for p in output['packs'])} icons; {sum(len(m['byId']) for m in output['mappings'].values())} ID mappings.")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("archive",nargs="?",default=str(ROOT/".backup-scratch/upstream/cmi-71750239.zip"))
    args=parser.parse_args()
    build(args.archive)
