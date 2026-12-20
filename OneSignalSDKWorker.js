// Devocional IBM — service worker único: notificações (OneSignal) + cache offline.
// O OneSignal continua dono das notificações; abaixo só acrescentamos o cache
// do app para ele abrir sem internet depois da primeira visita.
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

const CACHE_OFFLINE = "ibm-offline-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_OFFLINE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes
          .filter((n) => n.startsWith("ibm-offline-") && n !== CACHE_OFFLINE)
          .map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Fontes do Google: guarda a primeira vez e serve do cache sem internet.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(CACHE_OFFLINE).then(async (cache) => {
        const guardado = await cache.match(req);
        const rede = fetch(req).then((resp) => {
          if (resp && (resp.ok || resp.type === "opaque")) cache.put(req, resp.clone());
          return resp;
        }).catch(() => guardado);
        return guardado || rede;
      })
    );
    return;
  }

  // Só cuidamos do nosso próprio endereço; OneSignal, YouTube, Firebase etc.
  // passam direto, sem interferência.
  if (url.origin !== self.location.origin) return;

  // Página do app: tenta a rede primeiro (atualização chega na hora) e,
  // sem internet, abre a última versão guardada.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          const copia = resp.clone();
          caches.open(CACHE_OFFLINE).then((cache) => {
            cache.put("./index.html", copia);
          });
          return resp;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_OFFLINE);
          return (await cache.match("./index.html")) ||
                 (await cache.match("./")) ||
                 Response.error();
        })
    );
    return;
  }

  // Arquivos do app (ícones, manifest): cache primeiro, rede como reserva.
  event.respondWith(
    caches.open(CACHE_OFFLINE).then(async (cache) => {
      const guardado = await cache.match(req, { ignoreSearch: true });
      if (guardado) return guardado;
      const resp = await fetch(req);
      if (resp && resp.ok) cache.put(req, resp.clone());
      return resp;
    })
  );
});
