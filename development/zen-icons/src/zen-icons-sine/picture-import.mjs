/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Your own pictures, added from the picker: a file from the computer, a picture
// from a web address (downloaded once, never fetched again) or a picture pasted
// from the clipboard. Every picture is saved as a file in the profile's
// zen-icon-packs folder, in the pack "Added Pictures", so it works offline,
// survives restarts and is treated like any other custom icon.

import {
  ADDED_PICTURES_PACK,
  CUSTOM_ICON_DIRECTORY_NAME,
  MAX_CUSTOM_ICON_BYTES,
  customIconId,
} from "../zen/common/emojis/ZenCustomIconPacks.mjs";

export { ADDED_PICTURES_PACK };
// Files and downloads: the same limit as pictures put in the folder by hand.
export const MAX_PICTURE_BYTES = MAX_CUSTOM_ICON_BYTES;
// A bigger picture would need too much memory to read (a small file can hold a
// huge picture). Phone photos are well below this.
export const MAX_PICTURE_SIDE = 8192;
// Icons are shown at about 16 to 32 pixels (twice that on sharp screens), so a
// bigger picture is shrunk to this once, when it is added.
export const STORED_PICTURE_SIDE = 512;
// Below this a picture may look blurry on a sharp screen; it is still added.
export const SMALL_PICTURE_SIDE = 32;
export const DOWNLOAD_TIMEOUT_MS = 20000;
const MAX_NAME_LENGTH = 60;
const FORMATS = "PNG, JPG, WebP, AVIF or ICO";

export class PictureError extends Error {
  constructor(code, detail = null) {
    super(code);
    this.name = "PictureError";
    this.code = code;
    this.detail = detail;
  }
}

const MESSAGES = {
  "not-image": `That isn't a picture Zen Icons can use. Use ${FORMATS}.`,
  svg: `SVG pictures aren't supported. Use ${FORMATS}.`,
  gif: `GIF pictures aren't supported. Use ${FORMATS}.`,
  empty: "That file is empty.",
  "too-big": "That picture is larger than 5 MB.",
  "too-many-pixels": `That picture is larger than ${MAX_PICTURE_SIDE} pixels on a side.`,
  broken: "That picture couldn't be read. It may be damaged.",
  "bad-address": "Enter a web address that starts with https:// or http://.",
  http: (status) => `The website answered with an error (${status}). Nothing was saved.`,
  timeout: `The website took longer than ${DOWNLOAD_TIMEOUT_MS / 1000} seconds. Nothing was saved.`,
  network: "Couldn't reach that address. Check it and your connection.",
  "no-clipboard-picture": "There is no picture on the clipboard. Copy one first, for example with Copy Image.",
  clipboard: "Couldn't read the clipboard.",
  "save-failed": "The picture couldn't be saved in the zen-icon-packs folder of your Zen profile.",
  "not-removable": "Only pictures you added here can be removed here. Remove others from the folder.",
  "remove-failed": "The picture couldn't be removed.",
};

export function pictureErrorMessage(error) {
  const message = MESSAGES[error?.code];
  if (typeof message === "function") return message(error.detail);
  return message ?? MESSAGES["save-failed"];
}

const startsWith = (bytes, signature, offset = 0) =>
  bytes.length >= offset + signature.length &&
  signature.every((byte, index) => bytes[offset + index] === byte);
const ascii = (bytes, start, end) =>
  String.fromCharCode(...bytes.subarray(start, Math.min(end, bytes.length)));

// The type comes from the file's first bytes, never from its name or from what
// a website says it is.
export function pictureType(bytes) {
  if (!bytes?.length) throw new PictureError("empty");
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { ext: ".png", mime: "image/png" };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { ext: ".jpg", mime: "image/jpeg" };
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP")
    return { ext: ".webp", mime: "image/webp" };
  if (ascii(bytes, 4, 8) === "ftyp") {
    const boxSize = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
    const brands = ascii(bytes, 8, Math.min(Math.max(boxSize, 16), 64));
    if (/avi[fs]/.test(brands)) return { ext: ".avif", mime: "image/avif" };
  }
  if (startsWith(bytes, [0, 0, 1, 0]) && bytes.length > 6 && (bytes[4] | (bytes[5] << 8)) > 0)
    return { ext: ".ico", mime: "image/x-icon" };
  if (ascii(bytes, 0, 4) === "GIF8") throw new PictureError("gif");
  const head = ascii(bytes, 0, 1024).replace(/^﻿|^\xEF\xBB\xBF/, "").trimStart();
  if (head.startsWith("<") && /<svg[\s>]/i.test(head)) throw new PictureError("svg");
  throw new PictureError("not-image");
}

export function parseWebAddress(text) {
  let url;
  try {
    url = new URL(String(text ?? "").trim());
  } catch {
    throw new PictureError("bad-address");
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname)
    throw new PictureError("bad-address");
  return url;
}

// "https://example.com/img/Red-Apple.png?x=1" gives "Red-Apple".
export function nameFromAddress(url) {
  const segment = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {}
  return withoutExtension(decoded) || url.hostname.replace(/^www\./, "");
}

export function withoutExtension(filename) {
  const name = String(filename ?? "");
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

// A name that is safe as a file name on Windows, macOS and Linux, and that the
// pack scanner treats as an ordinary picture. Names become the search names.
export function cleanPictureName(value, fallback = "Picture") {
  let name = String(value ?? "")
    .normalize("NFC")
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+/, "");
  name = [...name].slice(0, MAX_NAME_LENGTH).join("").replace(/[.\s]+$/, "");
  if (!name) name = fallback;
  if (RESERVED.test(name) || /^category icon$/i.test(name) || /^icons$/i.test(name))
    name = `${name} Picture`;
  return name;
}

export function pastedPictureName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `Pasted ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
}

// Downloads once: no cookies or other credentials, no referrer, no cache, a
// time limit, and the size limit checked while the bytes arrive.
export async function downloadPicture(
  address,
  {
    fetchImpl = globalThis.fetch,
    AbortControllerImpl = globalThis.AbortController,
    setTimeoutImpl = globalThis.setTimeout,
    clearTimeoutImpl = globalThis.clearTimeout,
    timeoutMs = DOWNLOAD_TIMEOUT_MS,
    maxBytes = MAX_PICTURE_BYTES,
  } = {},
) {
  const url = parseWebAddress(address);
  const controller = new AbortControllerImpl();
  let timedOut = false;
  const timer = setTimeoutImpl(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const failure = (error) =>
    error instanceof PictureError
      ? error
      : new PictureError(timedOut ? "timeout" : "network");
  try {
    let response;
    try {
      response = await fetchImpl(url.href, {
        method: "GET",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "follow",
        headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
        signal: controller.signal,
      });
    } catch (error) {
      throw failure(error);
    }
    if (!response.ok) {
      controller.abort();
      throw new PictureError("http", response.status);
    }
    const declared = Number(response.headers?.get?.("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      controller.abort();
      throw new PictureError("too-big");
    }
    const chunks = [];
    let total = 0;
    try {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) {
          controller.abort();
          throw new PictureError("too-big");
        }
        chunks.push(value);
      }
    } catch (error) {
      throw failure(error);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    let finalUrl = url;
    try {
      finalUrl = new URL(response.url || url.href);
    } catch {}
    return { bytes, url: finalUrl };
  } finally {
    clearTimeoutImpl(timer);
  }
}

// Checks the picture really opens, and shrinks a big one to STORED_PICTURE_SIDE
// (a PNG). A small picture is kept byte for byte. Needs a window for decoding.
export async function preparePicture(win, bytes, { sizeLimit = true } = {}) {
  const type = pictureType(bytes);
  if (sizeLimit && bytes.length > MAX_PICTURE_BYTES) throw new PictureError("too-big");
  const url = win.URL.createObjectURL(new win.Blob([bytes], { type: type.mime }));
  try {
    const image = new win.Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new PictureError("broken"));
      image.src = url;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new PictureError("broken");
    if (Math.max(width, height) > MAX_PICTURE_SIDE) throw new PictureError("too-many-pixels");
    const small = Math.min(width, height) < SMALL_PICTURE_SIDE;
    if (Math.max(width, height) <= STORED_PICTURE_SIDE && bytes.length <= MAX_PICTURE_BYTES)
      return { bytes, ext: type.ext, width, height, shrunk: false, small };
    // Halve step by step, then draw the final size: sharper than one big step.
    const scale = STORED_PICTURE_SIDE / Math.max(width, height);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const canvasOf = (w, h) => {
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = w;
      canvas.height = h;
      return canvas;
    };
    let source = image;
    let sourceWidth = width;
    let sourceHeight = height;
    while (sourceWidth / 2 >= targetWidth && sourceHeight / 2 >= targetHeight) {
      const next = canvasOf(Math.round(sourceWidth / 2), Math.round(sourceHeight / 2));
      const context = next.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, next.width, next.height);
      source = next;
      sourceWidth = next.width;
      sourceHeight = next.height;
    }
    const canvas = canvasOf(targetWidth, targetHeight);
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, targetWidth, targetHeight);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new PictureError("broken");
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      ext: ".png",
      width: targetWidth,
      height: targetHeight,
      shrunk: true,
      small: false,
    };
  } finally {
    win.URL.revokeObjectURL(url);
  }
}

function refuseLinks(paths, isSymlinkFor) {
  for (const path of paths) if (isSymlinkFor(path)) throw new PictureError("save-failed");
}

export function addedPicturesFolder(profileDir, pathUtils) {
  return pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME, ADDED_PICTURES_PACK);
}

// Saves under a new name ("Cat.png", then "Cat 2.png", ...): an existing file is
// never replaced. The bytes are written to a temporary name the scanner ignores
// and then moved into place, so a half-written picture never shows.
export async function savePicture({
  bytes,
  ext,
  name,
  profileDir,
  pathUtils,
  ioUtils,
  isSymlinkFor = () => false,
  random = () => Math.random().toString(36).slice(2),
}) {
  const root = pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME);
  const folder = addedPicturesFolder(profileDir, pathUtils);
  const base = cleanPictureName(name);
  try {
    refuseLinks([root, folder], isSymlinkFor);
    await ioUtils.makeDirectory(folder, { createAncestors: true, ignoreExisting: true });
    refuseLinks([root, folder], isSymlinkFor);
    for (let number = 1; number <= 500; number += 1) {
      const filename = `${number === 1 ? base : `${base} ${number}`}${ext}`;
      const target = pathUtils.join(folder, filename);
      if (await ioUtils.exists(target)) continue;
      const pending = `${target}.zen-icons-partial-${random()}`;
      await ioUtils.write(pending, bytes, { mode: "create" });
      try {
        await ioUtils.move(pending, target, { noOverwrite: true });
      } catch (error) {
        try {
          await ioUtils.remove(pending);
        } catch {}
        if (await ioUtils.exists(target)) continue;
        throw error;
      }
      return {
        filename,
        path: target,
        name: withoutExtension(filename),
        id: customIconId(ADDED_PICTURES_PACK, filename),
      };
    }
  } catch (error) {
    if (error instanceof PictureError) throw error;
  }
  throw new PictureError("save-failed");
}

export function isRemovablePicture(record) {
  return (
    record?.provider === "custom" &&
    record.pack === ADDED_PICTURES_PACK &&
    typeof record.path === "string" &&
    record.path.length > 0 &&
    !/[\\/]/.test(record.path) &&
    record.path !== "." &&
    record.path !== ".."
  );
}

// Removes only a picture added here: a plain file directly in "Added Pictures".
export async function removePicture({
  record,
  profileDir,
  pathUtils,
  ioUtils,
  isSymlinkFor = () => false,
}) {
  if (!isRemovablePicture(record)) throw new PictureError("not-removable");
  const root = pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME);
  const folder = addedPicturesFolder(profileDir, pathUtils);
  const target = pathUtils.join(folder, record.path);
  try {
    refuseLinks([root, folder, target], isSymlinkFor);
    const stat = await ioUtils.stat(target);
    if (stat.type !== "regular") throw new PictureError("not-removable");
    await ioUtils.remove(target);
  } catch (error) {
    if (error instanceof PictureError) throw error;
    throw new PictureError("remove-failed");
  }
}

// Ctrl+V in the picker: a picture on the clipboard wins over text only when the
// text is empty or is just an address (Copy Image puts the picture's address
// there as well). Other text is pasted into the search box as usual.
export function pasteWantsPicture({ hasPicture, text }) {
  if (!hasPicture) return false;
  const value = String(text ?? "").trim();
  return !value || (/^(https?|data|blob|file):/i.test(value) && !/\s/.test(value));
}
