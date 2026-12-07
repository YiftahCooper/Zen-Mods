/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Your own pictures, added from the picker: a file from the computer, a picture
// from a web address (downloaded once, never fetched again) or a picture pasted
// from the clipboard. Every picture is decoded, redrawn as a small static PNG
// and saved in the profile's zen-icon-packs folder, in the pack "Added
// Pictures", so it works offline, survives restarts and is treated like any
// other custom icon.
//
// Each saved picture gets a file name that is never used again ("Red Apple
// (k3j9x2a8).png"), so a tab, folder or Space that used a removed picture
// never shows a different one later. A ledger in the profile records which
// files were added here (with their size and SHA-256), and only those can be
// removed from the picker.

import {
  ADDED_PICTURES_PACK,
  CUSTOM_ICON_DIRECTORY_NAME,
  MAX_CUSTOM_ICON_BYTES,
  customIconId,
} from "../zen/common/emojis/ZenCustomIconPacks.mjs";

export { ADDED_PICTURES_PACK };
// Files and downloads: the same limit as pictures put in the folder by hand.
export const MAX_PICTURE_BYTES = MAX_CUSTOM_ICON_BYTES;
// The clipboard holds a copy the system made (usually an uncompressed PNG), so
// a picture copied from a page is often much larger than the original file.
export const MAX_CLIPBOARD_BYTES = 32 * 1024 * 1024;
// Decoding needs four bytes per pixel: 4096 × 4096 is 64 MB. Phone photos
// (12 to 16 megapixels) fit; a long thin picture may be up to 8192 long.
export const MAX_PICTURE_PIXELS = 4096 * 4096;
export const MAX_PICTURE_SIDE = 8192;
// Icons are shown at about 16 to 32 pixels (twice that on sharp screens), so a
// bigger picture is shrunk to this once, when it is added.
export const STORED_PICTURE_SIDE = 512;
// Below this a picture may look blurry on a sharp screen; it is still added.
export const SMALL_PICTURE_SIDE = 32;
export const DOWNLOAD_TIMEOUT_MS = 20000;
export const MAX_REDIRECTS = 5;
export const LEDGER_FILENAME = "zen-icons-added-pictures.json";
const MAX_NAME_LENGTH = 60;
const FORMATS = "PNG, JPG, WebP, AVIF or ICO";
const megabytes = (bytes) => Math.round(bytes / (1024 * 1024));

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
  "too-big": (limit) => `That picture is larger than ${megabytes(limit ?? MAX_PICTURE_BYTES)} MB.`,
  "too-many-pixels":
    `That picture is too large. The limit is ${MAX_PICTURE_PIXELS / 1024 / 1024} megapixels ` +
    `(for example 4096 × 4096) and ${MAX_PICTURE_SIDE} pixels on a side.`,
  broken: "That picture couldn't be read. It may be damaged.",
  "bad-address": "Enter a web address that starts with https:// or http://.",
  credentials: "Web addresses with a user name or password can't be used.",
  "blocked-address":
    "That address is on this computer or your local network. Only public websites can be used.",
  unverified:
    "Zen Icons couldn't confirm that the address is a public website (for example because a proxy is in use), " +
    "so nothing was downloaded. Save the picture and add it with From a File… instead.",
  "bad-redirect": "The website sent the download on to an address Zen Icons doesn't follow. Nothing was saved.",
  http: (status) => `The website answered with an error (${status}). Nothing was saved.`,
  timeout: `The website took longer than ${DOWNLOAD_TIMEOUT_MS / 1000} seconds. Nothing was saved.`,
  network: "Couldn't reach that address. Check it and your connection.",
  "no-clipboard-picture": "There is no picture on the clipboard. Copy one first, for example with Copy Image.",
  clipboard: "Couldn't read the clipboard.",
  busy: "Another picture is still being added. Try again in a moment.",
  cancelled: "Stopped. Nothing was saved.",
  "save-failed": "The picture couldn't be saved in the zen-icon-packs folder of your Zen profile.",
  "not-removable": "Only pictures you added here can be removed here. Remove others from the folder.",
  changed: "That picture's file was changed after it was added, so it wasn't removed. Remove it from the folder instead.",
  "remove-failed": "The picture couldn't be removed.",
  "ledger-unreadable":
    "Zen Icons couldn't read or set aside its list of added pictures (zen-icons-added-pictures.json in your " +
    "Zen profile), so it can't add or remove pictures now. Check that the file and the profile folder can be written.",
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
const uint32 = (bytes, at) =>
  ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

// AVIF: an ISO-BMFF "ftyp" box whose major brand or one of its compatible
// brands (each four bytes, after the minor version) is "avif" or "avis".
function isAvif(bytes) {
  if (bytes.length < 16 || ascii(bytes, 4, 8) !== "ftyp") return false;
  const boxSize = uint32(bytes, 0);
  if (boxSize < 16 || boxSize % 4 !== 0) return false;
  const end = Math.min(boxSize, bytes.length, 256);
  const brands = [ascii(bytes, 8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(bytes, at, at + 4));
  return brands.some((brand) => brand === "avif" || brand === "avis");
}

// The type comes from the file's first bytes, never from its name or from what
// a website says it is.
export function pictureType(bytes) {
  if (!bytes?.length) throw new PictureError("empty");
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { ext: ".png", mime: "image/png" };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { ext: ".jpg", mime: "image/jpeg" };
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP")
    return { ext: ".webp", mime: "image/webp" };
  if (isAvif(bytes)) return { ext: ".avif", mime: "image/avif" };
  if (startsWith(bytes, [0, 0, 1, 0]) && bytes.length > 6 && (bytes[4] | (bytes[5] << 8)) > 0)
    return { ext: ".ico", mime: "image/x-icon" };
  if (ascii(bytes, 0, 4) === "GIF8") throw new PictureError("gif");
  const head = ascii(bytes, 0, 1024).replace(/^﻿|^\xEF\xBB\xBF/, "").trimStart();
  if (head.startsWith("<") && /<svg[\s>]/i.test(head)) throw new PictureError("svg");
  throw new PictureError("not-image");
}

// --- Web addresses -----------------------------------------------------------

function webAddress(text, invalidCode) {
  let url;
  try {
    url = new URL(String(text ?? "").trim());
  } catch {
    throw new PictureError(invalidCode);
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname)
    throw new PictureError(invalidCode);
  if (url.username || url.password) throw new PictureError("credentials");
  return url;
}

export function parseWebAddress(text) {
  return webAddress(text, "bad-address");
}

// A redirect's Location, relative to the address that sent it.
export function redirectTarget(location, from) {
  let url;
  try {
    url = new URL(String(location ?? ""), from);
  } catch {
    throw new PictureError("bad-redirect");
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname)
    throw new PictureError("bad-redirect");
  if (url.username || url.password) throw new PictureError("bad-redirect");
  return url;
}

export function isLocalHostName(host) {
  const name = String(host ?? "").toLowerCase().replace(/\.$/, "");
  return !name || name === "localhost" || name.endsWith(".localhost");
}

function ipv4Parts(text) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every((part) => part <= 255) ? parts : null;
}

// Every IPv4 range IANA's special-purpose registry lists as not globally
// reachable, plus multicast.
function publicIPv4([a, b, c]) {
  return !(
    a === 0 || // "this network"
    a === 10 || // private
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // shared address space (carrier NAT)
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 0 && c === 0) || // protocol assignments
    (a === 192 && b === 0 && c === 2) || // documentation (TEST-NET-1)
    (a === 192 && b === 88 && c === 99) || // old 6to4 relays
    (a === 192 && b === 168) || // private
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 198 && b === 51 && c === 100) || // documentation (TEST-NET-2)
    (a === 203 && b === 0 && c === 113) || // documentation (TEST-NET-3)
    a >= 224 // multicast, reserved and broadcast
  );
}

function ipv6Groups(text) {
  let value = text.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  let tail = [];
  if (v4) {
    const parts = ipv4Parts(v4[1]);
    if (!parts) return null;
    tail = [(parts[0] << 8) | parts[1], (parts[2] << 8) | parts[3]];
    value = value.slice(0, -v4[1].length);
    if (value.endsWith(":") && !value.endsWith("::")) value = value.slice(0, -1);
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parse = (half) => (half ? half.split(":").map((group) => parseInt(group, 16)) : []);
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];
  const missing = 8 - head.length - rest.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const groups = [...head, ...Array(missing).fill(0), ...rest, ...tail];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff)
    ? groups
    : null;
}

// True only for an address on the public internet: not this computer
// (loopback), not a local network (private, unique-local, link-local), not
// multicast or reserved. Anything that can't be parsed is not public.
export function isPublicAddress(address) {
  const text = String(address ?? "").trim();
  const v4 = ipv4Parts(text);
  if (v4) return publicIPv4(v4);
  const g = ipv6Groups(text);
  if (!g) return false;
  if (g.every((x) => x === 0)) return false; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return false; // ::1
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible addresses: judge the IPv4 part.
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0))
    return publicIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]);
  // NAT64 (64:ff9b::/96) carries an IPv4 address too; the local-use NAT64
  // prefix 64:ff9b:1::/48 is not global (left out below, outside 2000::/3).
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0))
    return publicIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]);
  // Only global unicast (2000::/3) is public. This leaves out unique-local,
  // link-local, site-local, multicast, discard-only (100::/64), SRv6 (5f00::/16)
  // and the rest of the unassigned space.
  if ((g[0] & 0xe000) !== 0x2000) return false;
  if (g[0] === 0x2001 && g[1] < 0x0200) return false; // IETF protocol assignments 2001::/23 (Teredo, benchmarking, ORCHID)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2002) return false; // 6to4
  if ((g[0] & 0xfff0) === 0x3ff0) return false; // documentation 3fff::/20
  return true;
}

// Checks one address before anything is sent to it: the host must not be a
// local name, and every address it resolves to must be public. `resolve`
// returns the host's addresses; `allowOrigin` is for tests only (see the
// runtime: it comes from an environment variable, never from a setting).
export function createAddressCheck({ resolve, allowOrigin = null }) {
  return async (url, { signal = null } = {}) => {
    if (allowOrigin && url.origin === allowOrigin) return;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isLocalHostName(host)) throw new PictureError("blocked-address");
    let addresses;
    try {
      addresses = await resolve(host, { signal });
    } catch (error) {
      if (error instanceof PictureError && error.code === "cancelled") throw error;
      throw new PictureError("network");
    }
    if (!addresses?.length) throw new PictureError("network");
    if (!addresses.every(isPublicAddress)) throw new PictureError("blocked-address");
  };
}

// After connecting, before any of the response is used: the address actually
// connected to must be public too. If it can't be known (a proxy other than
// "direct" was used, or Firefox gives no address), the download is refused
// rather than trusted. `allowed` is the test-only origin (see above).
export function checkConnectedPeer({ remote, proxyType = null, allowed = false }) {
  if (allowed) return;
  if (proxyType && proxyType !== "direct") throw new PictureError("unverified");
  if (!remote) throw new PictureError("unverified");
  if (!isPublicAddress(remote)) throw new PictureError("blocked-address");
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

// Windows device names, also with an extension ("NUL.backup.png") and with the
// superscript digits Windows treats as digits ("COM¹").
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;

// A name that is safe as a file name on Windows, macOS and Linux, and that the
// pack scanner treats as an ordinary picture. It is also the name shown and
// searched for.
export function cleanPictureName(value, fallback = "Picture") {
  let name = String(value ?? "")
    .normalize("NFC")
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+/, "");
  name = [...name].slice(0, MAX_NAME_LENGTH).join("").replace(/[.\s]+$/, "");
  if (!name) name = fallback;
  const dot = name.indexOf(".");
  const stem = (dot < 0 ? name : name.slice(0, dot)).trim();
  if (RESERVED.test(stem)) name = `${stem} Picture${dot < 0 ? "" : name.slice(dot)}`;
  if (/^category icon$/i.test(name) || /^icons$/i.test(name)) name = `${name} Picture`;
  return name;
}

export function pastedPictureName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `Pasted ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
}

// --- Downloading -------------------------------------------------------------

class Redirect {
  constructor(location) {
    this.location = location;
  }
}

// Downloads once, one hop at a time: redirects are not followed blindly; each
// new address is checked like the first (http or https only, no user name or
// password, a public address) before anything is sent to it. The transport
// sends no cookies, credentials or referrer and skips the cache (see
// picture-network.mjs). The download stops as soon as the declared size or the
// bytes received pass the limit, or after the time limit.
//
// transport(url, {signal, onStart, onData}) makes one request and must not
// follow redirects. onStart({status, contentLength, location}) and
// onData(chunk) may throw: the transport then stops the request and rejects
// with that error. It must also stop and reject when `signal` aborts.
export async function downloadPicture(
  address,
  {
    transport,
    checkAddress,
    signal = null,
    AbortControllerImpl = globalThis.AbortController,
    setTimeoutImpl = globalThis.setTimeout,
    clearTimeoutImpl = globalThis.clearTimeout,
    timeoutMs = DOWNLOAD_TIMEOUT_MS,
    maxBytes = MAX_PICTURE_BYTES,
    maxRedirects = MAX_REDIRECTS,
  } = {},
) {
  let url = parseWebAddress(address);
  const controller = new AbortControllerImpl();
  let reason = null;
  const stop = (why) => {
    reason ??= why;
    controller.abort();
  };
  const onCancel = () => stop("cancelled");
  if (signal?.aborted) throw new PictureError("cancelled");
  signal?.addEventListener?.("abort", onCancel);
  const timer = setTimeoutImpl(() => stop("timeout"), timeoutMs);
  // A stop for time or cancellation explains whatever error it caused.
  const failure = (error) => {
    if (reason) return new PictureError(reason);
    if (error instanceof PictureError) return error;
    return new PictureError("network");
  };
  try {
    for (let hop = 0; ; hop += 1) {
      // A stalled name lookup must not outlive the time limit or a cancel:
      // the check gets the signal (the resolver cancels its lookup), and the
      // wait itself ends when the signal aborts.
      await Promise.race([
        checkAddress(url, { signal: controller.signal }),
        new Promise((resolve, reject) => {
          if (controller.signal.aborted) reject(new PictureError("cancelled"));
          controller.signal.addEventListener("abort", () => reject(new PictureError("cancelled")), { once: true });
        }),
      ]).catch((error) => {
        throw failure(error);
      });
      if (reason) throw new PictureError(reason);
      const chunks = [];
      let total = 0;
      try {
        await transport(url, {
          signal: controller.signal,
          onStart({ status, contentLength, location }) {
            if (status >= 300 && status < 400 && location) throw new Redirect(location);
            if (status < 200 || status >= 300) throw new PictureError("http", status);
            if (Number.isFinite(contentLength) && contentLength > maxBytes)
              throw new PictureError("too-big", maxBytes);
          },
          onData(chunk) {
            total += chunk.length;
            if (total > maxBytes) throw new PictureError("too-big", maxBytes);
            chunks.push(chunk);
          },
        });
      } catch (error) {
        if (!(error instanceof Redirect)) throw failure(error);
        if (hop >= maxRedirects) throw new PictureError("bad-redirect");
        url = redirectTarget(error.location, url);
        continue;
      }
      if (reason) throw new PictureError(reason);
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return { bytes, url };
    }
  } finally {
    clearTimeoutImpl(timer);
    signal?.removeEventListener?.("abort", onCancel);
  }
}

// --- Decoding ----------------------------------------------------------------

// Decodes the picture for real (not just its size) and redraws it as a static
// PNG of at most STORED_PICTURE_SIDE pixels: this also drops animation and
// any metadata (location, camera). The pixel limit is checked from the
// picture's header, before the full decode. Needs a window for decoding.
export async function preparePicture(win, bytes, { maxBytes = MAX_PICTURE_BYTES } = {}) {
  const type = pictureType(bytes);
  if (bytes.length > maxBytes) throw new PictureError("too-big", maxBytes);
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
    if (Math.max(width, height) > MAX_PICTURE_SIDE || width * height > MAX_PICTURE_PIXELS)
      throw new PictureError("too-many-pixels");
    try {
      await image.decode();
    } catch {
      throw new PictureError("broken");
    }
    const scale = Math.min(1, STORED_PICTURE_SIDE / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const canvasOf = (w, h) => {
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = w;
      canvas.height = h;
      return canvas;
    };
    // Halve step by step, then draw the final size: sharper than one big step.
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
    if (!blob?.size) throw new PictureError("broken");
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      ext: ".png",
      width: targetWidth,
      height: targetHeight,
      originalWidth: width,
      originalHeight: height,
      shrunk: scale < 1,
      small: Math.min(width, height) < SMALL_PICTURE_SIDE,
    };
  } finally {
    win.URL.revokeObjectURL(url);
  }
}

// --- The ledger: which files were added here ---------------------------------

const emptyLedger = () => ({ version: 1, pictures: {}, removed: [] });
const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isFilename = (name) => typeof name === "string" && name.length > 0 && !/[\\/]/.test(name);

export function ledgerPath(profileDir, pathUtils) {
  return pathUtils.join(profileDir, LEDGER_FILENAME);
}

// The ledger as written by this mod, or null if anything about it is off. Only
// this mod writes the file, so a ledger that doesn't match exactly is treated
// as damaged as a whole, never trusted in part.
export function validLedger(value) {
  if (!isPlainObject(value) || value.version !== 1) return null;
  if (!isPlainObject(value.pictures) || !Array.isArray(value.removed)) return null;
  const ledger = emptyLedger();
  for (const [filename, entry] of Object.entries(value.pictures)) {
    if (
      !isFilename(filename) || !isPlainObject(entry) ||
      typeof entry.label !== "string" || !Number.isSafeInteger(entry.size) || entry.size < 0 ||
      typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256) ||
      (entry.added != null && typeof entry.added !== "string")
    )
      return null;
    ledger.pictures[filename] = {
      label: entry.label, size: entry.size, sha256: entry.sha256, added: entry.added ?? null,
    };
  }
  if (!value.removed.every(isFilename)) return null;
  ledger.removed = [...value.removed];
  return ledger;
}

// Reads the ledger. No file is a new, empty ledger. A file that can't be read
// or isn't a valid ledger comes back empty with `problem` set ("unreadable" or
// "damaged"): it owns nothing, so nothing can be removed, and it is never
// written over (see ledgerForChange).
export async function readLedger({ profileDir, pathUtils, ioUtils }) {
  const path = ledgerPath(profileDir, pathUtils);
  let text;
  try {
    if (!(await ioUtils.exists(path))) return emptyLedger();
  } catch {
    return { ...emptyLedger(), problem: "unreadable" };
  }
  try {
    text = await ioUtils.readUTF8(path);
  } catch {
    return { ...emptyLedger(), problem: "damaged" };
  }
  let ledger = null;
  try {
    ledger = validLedger(JSON.parse(text));
  } catch {}
  return ledger ?? { ...emptyLedger(), problem: "damaged" };
}

async function writeLedger(ledger, { profileDir, pathUtils, ioUtils }) {
  const path = ledgerPath(profileDir, pathUtils);
  const { problem, ...clean } = ledger;
  await ioUtils.writeUTF8(path, JSON.stringify(clean, null, 1), { tmpPath: `${path}.tmp` });
}

// A file name this mod gives a saved picture: "<label> (<8-letter tag>).png".
export const ADDED_PICTURE_NAME = /^(.+) \(([a-km-z2-9]{8})\)\.png$/;

// The ledger, ready to be changed (only inside withLedger). A damaged ledger is
// kept beside it as "<name>.damaged-<time>" and replaced by a safe minimum
// rebuilt from the folder: every file with a tag-shaped name keeps its name
// reserved (never reused), but none is marked as added here, so none can be
// removed from the picker. A ledger that can't be read or set aside stops the
// change with a plain message.
async function ledgerForChange(files, { now = () => new Date() } = {}) {
  const ledger = await readLedger(files);
  if (!ledger.problem) return ledger;
  if (ledger.problem !== "damaged") throw new PictureError("ledger-unreadable");
  const { profileDir, pathUtils, ioUtils } = files;
  const path = ledgerPath(profileDir, pathUtils);
  const stamp = now().toISOString().replace(/[:.]/g, "-");
  try {
    await ioUtils.move(path, `${path}.damaged-${stamp}`, { noOverwrite: true });
  } catch {
    throw new PictureError("ledger-unreadable");
  }
  const rebuilt = emptyLedger();
  try {
    const folder = addedPicturesFolder(profileDir, pathUtils);
    if (await ioUtils.exists(folder)) {
      for (const child of await ioUtils.getChildren(folder)) {
        const name = child.split(/[\\/]/).at(-1);
        if (ADDED_PICTURE_NAME.test(name)) rebuilt.removed.push(name);
      }
    }
    await writeLedger(rebuilt, files);
  } catch {
    throw new PictureError("ledger-unreadable");
  }
  console.warn(`Zen Icons: the list of added pictures was damaged; it was kept as ${LEDGER_FILENAME}.damaged-${stamp} and a new one was started.`);
  return rebuilt;
}

// Saves and removals in this window run one after another.
let ledgerQueue = Promise.resolve();
function withLedger(work) {
  const run = ledgerQueue.then(work, work);
  ledgerQueue = run.catch(() => {});
  return run;
}

function refuseLinks(paths, isSymlinkFor) {
  for (const path of paths) if (isSymlinkFor(path)) throw new PictureError("save-failed");
}

export function addedPicturesFolder(profileDir, pathUtils) {
  return pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME, ADDED_PICTURES_PACK);
}

const TOKEN_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export function randomToken(cryptoImpl = globalThis.crypto, length = 8) {
  const values = cryptoImpl.getRandomValues(new Uint8Array(length));
  return [...values].map((value) => TOKEN_ALPHABET[value % TOKEN_ALPHABET.length]).join("");
}

export async function sha256Hex(bytes, cryptoImpl = globalThis.crypto) {
  const digest = new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes));
  return [...digest].map((value) => value.toString(16).padStart(2, "0")).join("");
}

const cancelledError = () => new PictureError("cancelled");

// File names are limited to 255 bytes on Linux and macOS. The label is cut
// (whole characters) so "<label> (<tag>).png" fits, in both the composed form
// and the decomposed form macOS may store.
const MAX_FILENAME_BYTES = 255;
const TAG_SUFFIX_BYTES = " (12345678).png".length;
const utf8Length = (text) => new TextEncoder().encode(text).length;
export function fitLabelToFileName(label, reservedBytes = TAG_SUFFIX_BYTES) {
  const fits = (text) =>
    Math.max(utf8Length(text), utf8Length(text.normalize("NFD"))) + reservedBytes <= MAX_FILENAME_BYTES;
  const chars = [...label];
  while (chars.length > 1 && !fits(chars.join(""))) chars.pop();
  return chars.join("").replace(/[.\s]+$/, "") || "Picture";
}

// Saves under a new file name, "<name> (<token>).png", that has never been used
// (not on disk, not in the ledger, not removed before), and records it in the
// ledger. The bytes are written to a short temporary name the scanner ignores
// and moved into place, so a half-written picture never shows; on any failure
// the temporary file and the picture are removed again. A cancel (window or
// mod closed) stops it up to the final move.
export async function savePicture({
  bytes,
  name,
  profileDir,
  pathUtils,
  ioUtils,
  isSymlinkFor = () => false,
  token = () => randomToken(),
  digest = (data) => sha256Hex(data),
  signal = null,
  now = () => new Date(),
}) {
  const files = { profileDir, pathUtils, ioUtils };
  const root = pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME);
  const folder = addedPicturesFolder(profileDir, pathUtils);
  const label = fitLabelToFileName(cleanPictureName(name));
  const sha256 = await digest(bytes);
  return withLedger(async () => {
    if (signal?.aborted) throw cancelledError();
    const ledger = await ledgerForChange(files, { now });
    const used = new Set([...Object.keys(ledger.pictures), ...ledger.removed].map((n) => n.toLowerCase()));
    let pending = null;
    let target = null;
    let moved = false;
    try {
      refuseLinks([root, folder], isSymlinkFor);
      await ioUtils.makeDirectory(folder, { createAncestors: true, ignoreExisting: true });
      refuseLinks([root, folder], isSymlinkFor);
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const id = token();
        const filename = `${label} (${id}).png`;
        if (used.has(filename.toLowerCase())) continue;
        const candidate = pathUtils.join(folder, filename);
        if (await ioUtils.exists(candidate)) continue;
        if (signal?.aborted) throw cancelledError();
        target = candidate;
        pending = pathUtils.join(folder, `.adding-${id}.tmp`);
        await ioUtils.write(pending, bytes, { mode: "create" });
        if (signal?.aborted) throw cancelledError();
        await ioUtils.move(pending, target, { noOverwrite: true });
        moved = true;
        pending = null;
        ledger.pictures[filename] = { label, size: bytes.length, sha256, added: now().toISOString() };
        await writeLedger(ledger, files);
        return { filename, path: target, name: label, id: customIconId(ADDED_PICTURES_PACK, filename) };
      }
    } catch (error) {
      if (pending) {
        try {
          await ioUtils.remove(pending, { ignoreAbsent: true });
        } catch {}
      }
      // Saved but not recorded: take it away again, or it could never be
      // removed from the picker.
      if (moved && target) {
        try {
          await ioUtils.remove(target, { ignoreAbsent: true });
        } catch {}
      }
      if (error instanceof PictureError) throw error;
    }
    throw new PictureError("save-failed");
  });
}

// The shape of a picture added here: a file directly in "Added Pictures".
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

// Added here, according to the ledger: only these can be removed in the picker.
export function ownsPicture(ledger, record) {
  return isRemovablePicture(record) && Object.hasOwn(ledger?.pictures ?? {}, record.path);
}

// Removes a picture added here. The ledger is read again, the file is first
// moved to a hidden name in the same folder (one atomic rename), and only that
// moved file is checked: it must be the one that was saved (same size and
// SHA-256). Then the ledger is updated and the moved file deleted. If the check
// or the ledger update fails, the file is moved back. So a file someone puts
// in its place during the check is never deleted, and a failure never leaves
// the picture gone. A file already gone (removed in another window) only
// leaves the ledger.
export async function removePicture({
  record,
  profileDir,
  pathUtils,
  ioUtils,
  isSymlinkFor = () => false,
  digest = (data) => sha256Hex(data),
  token = () => randomToken(),
}) {
  if (!isRemovablePicture(record)) throw new PictureError("not-removable");
  const files = { profileDir, pathUtils, ioUtils };
  return withLedger(async () => {
    const ledger = await ledgerForChange(files);
    const entry = ledger.pictures[record.path];
    if (!entry) throw new PictureError("not-removable");
    const root = pathUtils.join(profileDir, CUSTOM_ICON_DIRECTORY_NAME);
    const folder = addedPicturesFolder(profileDir, pathUtils);
    const target = pathUtils.join(folder, record.path);
    const staged = pathUtils.join(folder, `.removing-${token()}.tmp`);
    let isStaged = false;
    const putBack = async () => {
      if (!isStaged) return;
      try {
        await ioUtils.move(staged, target, { noOverwrite: true });
        isStaged = false;
      } catch {}
    };
    try {
      refuseLinks([root, folder, target], isSymlinkFor);
      if (await ioUtils.exists(target)) {
        await ioUtils.move(target, staged, { noOverwrite: true });
        isStaged = true;
        refuseLinks([staged], isSymlinkFor);
        const stat = await ioUtils.stat(staged);
        if (stat.type !== "regular" || stat.size !== entry.size) throw new PictureError("changed");
        if ((await digest(await ioUtils.read(staged))) !== entry.sha256) throw new PictureError("changed");
      }
      delete ledger.pictures[record.path];
      if (!ledger.removed.includes(record.path)) ledger.removed.push(record.path);
      await writeLedger(ledger, files);
    } catch (error) {
      await putBack();
      if (error instanceof PictureError) throw error;
      throw new PictureError("remove-failed");
    }
    // Recorded as removed: delete the hidden copy. If that fails, the file
    // stays hidden (the scanner ignores it) and the picture is still gone.
    if (isStaged) {
      try {
        await ioUtils.remove(staged);
      } catch {}
    }
    return { label: entry.label };
  });
}

// Ctrl+V outside a text field: a picture on the clipboard wins over text only
// when the text is empty or is just an address (Copy Image puts the picture's
// address there as well). In a text field, any text wins.
export function pasteWantsPicture({ hasPicture, text, inTextField = false }) {
  if (!hasPicture) return false;
  const value = String(text ?? "").trim();
  if (!value) return true;
  if (inTextField) return false;
  return /^(https?|data|blob|file):/i.test(value) && !/\s/.test(value);
}
