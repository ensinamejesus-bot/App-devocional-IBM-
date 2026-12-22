// Devocional IBM — service worker único: notificações (OneSignal) + cache offline.
// O OneSignal continua dono das notificações; abaixo só acrescentamos o cache
// do app para ele abrir sem internet depois da primeira visita.
//
// Bíblia Livre + English (WEB) offline 2026-12-20 (v4 do cache): os dois
// arquivos da Bíblia entram
// no shell item a item — se ele falhar, página/ícones continuam guardados.
// Correção 2026-12-20 (v2 do cache), depois do teste em modo avião no aparelho:
// 1) importScripts dentro de try/catch: se o CDN do OneSignal falhar ao
//    instalar/atualizar o SW (ex.: sem internet), o cache offline NÃO cai junto.
//    Quando online o import funciona igual a antes e as notificações não mudam;
//    se ele falhar, sem o try/catch o SW inteiro seria descartado (push e
//    offline quebrados) — com ele, pelo menos o offline se instala, e a
//    próxima verificação de atualização com internet traz o OneSignal de volta.
// 2) A página guardada é só "./" (nunca "./index.html", que no Pages responde
//    com redirecionamento 308 — devolver resposta redirecionada para uma
//    navegação faz o Chrome mostrar ERR_FAILED).
// 3) Cada item do shell é guardado separadamente: se um ícone/manifest falhar,
//    os outros (principalmente a página) continuam guardados. Antes o
//    cache.addAll era tudo-ou-nada: uma falha = cache vazio = tela de erro.
try {
  importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
} catch (e) {
  // Sem OneSignal nesta instalação; o offline abaixo segue funcionando.
}

const CACHE_OFFLINE = "ibm-offline-v5";
const PAGINA = "./";
const APP_SHELL = [
  "./",
  "./biblia-livre.json",
  "./bible-english.json",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

async function guardarShell() {
  const cache = await caches.open(CACHE_OFFLINE);
  await Promise.allSettled(
    APP_SHELL.map((url) =>
      cache.add(new Request(url, { cache: "reload" })).catch(() => {})
    )
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(guardarShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes
          .filter((n) => n.startsWith("ibm-offline-") && n !== CACHE_OFFLINE)
          .map((n) => caches.delete(n))
      ))
      .then(async () => {
        // Se a página ainda não estiver guardada (instalação interrompida),
        // tenta guardar agora, já ativado.
        const cache = await caches.open(CACHE_OFFLINE);
        if (!(await cache.match(PAGINA, { ignoreSearch: true }))) {
          await guardarShell().catch(() => {});
        }
      })
      .then(() => self.clients.claim())
  );
});

// A página pede para guardar o shell quando abre com internet — garante a
// cópia mesmo se a instalação do SW tiver sido interrompida no meio.
self.addEventListener("message", (event) => {
  if (event.data && event.data.tipo === "ibm-guardar-offline") {
    event.waitUntil(guardarShell().catch(() => {}));
  }
});

// Resposta guardada pode vir marcada como redirecionada; para navegação o
// Chrome recusa (ERR_FAILED). Reconstruir limpa essa marca.
async function semRedirecionamento(resp) {
  if (!resp || !resp.redirected) return resp;
  const corpo = await resp.clone().arrayBuffer();
  return new Response(corpo, {
    status: 200,
    headers: { "Content-Type": resp.headers.get("Content-Type") || "text/html; charset=utf-8" }
  });
}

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
  // sem internet, abre a última versão guardada — ignorando a query
  // (?admin=... etc. abre a mesma cópia guardada).
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE_OFFLINE).then((cache) => cache.put(PAGINA, copia)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_OFFLINE);
          const guardado =
            (await cache.match(PAGINA, { ignoreSearch: true })) ||
            (await cache.match(req, { ignoreSearch: true }));
          return guardado ? semRedirecionamento(guardado) : Response.error();
        })
    );
    return;
  }

  // Código (.js) e áudios: rede primeiro — correção publicada chega na
  // hora, sem ficar presa no cache; e MP3 que ainda não existe volta
  // como página HTML do Pages, que NUNCA pode ser guardada como áudio.
  if (url.pathname.endsWith(".js") || url.pathname.includes("/audios/")) {
    event.respondWith(
      fetch(req).then((resp) => {
        const ct = (resp.headers.get("Content-Type") || "").toLowerCase();
        const podeGuardar = resp.ok && (!url.pathname.endsWith(".mp3") || ct.startsWith("audio/"));
        if (podeGuardar) {
          const copia = resp.clone();
          caches.open(CACHE_OFFLINE).then((cache) => cache.put(req, copia)).catch(() => {});
        }
        return resp;
      }).catch(async () => {
        const cache = await caches.open(CACHE_OFFLINE);
        const guardado = await cache.match(req);
        const ct = guardado ? (guardado.headers.get("Content-Type") || "").toLowerCase() : "";
        if (guardado && url.pathname.endsWith(".mp3") && !ct.startsWith("audio/")) return Response.error();
        return guardado || Response.error();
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
