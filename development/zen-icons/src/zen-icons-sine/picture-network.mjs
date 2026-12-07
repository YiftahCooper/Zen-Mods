/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The network side of adding a picture from a web address, in Zen's own
// network code (Necko). picture-import.mjs decides what is allowed; this file
// makes one request at a time:
// - with no cookies, no saved passwords or HTTP logins, no referrer, and
//   without the cache;
// - without following redirects (the redirect's address is checked first);
// - stopped at once when asked (size limit, time limit, picker or mod closed).
// Firefox may already have received a little more than the limit when a
// download is stopped: its network layer reads ahead. Nothing beyond the limit
// is kept.

import { PictureError, isPublicAddress } from "./picture-import.mjs";

const ACCEPT = "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8";

// The addresses a host name resolves to, with Firefox's own resolver (the one
// the request itself will use, including DNS over HTTPS when that is on).
export function resolveHost(host) {
  return new Promise((resolve, reject) => {
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIDNSListener"]),
      onLookupComplete(request, record, status) {
        if (!Components.isSuccessCode(status)) {
          reject(new PictureError("network"));
          return;
        }
        const addresses = [];
        try {
          record.QueryInterface(Ci.nsIDNSAddrRecord);
          while (record.hasMore()) addresses.push(record.getNextAddrAsString());
        } catch {
          reject(new PictureError("network"));
          return;
        }
        resolve(addresses);
      },
    };
    try {
      Services.dns.asyncResolve(
        host,
        Ci.nsIDNSService.RESOLVE_TYPE_DEFAULT,
        0,
        null,
        listener,
        Services.tm.currentThread,
        {},
      );
    } catch {
      reject(new PictureError("network"));
    }
  });
}

// One request, as picture-import.mjs's downloadPicture expects. After the
// connection is made, the address actually connected to is checked again
// (unless a proxy is used): a name that resolved to a public address a moment
// ago could now point to a local one.
export function channelTransport({ allowOrigin = null } = {}) {
  const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
  return (url, { signal, onStart, onData }) =>
    new Promise((resolve, reject) => {
      let failed = null;
      let finished = false;
      const channel = NetUtil.newChannel({
        uri: url.href,
        loadUsingSystemPrincipal: true,
        securityFlags:
          Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL |
          Ci.nsILoadInfo.SEC_COOKIES_OMIT,
        contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
      });
      channel.loadFlags |=
        Ci.nsIRequest.LOAD_ANONYMOUS |
        Ci.nsIRequest.LOAD_BYPASS_CACHE |
        Ci.nsIRequest.INHIBIT_CACHING |
        Ci.nsIRequest.INHIBIT_PERSISTENT_CACHING;
      const http = channel.QueryInterface(Ci.nsIHttpChannel);
      // 0: a redirect comes back to us (status and Location) instead of
      // being followed.
      http.redirectionLimit = 0;
      http.setRequestHeader("Accept", ACCEPT, false);
      // No login prompts and no other helpers: every interface is refused.
      channel.notificationCallbacks = {
        QueryInterface: ChromeUtils.generateQI(["nsIInterfaceRequestor"]),
        getInterface() {
          throw Components.Exception("", Cr.NS_ERROR_NO_INTERFACE);
        },
      };
      const fail = (error) => {
        failed ??= error;
        try {
          channel.cancel(Cr.NS_BINDING_ABORTED);
        } catch {}
      };
      const onAbort = () => fail(null);
      if (signal?.aborted) {
        reject(new PictureError("cancelled"));
        return;
      }
      signal?.addEventListener("abort", onAbort);
      const done = (error) => {
        if (finished) return;
        finished = true;
        signal?.removeEventListener("abort", onAbort);
        if (error) reject(error);
        else resolve();
      };
      const listener = {
        QueryInterface: ChromeUtils.generateQI(["nsIStreamListener", "nsIRequestObserver"]),
        onStartRequest(request) {
          if (failed) return;
          try {
            const response = request.QueryInterface(Ci.nsIHttpChannel);
            let proxied = false;
            try {
              proxied = Boolean(request.QueryInterface(Ci.nsIProxiedChannel).proxyInfo);
            } catch {}
            let remote = null;
            try {
              remote = request.QueryInterface(Ci.nsIHttpChannelInternal).remoteAddress;
            } catch {}
            if (!proxied && remote && url.origin !== allowOrigin && !isPublicAddress(remote))
              throw new PictureError("blocked-address");
            let status = 0;
            try {
              status = response.responseStatus;
            } catch {
              throw new PictureError("network");
            }
            let location = null;
            try {
              location = response.getResponseHeader("Location");
            } catch {}
            onStart({ status, contentLength: response.contentLength, location });
          } catch (error) {
            fail(error);
          }
        },
        onDataAvailable(request, stream, offset, count) {
          const input = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
          input.setInputStream(stream);
          const buffer = new ArrayBuffer(count);
          input.readArrayBuffer(count, buffer);
          if (failed) return;
          try {
            onData(new Uint8Array(buffer));
          } catch (error) {
            fail(error);
          }
        },
        onStopRequest(request, status) {
          if (failed !== null) done(failed);
          else if (signal?.aborted) done(new PictureError("cancelled"));
          else if (!Components.isSuccessCode(status)) done(new PictureError("network"));
          else done(null);
        },
      };
      try {
        channel.asyncOpen(listener);
      } catch {
        done(new PictureError("network"));
      }
    });
}
