/* Accès par lien secret : le contenu du site est chiffré ; la clé est dans le lien envoyé par Marie
   (…/?cle=XXXX). Elle reste dans l'adresse : l'iPhone la garde ainsi quand on ajoute le site à l'écran d'accueil. */
(function () {
  "use strict";
  var NOM = "externes.cle";
  var appSrc = (document.currentScript && document.currentScript.getAttribute("data-app")) || "assets/app.js";

  function lireCle() {
    var m = location.search.match(/[?&]cle=([^&#]+)/);
    if (m) {
      try { localStorage.setItem(NOM, decodeURIComponent(m[1]).trim()); } catch (e) {}
      return decodeURIComponent(m[1]).trim();
    }
    try { return localStorage.getItem(NOM) || ""; } catch (e) { return ""; }
  }
  function refuser() {
    document.getElementById("app").innerHTML =
      '<main><div class="carte" style="margin-top:40px;text-align:center">' +
      '<div style="font-size:2.4rem">🔒</div>' +
      "<h2>Site réservé</h2>" +
      "<p>Ce site est réservé à l'équipe de pédiatrie générale de l'hôpital Trousseau (externes et médecins du service).</p>" +
      '<p class="doux">Ouvrez le lien qui vous a été envoyé, ou tapez la clé d\'accès :</p>' +
      '<form id="f-cle" style="display:flex;gap:8px;margin-top:10px"><input class="champ" id="i-cle" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Clé d\'accès" style="flex:1;min-width:0">' +
      '<button class="btn" type="submit">Entrer</button></form></div></main>';
    document.getElementById("f-cle").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = document.getElementById("i-cle").value.trim().toLowerCase();
      if (v) location.replace(location.pathname + "?cle=" + encodeURIComponent(v));
    });
  }
  function octets(b64) {
    var b = atob(b64), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }

  var cle = lireCle();
  if (!cle || !window.CONTENU_CHIFFRE || !(window.crypto && crypto.subtle && window.TextEncoder)) { refuser(); return; }

  var d = octets(window.CONTENU_CHIFFRE), sel = d.slice(0, 16), iv = d.slice(16, 28), donnees = d.slice(28);
  crypto.subtle.importKey("raw", new TextEncoder().encode(cle), "PBKDF2", false, ["deriveKey"])
    .then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sel, iterations: 200000, hash: "SHA-256" },
        k, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    })
    .then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, k, donnees); })
    .then(function (buf) {
      (0, eval)(new TextDecoder().decode(buf));
      window.CLE_SITE = cle;
      var s = document.createElement("script");
      s.src = appSrc;
      document.body.appendChild(s);
    })
    .catch(function () {
      try { localStorage.removeItem(NOM); } catch (e) {}
      refuser();
    });
})();
