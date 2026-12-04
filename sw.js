/* Hors-ligne : coquille du site en cache ; le serveur Google n'est jamais mis en cache. */
var CACHE = "externes-v19";
var FICHIERS = ["./", "index.html", "config.js", "manifest.json", "assets/style.css", "assets/app.js", "assets/icon.svg",
  "assets/acces.js", "data/contenu-chiffre.js",
  "assets/img/accueil-medecin-bebe.svg", "assets/img/hopital-trousseau.jpg", "assets/img/bebe-auscultation-1.jpg", "assets/img/bebe-auscultation-2.jpg", "assets/img/nouveau-ne-examen.jpg", "assets/img/nourrisson-consultation.jpg",
  "assets/img/otoscopie-otite-congestive.jpg", "assets/img/otoscopie-oma-purulente.jpg"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FICHIERS); })); self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  /* réseau d'abord (pour avoir les mises à jour), cache si hors connexion */
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(function (r) {
    var copie = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copie); }); return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
