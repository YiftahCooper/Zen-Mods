import assert from "node:assert/strict";
import test from "node:test";

import {
  ADDED_PICTURES_PACK,
  LEDGER_FILENAME,
  MAX_PICTURE_BYTES,
  PictureError,
  checkConnectedPeer,
  cleanPictureName,
  fitLabelToFileName,
  createAddressCheck,
  downloadPicture,
  isPublicAddress,
  isRemovablePicture,
  ownsPicture,
  readLedger,
  redirectTarget,
  sha256Hex,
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
  // Brands are read on four-byte boundaries: "avif" spread across two brands is not AVIF.
  assert.equal(code(() => pictureType(bytes([0, 0, 0, 0x18], text("ftypmif1"), [0, 0, 0, 0], text("mavifiaf")))), "not-image");
  assert.equal(code(() => pictureType(bytes([0, 0, 0, 0x1a], text("ftypmif1"), [0, 0, 0, 0], text("mif1avif"), [0, 0]))), "not-image",
    "a box size that is not a multiple of four");
  assert.equal(pictureType(bytes([0, 0, 1, 0, 1, 0, 16, 16])).ext, ".ico");
  assert.equal(code(() => pictureType(bytes(text("GIF89a")))), "gif");
  assert.equal(code(() => pictureType(bytes(text('﻿  <?xml version="1.0"?><svg xmlns="x">')))), "svg");
  assert.equal(code(() => pictureType(bytes(text("<!doctype html><title>Not found</title>")))), "not-image");
  assert.equal(code(() => pictureType(bytes([0, 0, 1, 0, 0, 0]))), "not-image", "an icon file with no pictures");
  assert.equal(code(() => pictureType(bytes([0, 0, 0, 0x18], text("ftypmp42")))), "not-image", "a video");
  assert.equal(code(() => pictureType(new Uint8Array())), "empty");
});

test("only http and https addresses without a user name or password are downloaded", () => {
  assert.equal(code(() => parseWebAddress("https://user:secret@example.com/a.png")), "credentials");
  assert.equal(code(() => parseWebAddress("https://user@example.com/a.png")), "credentials");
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
  assert.equal(cleanPictureName("NUL.backup"), "NUL Picture.backup", "a device name with an extension");
  assert.equal(cleanPictureName("COM¹"), "COM¹ Picture", "superscript digits count as digits on Windows");
  assert.equal(cleanPictureName("lpt² .png"), "lpt² Picture.png");
  assert.equal(cleanPictureName("Console"), "Console");
  assert.equal(cleanPictureName("Category Icon"), "Category Icon Picture");
  assert.equal(cleanPictureName("icons"), "icons Picture");
  assert.equal(cleanPictureName(""), "Picture");
  assert.equal(cleanPictureName("\u0000\u0007"), "Picture");
  assert.equal([...cleanPictureName("😀".repeat(80))].length, 60);
  assert.equal(cleanPictureName("Line\nbreak\ttab"), "Line break tab");
});


test("only public addresses are allowed: not this computer or a local network", async () => {
  for (const address of ["127.0.0.1", "127.8.8.8", "10.0.0.1", "172.16.5.4", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd12:3456::1", "fc00::1", "::ffff:192.168.0.1",
    "64:ff9b::a00:1", "ff02::1", "not an address",
    // The rest of IANA's special-purpose ranges that are not globally reachable.
    "192.0.0.8", "192.0.2.1", "198.51.100.7", "203.0.113.9", "192.88.99.1", "198.18.0.1", "240.0.0.1",
    "255.255.255.255", "2001:db8::1", "2001::1", "2001:2::1", "2001:10::1", "2002:c000:204::1", "3fff::1",
    "100::1", "5f00::1", "64:ff9b:1::a00:1", "::ffff:203.0.113.1", "fec0::1", "4000::1"])
    assert.equal(isPublicAddress(address), false, address);
  for (const address of ["8.8.8.8", "93.184.215.14", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8",
    "2001:4860:4860::8888", "2a00:1450:4001::1", "64:ff9b::808:808", "192.0.1.1", "203.0.114.1"])
    assert.equal(isPublicAddress(address), true, address);

  const lookups = { "example.com": ["93.184.215.14"], "intranet.example": ["10.0.0.5"], "mixed.example": ["8.8.8.8", "192.168.0.2"] };
  const check = createAddressCheck({ resolve: async (host) => lookups[host] ?? (isPublicAddress(host) || host.includes(":") || /^\d/.test(host) ? [host] : []) });
  assert.equal(await asyncCode(check(new URL("https://example.com/a.png"))), null);
  assert.equal(await asyncCode(check(new URL("http://intranet.example/a.png"))), "blocked-address");
  assert.equal(await asyncCode(check(new URL("http://mixed.example/a.png"))), "blocked-address", "every address must be public");
  assert.equal(await asyncCode(check(new URL("http://localhost:8080/a.png"))), "blocked-address");
  assert.equal(await asyncCode(check(new URL("http://cam.localhost/a.png"))), "blocked-address");
  assert.equal(await asyncCode(check(new URL("http://127.0.0.1/a.png"))), "blocked-address");
  assert.equal(await asyncCode(check(new URL("http://2130706433/a.png"))), "blocked-address", "127.0.0.1 written as a number");
  assert.equal(await asyncCode(check(new URL("http://[::1]/a.png"))), "blocked-address");
  assert.equal(await asyncCode(check(new URL("http://unknown.example/a.png"))), "network");
  const test = createAddressCheck({ resolve: async () => ["127.0.0.1"], allowOrigin: "http://127.0.0.1:4000" });
  assert.equal(await asyncCode(test(new URL("http://127.0.0.1:4000/a.png"))), null, "the test-only origin");
  assert.equal(await asyncCode(test(new URL("http://127.0.0.1:4001/a.png"))), "blocked-address", "only that exact origin");
});

test("the address actually connected to is checked; one that can't be known is refused", () => {
  assert.equal(code(() => checkConnectedPeer({ remote: "93.184.215.14" })), null);
  assert.equal(code(() => checkConnectedPeer({ remote: "2606:4700::1111", proxyType: "direct" })), null,
    "Gecko's \"direct\" proxy info means no proxy");
  assert.equal(code(() => checkConnectedPeer({ remote: "192.168.1.1", proxyType: "direct" })), "blocked-address");
  assert.equal(code(() => checkConnectedPeer({ remote: "127.0.0.1" })), "blocked-address");
  for (const proxyType of ["http", "https", "socks", "socks4"])
    assert.equal(code(() => checkConnectedPeer({ remote: "93.184.215.14", proxyType })), "unverified", proxyType);
  for (const remote of [null, "", undefined])
    assert.equal(code(() => checkConnectedPeer({ remote })), "unverified", `no address: ${remote}`);
  assert.equal(code(() => checkConnectedPeer({ remote: null, allowed: true })), null, "the test-only origin");
  assert.match(pictureErrorMessage(new PictureError("unverified")), /proxy/);
});

test("a redirect may only go to another http or https address without a password", () => {
  const from = new URL("https://example.com/img/a.png");
  assert.equal(redirectTarget("/b.png", from).href, "https://example.com/b.png");
  assert.equal(redirectTarget("https://cdn.example.com/c.png", from).href, "https://cdn.example.com/c.png");
  for (const location of ["file:///etc/passwd", "data:image/png;base64,AAAA", "ftp://example.com/a.png",
    "javascript:alert(1)", "chrome://browser/content/browser.xhtml", "https://user:pw@example.com/a.png", "http://"])
    assert.equal(code(() => redirectTarget(location, from)), "bad-redirect", location);
});

// One request per hop; a response is {status, headers {length, location}, chunks}.
function fakeTransport(responses, { log = [], hang = false } = {}) {
  return async (url, { signal, onStart, onData }) => {
    log.push(url.href);
    const response = typeof responses === "function" ? responses(url) : responses[url.href];
    if (!response) throw TypeError("NetworkError");
    onStart({ status: response.status ?? 200, contentLength: response.length ?? -1, location: response.location ?? null });
    for (const chunk of response.chunks ?? [PNG]) {
      if (signal.aborted) throw Error("aborted");
      onData(chunk);
    }
    if (hang) await new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(Error("aborted"))));
  };
}
const allowAll = async () => {};
function timers() {
  const list = [];
  return {
    list,
    options: {
      setTimeoutImpl: (fn, ms) => { list.push({ fn, ms }); return list.length; },
      clearTimeoutImpl: (id) => { list[id - 1].cleared = true; },
    },
  };
}

test("a download follows redirects one checked hop at a time", async () => {
  const log = [];
  const checked = [];
  const t = timers();
  const result = await downloadPicture("https://example.com/img/cat.png", {
    ...t.options,
    checkAddress: async (url) => { checked.push(url.href); },
    transport: fakeTransport({
      "https://example.com/img/cat.png": { status: 302, location: "https://cdn.example.com/cat.png" },
      "https://cdn.example.com/cat.png": { status: 301, location: "/final/Cat.png" },
      "https://cdn.example.com/final/Cat.png": { chunks: [PNG.subarray(0, 5), PNG.subarray(5)] },
    }, { log }),
  });
  assert.deepEqual([...result.bytes], [...PNG]);
  assert.equal(result.url.href, "https://cdn.example.com/final/Cat.png", "the name comes from the last address");
  assert.deepEqual(checked, log, "every hop is checked before it is requested");
  assert.equal(t.list[0].ms, 20000);
  assert.equal(t.list[0].cleared, true, "the time limit is cleared");

  const blocked = [];
  const error = await downloadPicture("https://example.com/a.png", {
    ...timers().options,
    checkAddress: async (url) => { if (url.hostname === "router.local") throw new PictureError("blocked-address"); },
    transport: fakeTransport({
      "https://example.com/a.png": { status: 302, location: "http://router.local/admin.png" },
    }, { log: blocked }),
  }).catch((e) => e);
  assert.equal(error.code, "blocked-address");
  assert.deepEqual(blocked, ["https://example.com/a.png"], "the local address is never requested");

  for (const location of ["file:///etc/hostname", "data:image/png;base64,iVBORw0KGgo="]) {
    const sent = [];
    const e = await downloadPicture("https://example.com/a.png", {
      ...timers().options, checkAddress: allowAll,
      transport: fakeTransport({ "https://example.com/a.png": { status: 302, location } }, { log: sent }),
    }).catch((x) => x);
    assert.equal(e.code, "bad-redirect", location);
    assert.equal(sent.length, 1);
  }

  const loop = await downloadPicture("https://example.com/a.png", {
    ...timers().options, checkAddress: allowAll,
    transport: fakeTransport(() => ({ status: 302, location: "/a.png" })),
  }).catch((e) => e);
  assert.equal(loop.code, "bad-redirect", "at most five redirects");
});

test("a download stops at 5 MB, on errors, after the time limit and when cancelled", async () => {
  const run = (response, extra = {}) =>
    downloadPicture("https://example.com/a.png", {
      ...timers().options, checkAddress: allowAll, transport: fakeTransport(() => response), ...extra,
    });
  const error = await run({ status: 404 }).catch((e) => e);
  assert.equal(error.code, "http");
  assert.match(pictureErrorMessage(error), /\(404\)/);
  assert.equal(await asyncCode(run({ status: 302 })), "http", "a redirect without an address");

  let delivered = 0;
  const counting = (response) => async (url, options) => fakeTransport(() => response)(url, {
    ...options, onData: (chunk) => { delivered += chunk.length; options.onData(chunk); },
  });
  delivered = 0;
  const declared = await run(null, { transport: counting({ length: MAX_PICTURE_BYTES + 1, chunks: [PNG] }) }).catch((e) => e);
  assert.equal(declared.code, "too-big");
  assert.equal(delivered, 0, "the declared size alone stops it, before any data");
  assert.equal(pictureErrorMessage(declared), "That picture is larger than 5 MB.");

  const big = new Uint8Array(1024 * 1024);
  const kept = [];
  const streamed = await run(null, {
    transport: async (url, options) => fakeTransport(() => ({ chunks: [PNG, big, big, big, big, big, big, big] }))(url, {
      ...options, onData: (chunk) => { options.onData(chunk); kept.push(chunk.length); },
    }),
  }).catch((e) => e);
  assert.equal(streamed.code, "too-big");
  assert.equal(kept.length, 5, "stopped at the first chunk past the limit");

  assert.equal((await run({ chunks: [PNG, ...Array(4).fill(big)] })).bytes.length, PNG.length + 4 * big.length,
    "just under the limit is fine");
  assert.equal(await asyncCode(run(null, { transport: async () => { throw TypeError("NetworkError"); } })), "network");

  // The time limit fires while the body is arriving.
  const t = timers();
  const slow = downloadPicture("https://example.com/a.png", {
    ...t.options, checkAddress: allowAll, transport: fakeTransport(() => ({ chunks: [PNG] }), { hang: true }),
  });
  await new Promise((resolve) => setImmediate(resolve));
  t.list[0].fn();
  assert.equal(await asyncCode(slow), "timeout");

  // Closing the picker or unloading the mod cancels it.
  const controller = new AbortController();
  const cancelled = downloadPicture("https://example.com/a.png", {
    ...timers().options, signal: controller.signal, checkAddress: allowAll,
    transport: fakeTransport(() => ({ chunks: [PNG] }), { hang: true }),
  });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  assert.equal(await asyncCode(cancelled), "cancelled");

  assert.equal(await asyncCode(downloadPicture("file:///home/a.png", { ...timers().options, checkAddress: allowAll })), "bad-address");
});

test("a name lookup that never answers is stopped by the time limit and by a cancel", async () => {
  const signals = [];
  const stalled = createAddressCheck({ resolve: (host, { signal }) => { signals.push(signal); return new Promise(() => {}); } });
  const t = timers();
  const requests = [];
  const slow = downloadPicture("https://example.com/a.png", {
    ...t.options, checkAddress: stalled, transport: fakeTransport(() => ({ chunks: [PNG] }), { log: requests }),
  });
  await new Promise((resolve) => setImmediate(resolve));
  t.list[0].fn();
  assert.equal(await asyncCode(slow), "timeout");
  assert.equal(signals[0].aborted, true, "the lookup is told to stop");
  assert.deepEqual(requests, [], "nothing was requested");

  const controller = new AbortController();
  const cancelled = downloadPicture("https://example.com/a.png", {
    ...timers().options, signal: controller.signal, checkAddress: stalled, transport: fakeTransport(() => ({ chunks: [PNG] })),
  });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  assert.equal(await asyncCode(cancelled), "cancelled");
  assert.equal(signals[1].aborted, true);
});

// File names longer than 255 bytes fail, as on Linux.
const nameTooLong = (path) => path.split("/").some((part) => new TextEncoder().encode(part).length > 255);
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
      if (nameTooLong(path)) throw Error("name too long");
      if (mode === "create" && files.has(path)) throw Error("exists");
      files.set(path, data);
    },
    async getChildren(path) {
      return [...files.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"));
    },
    async writeUTF8(path, text) { files.set(path, text); },
    async readUTF8(path) { if (!files.has(path)) throw Error("missing"); return files.get(path); },
    async read(path) { if (!files.has(path)) throw Error("missing"); return files.get(path); },
    async move(from, to, { noOverwrite }) {
      if (!files.has(from)) throw Error("missing");
      if (nameTooLong(to)) throw Error("name too long");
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
const FOLDER = "/p/zen-icon-packs/Added Pictures";
const tokens = (...values) => { let i = 0; return () => values[i++ % values.length]; };
const ledgerOf = (m) => JSON.parse(m.files.get(`/p/${LEDGER_FILENAME}`));
const pictureFilesIn = (m) => [...m.files.keys()].filter((k) => k.startsWith(FOLDER)).map((k) => k.slice(FOLDER.length + 1)).sort();

test("each saved picture gets a file name that is never used again, and is recorded", async () => {
  const m = memoryFiles();
  const base = { bytes: PNG, profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const first = await savePicture({ ...base, name: "Cat", token: tokens("aaaa1111") });
  assert.equal(first.path, `${FOLDER}/Cat (aaaa1111).png`);
  assert.equal(first.name, "Cat", "the name shown has no tag");
  assert.equal(first.id, "custom:Added%20Pictures:Cat%20(aaaa1111).png");
  const ledger = ledgerOf(m);
  assert.equal(ledger.pictures["Cat (aaaa1111).png"].label, "Cat");
  assert.equal(ledger.pictures["Cat (aaaa1111).png"].size, PNG.length);
  assert.match(ledger.pictures["Cat (aaaa1111).png"].sha256, /^[0-9a-f]{64}$/);

  // The same tag again (or one used before and removed) is never reused.
  await removePicture({ ...base, record: { provider: "custom", pack: ADDED_PICTURES_PACK, path: "Cat (aaaa1111).png" } });
  const again = await savePicture({ ...base, name: "Cat", token: tokens("aaaa1111", "bbbb2222") });
  assert.equal(again.filename, "Cat (bbbb2222).png");
  assert.deepEqual(ledgerOf(m).removed, ["Cat (aaaa1111).png"]);

  // A file already on disk with that name is skipped too.
  m.files.set(`${FOLDER}/Dog (cccc3333).png`, bytes([1]));
  const dog = await savePicture({ ...base, name: "Dog", token: tokens("cccc3333", "dddd4444") });
  assert.equal(dog.filename, "Dog (dddd4444).png");
  assert.deepEqual([...m.files.get(`${FOLDER}/Dog (cccc3333).png`)], [1], "the other file is kept");
  assert.equal([...m.files.keys()].some((k) => k.endsWith(".tmp")), false, "no temporary file is left");
});

test("file names fit in 255 bytes, and the temporary name is short", async () => {
  const m = memoryFiles();
  const base = { bytes: PNG, profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  // 60 four-byte characters: the final name is exactly 255 bytes.
  const wide = await savePicture({ ...base, name: "𝒜".repeat(80), token: tokens("hhhh8888") });
  assert.equal(new TextEncoder().encode(wide.filename).length, 255);
  assert.equal(wide.name, "𝒜".repeat(60));
  // Hangul syllables take three times the bytes when decomposed (as macOS may
  // store them): the label is cut so both forms fit.
  const hangul = await savePicture({ ...base, name: "한".repeat(60), token: tokens("jjjj9999") });
  const nfd = new TextEncoder().encode(hangul.filename.normalize("NFD")).length;
  assert.ok(nfd <= 255, `decomposed name is ${nfd} bytes`);
  assert.ok(hangul.name.length < 60 && /^한+$/.test(hangul.name), hangul.name);
  assert.equal(ledgerOf(m).pictures[hangul.filename].label, hangul.name, "the recorded name is the one on disk");
  assert.equal(fitLabelToFileName("Cat"), "Cat");
  assert.equal(fitLabelToFileName("ab. ".repeat(80)).endsWith("."), false, "no trailing dot after cutting");
});

test("a failed save leaves no temporary file and no unrecorded picture", async () => {
  const base = { bytes: PNG, profileDir: "/p", name: "X", token: tokens("eeee5555") };
  const m1 = memoryFiles();
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m1.pathUtils, ioUtils: m1.ioUtils,
    isSymlinkFor: (p) => p.endsWith("zen-icon-packs") })), "save-failed", "a linked folder");

  // The disk fills up after the temporary file was created.
  const m2 = memoryFiles();
  m2.ioUtils.write = async (path, data) => { m2.files.set(path, data.subarray(0, 3)); throw Error("disk full"); };
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m2.pathUtils, ioUtils: m2.ioUtils })), "save-failed");
  assert.deepEqual(pictureFilesIn(m2), [], "the partial file is removed");

  // The move fails.
  const m3 = memoryFiles();
  m3.ioUtils.move = async () => { throw Error("device busy"); };
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m3.pathUtils, ioUtils: m3.ioUtils })), "save-failed");
  assert.deepEqual(pictureFilesIn(m3), []);

  // The ledger can't be written: the picture is taken away again.
  const m4 = memoryFiles();
  m4.ioUtils.writeUTF8 = async () => { throw Error("read-only"); };
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m4.pathUtils, ioUtils: m4.ioUtils })), "save-failed");
  assert.deepEqual(pictureFilesIn(m4), []);

  // Cancelled before saving: nothing is written.
  const m5 = memoryFiles();
  const controller = new AbortController();
  controller.abort();
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m5.pathUtils, ioUtils: m5.ioUtils, signal: controller.signal })), "cancelled");
  assert.equal(m5.files.size, 0);

  // Cancelled (mod unloaded) while the temporary file was being written: the
  // picture is not moved into place or recorded.
  const m6 = memoryFiles();
  const late = new AbortController();
  const write = m6.ioUtils.write;
  m6.ioUtils.write = async (...args) => { await write(...args); late.abort(); };
  assert.equal(await asyncCode(savePicture({ ...base, pathUtils: m6.pathUtils, ioUtils: m6.ioUtils, signal: late.signal })), "cancelled");
  assert.deepEqual(pictureFilesIn(m6), []);
  assert.equal(m6.files.has(`/p/${LEDGER_FILENAME}`), false);
});

test("only pictures this picker added can be removed, and only while unchanged", async () => {
  const m = memoryFiles();
  const base = { profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const saved = await savePicture({ ...base, bytes: PNG, name: "Cat", token: tokens("ffff6666") });
  const record = { provider: "custom", pack: ADDED_PICTURES_PACK, path: saved.filename, name: "Cat" };
  // A picture of the same shape put in "Added Pictures" by hand (or a pack the
  // user already had with that name) is not removable.
  m.files.set(`${FOLDER}/Manual.png`, PNG);
  const manual = { ...record, path: "Manual.png", name: "Manual" };
  const ledger = await readLedger(base);
  assert.equal(ownsPicture(ledger, record), true);
  assert.equal(ownsPicture(ledger, manual), false);
  assert.equal(await asyncCode(removePicture({ ...base, record: manual })), "not-removable");
  assert.ok(m.files.has(`${FOLDER}/Manual.png`));
  for (const other of [{ ...record, pack: "My Icons" }, { ...record, path: `Sub/${saved.filename}` },
    { ...record, path: "..\\Cat.png" }, { ...record, provider: "lucide" }, { ...record, path: "" }]) {
    assert.equal(isRemovablePicture(other), false, JSON.stringify(other));
    assert.equal(await asyncCode(removePicture({ ...base, record: other })), "not-removable");
  }

  // Replaced by hand after it was added: left alone.
  m.files.set(saved.path, bytes([...PNG, 1]));
  assert.equal(await asyncCode(removePicture({ ...base, record })), "changed");
  m.files.set(saved.path, bytes([...PNG].reverse()));
  assert.equal(await asyncCode(removePicture({ ...base, record })), "changed", "same size, other content");
  m.files.set(saved.path, PNG);

  assert.deepEqual(await removePicture({ ...base, record }), { label: "Cat" });
  assert.equal(m.files.has(saved.path), false);
  assert.equal(ownsPicture(await readLedger(base), record), false);
  // A second, stale prompt (another window) finds nothing to remove and changes nothing.
  assert.equal(await asyncCode(removePicture({ ...base, record })), "not-removable");
  assert.ok(m.files.has(`${FOLDER}/Manual.png`));
});

test("removal moves the file aside first, so a replacement is never deleted and a failure puts it back", async () => {
  const m = memoryFiles();
  const base = { profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const saved = await savePicture({ ...base, bytes: PNG, name: "Fox", token: tokens("kkkk2222") });
  const record = { provider: "custom", pack: ADDED_PICTURES_PACK, path: saved.filename };
  const other = bytes([...PNG, 9, 9]);

  // Someone writes a new file at the same name while the moved file is checked.
  const digest = async (data) => { m.files.set(saved.path, other); return sha256Hex(data); };
  assert.deepEqual(await removePicture({ ...base, record, digest }), { label: "Fox" });
  assert.deepEqual([...m.files.get(saved.path)], [...other], "the new file is kept");
  assert.deepEqual(pictureFilesIn(m), [saved.filename], "the removed copy is gone, nothing hidden is left");

  // The ledger can't be updated: the picture is put back, still owned.
  const m2 = memoryFiles();
  const base2 = { profileDir: "/p", pathUtils: m2.pathUtils, ioUtils: m2.ioUtils };
  const kept = await savePicture({ ...base2, bytes: PNG, name: "Elk", token: tokens("mmmm3333") });
  const record2 = { provider: "custom", pack: ADDED_PICTURES_PACK, path: kept.filename };
  const writeUTF8 = m2.ioUtils.writeUTF8;
  m2.ioUtils.writeUTF8 = async () => { throw Error("read-only"); };
  assert.equal(await asyncCode(removePicture({ ...base2, record: record2 })), "remove-failed");
  assert.deepEqual([...m2.files.get(kept.path)], [...PNG], "the picture is back in place");
  assert.deepEqual(pictureFilesIn(m2), [kept.filename]);
  m2.ioUtils.writeUTF8 = writeUTF8;
  assert.equal(ownsPicture(await readLedger(base2), record2), true);
});

test("a damaged list of added pictures is kept aside and rebuilt safely, never silently replaced", async () => {
  const m = memoryFiles();
  const base = { profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const ledgerFile = `/p/${LEDGER_FILENAME}`;
  const cat = await savePicture({ ...base, bytes: PNG, name: "Cat", token: tokens("nnnn4444") });
  m.files.set(`${FOLDER}/Manual.png`, PNG);
  const catRecord = { provider: "custom", pack: ADDED_PICTURES_PACK, path: cat.filename };

  for (const damaged of ["{not json", JSON.stringify({ version: 2, pictures: {}, removed: [] }),
    JSON.stringify({ version: 1, pictures: { "a.png": { label: "A", size: "1", sha256: "x" } }, removed: [] }),
    JSON.stringify({ version: 1, pictures: {}, removed: ["../x"] }), JSON.stringify([])]) {
    m.files.set(ledgerFile, damaged);
    const read = await readLedger(base);
    assert.equal(read.problem, "damaged", damaged);
    assert.equal(ownsPicture(read, catRecord), false, "a damaged list owns nothing");
  }

  // The next add keeps the damaged file aside and starts a safe minimum.
  const now = () => new Date("2026-12-07T21:00:00.000Z");
  const dog = await savePicture({ ...base, bytes: PNG, name: "Dog", token: tokens("pppp5555"), now });
  const aside = `${ledgerFile}.damaged-2026-12-07T21-00-00-000Z`;
  assert.equal(m.files.get(aside), JSON.stringify([]), "the damaged file is kept as it was");
  const rebuilt = ledgerOf(m);
  assert.deepEqual(Object.keys(rebuilt.pictures), [dog.filename], "only the new picture is owned");
  assert.deepEqual(rebuilt.removed, [cat.filename], "tag-shaped names stay reserved; hand-placed files are not listed");
  assert.equal(await asyncCode(removePicture({ ...base, record: catRecord })), "not-removable",
    "an earlier picture can't be removed any more, rather than risk the wrong file");
  assert.ok(m.files.has(cat.path));
  const again = await savePicture({ ...base, bytes: PNG, name: "Cat", token: tokens("nnnn4444", "qqqq6666") });
  assert.equal(again.filename, "Cat (qqqq6666).png", "a reserved name is not reused");

  // Can't be read at all, or can't be set aside: adding and removing stop with a message.
  const m2 = memoryFiles();
  const base2 = { profileDir: "/p", pathUtils: m2.pathUtils, ioUtils: m2.ioUtils };
  m2.files.set(ledgerFile, "{not json");
  m2.ioUtils.move = async () => { throw Error("read-only folder"); };
  const error = await savePicture({ ...base2, bytes: PNG, name: "X", token: tokens("rrrr7777") }).catch((e) => e);
  assert.equal(error.code, "ledger-unreadable");
  assert.match(pictureErrorMessage(error), /zen-icons-added-pictures\.json/);
  assert.equal(m2.files.get(ledgerFile), "{not json", "left as it was");
  assert.deepEqual(pictureFilesIn(m2), []);
  const m3 = memoryFiles();
  const base3 = { profileDir: "/p", pathUtils: m3.pathUtils, ioUtils: m3.ioUtils };
  m3.ioUtils.exists = async () => { throw Error("permission denied"); };
  assert.equal((await readLedger(base3)).problem, "unreadable");
  assert.equal(await asyncCode(savePicture({ ...base3, bytes: PNG, name: "X" })), "ledger-unreadable");
  assert.equal(await asyncCode(removePicture({ ...base3, record: catRecord })), "ledger-unreadable");
});

test("a picture already removed in another window leaves the ledger quietly", async () => {
  const m = memoryFiles();
  const base = { profileDir: "/p", pathUtils: m.pathUtils, ioUtils: m.ioUtils };
  const saved = await savePicture({ ...base, bytes: PNG, name: "Owl", token: tokens("gggg7777") });
  m.files.delete(saved.path);
  await removePicture({ ...base, record: { provider: "custom", pack: ADDED_PICTURES_PACK, path: saved.filename } });
  assert.deepEqual(ledgerOf(m).pictures, {});
});

test("Ctrl+V adds a picture only when the clipboard text is empty or an address", () => {
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "" }), true);
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "", inTextField: true }), true, "no text: nothing else to paste");
  assert.equal(pasteWantsPicture({ hasPicture: true, text: "https://example.com/cat.png", inTextField: true }), false,
    "in a text field the text wins");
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
  const labelled = buildCustomIconCatalog({
    files: [{ relativePath: "Added Pictures/Red Apple (k3j9x2a8).png", size: 10, source: "a" },
      { relativePath: "My Icons/Red Apple (k3j9x2a8).png", size: 10, source: "b" }],
    addedPictureLabels: new Map([["Red Apple (k3j9x2a8).png", "Red Apple"]]),
  });
  assert.deepEqual(labelled.records.map((r) => r.name), ["Red Apple", "Red Apple (k3j9x2a8)"],
    "the label is used for pictures added here only");
  const unrecorded = buildCustomIconCatalog({
    files: [{ relativePath: "Added Pictures/Red Apple (k3j9x2a8).png", size: 10, source: "a" },
      { relativePath: "Added Pictures/Notes (draft).png", size: 10, source: "b" }],
  });
  assert.deepEqual(unrecorded.records.map((r) => r.name).sort(), ["Notes (draft)", "Red Apple"],
    "without a record, a tagged name loses its tag; other names are left as they are");
  assert.equal(catalog.categoryMetadata["Added Pictures"].icon, "🖼️");
});
