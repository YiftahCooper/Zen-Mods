# Custom icon packs

How to add your own images to Zen Icons, give them names and tags, and sort
them into categories. It is written for people and for AI assistants that make
packs for them. No account, online service or build tool is needed.

## Adding single pictures in the picker

For one picture at a time you don't need this guide: the picker's **Add Your
Own Picture** button adds a file, a picture from a web address (downloaded
once) or a copied picture. Those are redrawn as PNG files (at most 512 pixels)
and saved in a pack named **Added Pictures**, each with a short tag that is
never used again:

```text
zen-icon-packs/
  Added Pictures/
    Red Apple (k3j9x2a8).png
    Pasted 2026-12-07 14.03.22 (m4p7r2sx).png
```

The picker shows them without the tag ("Red Apple"): Zen Icons keeps their
names in `zen-icons-added-pictures.json` in your Zen profile, together with a
fingerprint of each file. Pictures directly in **Added Pictures** are shown
under a category of the same name (not **Other**). Only pictures listed in
that file, and unchanged since, can be removed from the picker (right-click,
**Remove**); a file you put in **Added Pictures** yourself is listed but is
removed in the folder. If that file is damaged, Zen Icons keeps it beside the
new one as `zen-icons-added-pictures.json.damaged-<date>`; pictures added before
keep their names (the tag is dropped) but are then removed in the folder.
Folders you make inside it become categories, as in any
pack. Files you copy into a pack yourself are used as they are.

## Where packs go

In the picker, open **Filter → Open Custom Icons Folder**. This opens (and
creates, if needed) the `zen-icon-packs` folder in your Zen profile.

Each folder directly inside `zen-icon-packs` is a **pack**. The folders inside
a pack are **categories**:

```text
zen-icon-packs/
  My Icons/                  <- a pack
    icons.json               <- optional: names, tags and category icons
    Sports/                  <- a category
      AmericanFootball-NFL.jpg
      baseball.png
    Animals/
      red-panda.webp
    logo.png                 <- no category folder: shown under Other
```

- Images placed loose in `zen-icon-packs` itself are ignored.
- An image in a deeper folder, such as `My Icons/Animals/Fish/trout.png`, is
  shown under its first folder (**Animals**). **Fish** is searchable, but
  there are no sub-categories.
- Images directly in the pack are shown under **Other**, unless `icons.json`
  gives them a category.

The folder is scanned each time the picker opens, so close and reopen the
picker after adding or changing files. Your images appear as **Custom Icons**.

When you unzip a pack you downloaded, copy the pack folder itself into
`zen-icon-packs`, not an extra folder around it. Otherwise the pack becomes a
category and its `icons.json` is ignored:

```text
Right: zen-icon-packs/Travel Pack/icons.json
Wrong: zen-icon-packs/travel-pack-download/Travel Pack/icons.json
```

## Files you can use

- **PNG, JPG/JPEG, WebP, AVIF and ICO**, up to 5 MiB each.
- **SVG and GIF files are not accepted**, and neither is any other type. They
  are skipped without a message. (Zen's own icons and the Lucide icons in the
  picker are SVGs; they are built in and work as normal.)
- Empty files are skipped. A damaged file cannot be shown, but the other
  images in the pack still work.
- Linked files and folders (symbolic links, junctions) are skipped. If
  `zen-icon-packs` itself, or a folder above it, is a link, no custom icons
  load at all.

Images keep their proportions and colours. Wide or tall images are shrunk to
fit a square, not stretched or cropped. Icons are shown at about 16 pixels, so
use simple shapes with good contrast, and trim empty transparent borders: they
make the visible picture smaller. A larger image does not show any bigger. Use
PNG or WebP for transparency; JPG has none.

## Names and search

Without `icons.json`, the file name becomes the icon's name. Dashes,
underscores and changes from lower to upper case become spaces, and words in
capitals stay as they are: `AmericanFootball-NFL.jpg` is shown as
**American Football NFL**.

Search looks at the icon's name, its tags, its categories, and the pack, folder
and file names. Any word you type can match; icons that match more words, or
match the name, come first. So `american`, `nfl`, `sports` or `my icons` all
find the football above.

## icons.json

`icons.json` is optional. It must sit directly in the pack folder
(`zen-icon-packs/My Icons/icons.json`); one in a deeper folder is ignored. It
can be up to 1 MiB. Use valid JSON: double quotes, no comments, no trailing
commas. If it is broken, the pack still loads, with names taken from the files.

```json
{
  "$categories": {
    "Sports": { "icon": "🏅", "aliases": ["sport", "athletics"] }
  },
  "Sports/AmericanFootball-NFL.jpg": {
    "name": "American football",
    "tags": ["gridiron", "touchdown"],
    "categories": ["Games"]
  }
}
```

**Entries for images.** The key is the image's path inside the pack, with
forward slashes. It must match the file exactly, including letter case and
extension. Every field is optional:

- `name`: the name shown in the picker. The words of the file name stay
  searchable.
- `tags`: extra search words. Use real synonyms (for a football: `gridiron`,
  `touchdown`), not popular words that have nothing to do with the picture.
- `categories`: more categories. If the image is in a category folder, that
  folder stays its section in the picker and these only add search words. For
  an image directly in the pack, the first one listed becomes its section.

An image is shown in one section only.

**`$categories`** decorates categories. For each category name:

- `icon`: an emoji or other character, or the path of an image to show beside
  the category name (see [Category icons](#category-icons)).
- `aliases`: other words for the category. Searching for one finds every icon
  in that category.

A category appears only when at least one image is in it; an entry in
`$categories` alone does not create it.

## Categories

- Category names ignore capital letters and extra spaces: `Animals`,
  ` animals ` and `ANIMALS` are one category. Spelling and punctuation still
  count: `Test-Group` and `Test Group` are different.
- Categories with the same name are merged: across your packs, and with the
  built-in categories (a custom **Animals** joins the built-in **Animals**).
- A category called `Default` is shown as **Default (Custom)**, so it is not
  confused with the picker's Default tile.
- Categories are listed alphabetically. During a search, the category holding
  the closest match comes first, and inside each category the best matches come
  first.

### Category icons

Each category shows a small icon beside its name, in the picker and in Filter.
The first of these that works is used:

1. An image named **Category Icon** (PNG, JPG/JPEG, WebP, AVIF or ICO, any
   letter case) directly in the category folder, for example
   `My Icons/Sports/Category Icon.png`. It is not offered as an icon to pick.
   A file with that name anywhere else is neither a category icon nor offered.
2. The `icon` from `$categories`, if it is an image path. It can be relative
   to the pack (`"art/sports.png"`) or a full path on your computer
   (`"C:/Users/Me/Pictures/sports.png"`; in JSON write `/`, or `\\` for each
   backslash). Web addresses, `file://` addresses, network paths, `..` and
   linked files are refused.
3. The `icon` from `$categories`, if it is an emoji or other character.
4. The built-in icon for that category name if there is one, otherwise 🗂️.

Category images have the same 5 MiB limit and must really be one of the
supported image types, whatever their extension says. A full path only works on
computers where that file exists, so use paths inside the pack for packs you
share.

If several packs decorate the same category, the list above still decides
first: a working **Category Icon** image in any pack beats an `icon` from
`$categories` in another pack. Only between entries of the same kind (two
**Category Icon** images, or two `$categories` entries) does the pack whose
name comes last alphabetically win. The aliases from all of them are kept.

## Check your pack

1. Reopen the picker. In Filter, make sure **Custom Icons** and your categories
   are ticked.
2. Search for a word from a file name, then for a tag that is only in
   `icons.json`.
3. Check the category icons in the picker and in Filter.
4. Choose one of your images for a test tab, folder and Space.

If file names work but `icons.json` tags do not, check, in this order: that
`icons.json` is directly in the pack folder, that it is valid JSON, and that
each key matches its file path exactly. Problems with `icons.json` and with
category images are reported in the Browser Console (Ctrl+Shift+J).

## Renaming, removing and sharing

- A chosen image is remembered by its path. If you rename or move the image or
  its pack, choose it again. If a chosen image is missing, tabs and Spaces show
  a plain picture icon and folders show a plain folder; putting the file back
  restores it.
- Before deleting a pack, change the icons that use it.
- `zen-icon-packs` belongs to your Zen profile, not to the mod. Updating or
  removing Zen Icons does not delete it. Include it in your backups.
- To share a pack, share the pack folder with its `icons.json` and images, and
  a note on where the images come from and their licence. Share only images
  you made or may pass on, and no full paths from your own computer.

## Upgrading an Older Local Test Build

This applies only if you used an unpublished test build from before version
0.3.0-rc.4. Those builds kept images in `chrome/sine-mods/zen-icons-local/custom`
inside the profile, a folder that a Sine update replaces.

Before updating such a build, back up that `custom` folder. You can also copy
its contents (the pack folders, not `custom` itself) into `zen-icon-packs`
yourself. From 0.3.0-rc.4 on, Zen Icons copies the old folder into
`zen-icon-packs` once by itself and updates the icons you had chosen from it,
but only if the old folder still exists when the new version first starts. It
never overwrites a different file of the same name: it stops, no custom icons
load, and the Browser Console names the file. Rename or move one of the two
files and reopen the picker.

## Checklist for AI assistants making a pack

- Make one self-contained pack folder. Do not change the user's Zen profile.
- Use only PNG, JPG/JPEG, WebP, AVIF or ICO files under 5 MiB. No SVG or GIF.
- Give each image one clear category folder, and use tags for overlapping
  ideas. Reuse existing category names when icons should merge.
- Put `icons.json` in the pack folder. Check that it is valid JSON and that
  every key names a real file, with the exact letter case.
- Use paths inside the pack for category images, never personal full paths.
- Include a short note on where the images come from and their licence.
- Don't claim the pack was tested in Zen just because the JSON is valid.
