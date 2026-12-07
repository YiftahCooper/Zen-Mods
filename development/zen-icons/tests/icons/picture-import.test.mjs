import assert from "node:assert/strict";
import test from "node:test";

import {
  ADDED_PICTURES_PACK,
  MAX_PICTURE_BYTES,
  PictureError,
  cleanPictureName,
  downloadPicture,
  isRemovablePicture,
  nameFromAddress,
  parseWebAddress,
  pasteWantsPicture,
  pastedPictureName,
  pictureErrorMessage,
  pictureType,
  removePicture,
  savePicture,
} from "../../src/zen-icons-sine/picture-import.mjs";
import { buildCustomIconCatalog } from "../../src/zen/common/emojis/ZenCustomIconPacks.mjs";

const bytes = (...values) => new Uint8Array(values.flat());
const text = (value) => [...new TextEncoder().encode(value)];
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0, 0, 0, 13]);

const code = (fn) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof PictureError, `not a PictureError: ${error}`);
    return error.code;
  }
  return null;
};
const asyncCode = async (promise) => {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof PictureError, `not a PictureError: ${error}`);
    return error.code;
  }
  return null;
};

test("the picture type comes from the first bytes, not the name", () => {
  assert.equal(pictureType(PNG).ext, ".png");
  assert.equal(pictureType(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0])).ext, ".jpg");
  assert.equal(pictureType(bytes(text("RIFF"), [0, 0, 0, 0], text("WEBPVP8 "))).ext, ".webp");
  assert.equal(pictureType(bytes([0, 0, 0, 0x1c], text("ftypavif"), [0, 0, 0, 0], text("mif1avif"))).ext, ".avif");
  assert.equal(pictureType(bytes([0, 0, 0, 0x20], text("ftypmif1"), [0, 0, 0, 0], text("mif1avifmiaf"))).ext, ".avif");
  assert.equal(pictureType(bytes([0, 0, 1, 0, 1, 0, 16, 16])).ext, ".ico");
  assert.equal(code(() => pictureType(bytes(text("GIF89a")))), "gif");
  assert.equal(code(() => pictureType(bytes(text('﻿  <?xml version="1.0"?><svg xmlns="x">')))), "svg");
  assert.equal(code(() => pictureType(bytes(text("<!doctype html><title>Not found</title>")))), "not-image");
  assert.equal(code(() => pictureType(bytes([0, 0, 1, 0, 0, 0]))), "not-image", "an icon file with no pictures");
  assert.equal(code(() => pictureType(bytes([0, 0, 0, 0x18], text("ftypmp42")))), "not-image", "a video");
  assert.equal(code(() => pictureType(new Uint8Array())), "empty");
});

test("only http and https addresses are downloaded", () => {
  assert.equal(parseWebAddress("  https://example.com/a.png ").href, "https://example.com/a.png");
  assert.equal(parseWebAddress("http://example.com/a").protocol, "http:");
  for (const value of ["", "example.com/a.png", "file:///etc/passwd", "javascript:alert(1)",
    "chrome://browser/content/browser.xhtml", "data:image/png;base64,AAAA", "ftp://example.com/a.png"])
    assert.equal(code(() => parseWebAddress(value)), "bad-address", value);
});

test("names come from the address, the file or the time of pasting", () => {
  assert.equal(nameFromAddress(new URL("https://example.com/img/Red-Apple.png?x=1#y")), "Red-Apple");
  assert.equal(nameFromAddress(new URL("https://example.com/%D7%AA%D7%A4%D7%95%D7%97.webp")), "תפוח");
  assert.equal(nameFromAddress(new URL("https://www.example.com/")), "example.com");
  assert.equal(nameFromAddress(new URL("https://example.com/bad%E0%A4%A.png")), "bad%E0%A4%A");
  assert.equal(pastedPictureName(new Date(2026, 11, 7, 9, 5, 3)), "Pasted 2026-12-07 09.05.03");
});

test("names are safe file names on every system", () => {
  assert.equal(cleanPictureName('a<b>c:d"e/f\\g|h?i*j'), "a b c d e f g h i j");
  assert.equal(cleanPictureName("  ..hidden.  "), "hidden");
  assert.equal(cleanPictureName("CON"), "CON Picture");
  assert.equal(cleanPictureName("lpt1"), "lpt1 Picture");
  assert.equal(cleanPictureName("Category Icon"), "Category Icon Picture");
  assert.equal(cleanPictureName("icons"), "icons Picture");
  assert.equal(cleanPictureName(""), "Picture");
  assert.equal(cleanPictureName("\u0000\u0007"), "Picture");
  assert.equal([...cleanPictureName("😀".repeat(80))].length, 60);
  assert.equal(cleanPictureName("Line\nbreak\ttab"), "Line break tab");
});

function fakeResponse({ status = 200, chunks = [PNG], length = null, url = "https://example.com/a.png", failAt = -1 } = {}) {
  let index = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name) => (name === "content-length" && length !== null ? String(length) : null) },
    body: {
      getReader: () => ({
        async read() {
          if (index === failAt) throw Object.assign(Error("aborted"), { name: "AbortError" });
          if (index >= chunks.length) return { done: true };
          return { done: false, value: chunks[index++] };
        },
      }),
    },
  };
}

function controls() {
  const timers = [];
  let aborted = false;
  return {
    timers,
    get aborted() { return aborted; },
    options: {
      AbortControllerImpl: class {
        constructor() { this.signal = { get aborted() { return aborted; } }; }
        abort() { aborted = true; }
      },
      setTimeoutImpl: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      clearTimeoutImpl: (id) => { timers[id - 1].cleared = true; },
    },
  };
}

test("a download sends no cookies, no referrer and skips the cache", async () => {
  const c = controls();
  let request;
  const result = await downloadPicture("https://example.com/img/cat.png", {
    ...c.options,
    fetchImpl: async (url, init) => { request = { url, init }; return fakeResponse({ chunks: [PNG.subarray(0, 5), PNG.subarray(5)], url: "https://cdn.example.com/cat.png" }); },
  });
  assert.deepEqual([...result.bytes], [...PNG]);
  assert.equal(result.url.href, "https://cdn.example.com/cat.png", "the address after redirects");
  assert.equal(request.url, "https://example.com/img/cat.png");
  assert.equal(request.init.credentials, "omit");
  assert.equal(request.init.referrerPolicy, "no-referrer");
  assert.equal(request.init.cache, "no-store");
  assert.equal(request.init.redirect, "follow");
  assert.equal(c.timers[0].ms, 20000);
  assert.equal(c.timers[0].cleared, true, "the time limit is cleared");
});

test("a download stops at 5 MB, on errors and after the time limit", async () => {
  const run = (response, extra = {}) => {
    const c = controls();
    return { c, promise: downloadPicture("https://example.com/a.png", { ...c.options, fetchImpl: async () => response(c), ...extra }) };
  };
  let r = run(() => fakeResponse({ status: 404 }));
  const error = await r.promise.catch((e) => e);
  assert.equal(error.code, "http");
  assert.match(pictureErrorMessage(error), /\(404\)/);

  r = run(() => fakeResponse({ length: MAX_PICTURE_BYTES + 1 }));
  assert.equal(await asyncCode(r.promise), "too-big");
  assert.equal(r.c.aborted, true, "the declared size alone stops it");

  const big = new Uint8Array(1024 * 1024);
  r = run(() => fakeResponse({ chunks: [PNG, big, big, big, big, big] }));
  assert.equal(await asyncCode(r.promise), "too-big");
  assert.equal(r.c.aborted, true, "stopped while the bytes arrive");

  r = run(() => fakeResponse({ chunks: [PNG, ...Array(4).fill(big)], length: null }));
  assert.equal((await r.promise).bytes.length, PNG.length + 4 * big.length, "just under the limit is fine");

  r = run(() => { throw TypeError("NetworkError when attempting to fetch resource."); });
  assert.equal(await asyncCode(r.promise), "network");

  // The time limit fires while the body is arriving.
  const c = controls();
  const slow = downloadPicture("https://example.com/a.png", {
    ...c.options,
    fetchImpl: async () => { c.timers[0].fn(); return fakeResponse({ chunks: [PNG], failAt: 0 }); },
  });
  assert.equal(await asyncCode(slow), "timeout");

  assert.equal(await asyncCode(downloadPicture("file:///home/a.png", controls().options)), "bad-address");
});

function memoryFiles() {
  const files = new Map();
  const dirs = new Set();
  const pathUtils = { join: (...p) => p.join("/") };
  const ioUtils = {
    files,
    dirs,
    async makeDirectory(path) { dirs.add(path); },
    async exists(path) { return files.has(path) || dirs.has(path); },
    async write(path, data, { mode }) {
      if (mode === "create" && files.has(path)) throw Error("exists");
      files.set(path, data);
    },
    async move(from, to, { noOverwrite }) {
      if (noOverwrite && files.has(to)) throw Error("exists");
      files.set(to, files.get(from));
      files.delete(from);
    },
    async remove(path) { files.delete(path); },
    async stat(path) {
      if (dirs.has(path)) return { type: "directory" };
      if (!files.has(path)) throw Error("missing");
      return { type: "regular", size: files.get(path).length };
    },
  };
  return { pathUtils, ioUtils, files, dirs };
}

test("saving never replaces a picture and leaves no temporary file", async () => {
  const m = memoryFiles();
  const base = { bytes: PNG, ext: ".png", profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const first = await savePicture({ ...base, name: "Cat" });
  const second = await savePicture({ ...base, name: "Cat" });
  assert.equal(first.path, "/p/zen-icon-packs/Added Pictures/Cat.png");
  assert.equal(second.filename, "Cat 2.png");
  assert.equal(second.name, "Cat 2");
  assert.equal(first.id, "custom:Added%20Pictures:Cat.png");
  assert.deepEqual([...m.files.keys()].sort(), [first.path, second.path].sort());
  assert.ok(m.dirs.has("/p/zen-icon-packs/Added Pictures"));

  // Another file appears between the check and the move: the next name is used.
  const m2 = memoryFiles();
  const move = m2.ioUtils.move;
  let raced = false;
  m2.ioUtils.move = async (from, to, options) => {
    if (!raced) { raced = true; m2.files.set(to, bytes([1])); }
    return move(from, to, options);
  };
  const saved = await savePicture({ ...base, pathUtils: m2.pathUtils, ioUtils: m2.ioUtils, name: "Dog" });
  assert.equal(saved.filename, "Dog 2.png");
  assert.deepEqual([...m2.files.get("/p/zen-icon-packs/Added Pictures/Dog.png")], [1], "the other file is kept");
  assert.equal([...m2.files.keys()].some((k) => k.includes("partial")), false);

  // A linked folder is refused; a failing disk gives a clear error.
  assert.equal(await asyncCode(savePicture({ ...base, name: "X", isSymlinkFor: (p) => p.endsWith("zen-icon-packs") })), "save-failed");
  const m3 = memoryFiles();
  m3.ioUtils.write = async () => { throw Error("disk full"); };
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m3.pathUtils, ioUtils: m3.ioUtils, name: "X" })), "save-failed");
});

test("only pictures added here can be removed here", async () => {
  const m = memoryFiles();
  const base = { profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  m.files.set("/p/zen-icon-packs/Added Pictures/Cat.png", PNG);
  const record = { provider: "custom", pack: ADDED_PICTURES_PACK, path: "Cat.png", name: "Cat" };
  assert.equal(isRemovablePicture(record), true);
  for (const other of [
    { ...record, pack: "My Icons" },
    { ...record, path: "Sub/Cat.png" },
    { ...record, path: "..\\Cat.png" },
    { ...record, provider: "lucide" },
    { ...record, path: "" },
  ]) {
    assert.equal(isRemovablePicture(other), false, JSON.stringify(other));
    assert.equal(await asyncCode(removePicture({ ...base, record: other })), "not-removable");
  }
  await removePicture({ ...base, record });
  assert.equal(m.files.size, 0);
  assert.equal(await asyncCode(removePicture({ ...base, record })), "remove-failed", "already gone");
});

test("Ctrl+V adds a picture only when the clipboard text is empty or an address", () => {
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "" }), true);
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "https://example.com/cat.png" }), true);
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "a cat on a mat" }), false);
  assert.equal(pasteWantsPicture({ hasPicture: false, text: "" }), false);
});

test("pictures added here form their own category", () => {
  const catalog = buildCustomIconCatalog({
    files: [
      { relativePath: "Added Pictures/Cat.png", size: 10, source: "a" },
      { relativePath: "Added Pictures/Trips/Map.png", size: 10, source: "b" },
      { relativePath: "My Icons/Dog.png", size: 10, source: "c" },
    ],
  });
  const categories = Object.fromEntries(catalog.records.map((r) => [r.name, r.categories]));
  assert.deepEqual(categories, { Cat: ["Added Pictures"], Map: ["Trips"], Dog: ["Other"] });
  assert.equal(catalog.categoryMetadata["Added Pictures"].icon, "🖼️");
});
