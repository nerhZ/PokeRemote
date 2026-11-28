/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

import { assets, immutable } from "$app/manifest";
import { version } from "$app/env";
import { resolve } from "$app/paths";

const sw = self as unknown as ServiceWorkerGlobalScope;
const ASSETS_CACHE = `pokeremote-assets-${version}`;
const API_CACHE = "pokeremote-api-v1";
const ASSETS = [...immutable, ...assets];

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(ASSETS_CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== ASSETS_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Cache PokeAPI & sprite requests (cache-first).
  if (
    url.hostname === "pokeapi.co" ||
    url.hostname === "raw.githubusercontent.com"
  ) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (res.ok) cache.put(request, res.clone());
          return res;
        } catch {
          return cached ?? Response.error();
        }
      }),
    );
    return;
  }

  // Same-origin precached assets: cache-first.
  if (ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached ?? fetch(request)),
    );
    return;
  }

  // Same-origin navigations & other requests: network-first with cache fallback.
  if (url.origin === sw.location.origin) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          return (await caches.match(resolve("/"))) ?? Response.error();
        }
        return Response.error();
      }),
    );
  }
});
