/* Site des externes — pédiatrie Trousseau. Application monopage, sans dépendance. */
(function () {
  "use strict";

  var S = window.SITE, BASE = window.QUIZ || [], Q = [], NUM = {}, QSUPPR = [], QMODIF = {}, BASE_E = window.ECOS || [], E = BASE_E.slice(), ESUPPR = [], EMODIF = {};
  var API = (window.CONFIG && window.CONFIG.API_URL) || "";
  var DEMO = !API;
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem("externes." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("externes." + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem("externes." + k); } catch (e) {} }
  };

  var etat = LS.get("cache", { cases: {}, mur: [] });
  var prives = null; /* messages privés reçus (Marie seulement) */
  var moi = LS.get("prenom", "");
  var codeMarie = LS.get("code", "");
  var app = document.getElementById("app");

  /* ---------------- utilitaires ---------------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); }
  function joli(p) { p = String(p || "").trim().replace(/\s+/g, " "); return p.replace(/(^|[\s-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); }); }
  function estMarie() { return norm(moi) === "marie" && !!codeMarie; }
  var JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function versIso(s) {
    s = String(s || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (!/\b\d{4}\b/.test(s)) return "";
    var x = new Date(s);
    if (isNaN(x.getTime())) return "";
    return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  }
  function d(iso) { var p = String(iso || "").split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dateLongue(iso) { var x = d(iso); return isNaN(x.getTime()) ? String(iso || "") : JOURS[x.getDay()] + " " + x.getDate() + " " + MOIS[x.getMonth()] + " " + x.getFullYear(); }
  function dateCourte(iso) { var x = d(iso); return isNaN(x.getTime()) ? String(iso || "") : JOURS[x.getDay()].slice(0, 3) + ". " + x.getDate() + " " + MOIS[x.getMonth()]; }
  function aujourdhui() { var x = new Date(); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); }
  function quand(ts) {
    var x = new Date(ts), n = new Date(), m = Math.round((n - x) / 60000);
    if (m < 1) return "à l'instant"; if (m < 60) return "il y a " + m + " min";
    if (x.toDateString() === n.toDateString()) return "aujourd'hui " + x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    return x.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " " + x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  function toast(t) {
    var el = document.createElement("div"); el.className = "toast"; el.textContent = t; document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2800);
  }

  /* ---------------- données partagées ---------------- */
  function enregistrer(r) {
    if (r && r.cases) etat.cases = r.cases;
    if (r && r.mur) etat.mur = r.mur;
    if (r && r.quiz) { etat.quiz = r.quiz; construireQuiz(); }
    if (r && r.ecos) { etat.ecos = r.ecos; construireEcos(); }
    LS.set("cache", etat);
  }
  function charger() {
    var base = DEMO ? Promise.resolve(demo.etat()) :
      fetch(API + "?action=etat&cle=" + encodeURIComponent(window.CLE_SITE || "") + "&t=" + Date.now()).then(function (r) { return r.json(); });
    return base
      .then(function (r) { if (r.ok) enregistrer(r); })
      .then(function () { if (moi) return envoyer({ action: "lirePrives", prenom: moi, code: codeMarie }).then(function (r) { if (r && r.ok) prives = r.messages || []; }); })
      .then(majBadgeIcone)
      .catch(function () { toast("Hors connexion : affichage des dernières données"); });
  }
  function envoyer(charge) {
    if (DEMO) return Promise.resolve(demo.post(charge)).then(apres);
    return fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ cle: window.CLE_SITE || "" }, charge)) })
      .then(function (r) { return r.json(); }).then(apres)
      .catch(function () { toast("Pas de connexion : réessayez dans un instant"); return { ok: false }; });
    function apres(r) { if (r && r.ok) enregistrer(r); else if (r && r.erreur) toast(r.erreur); return r || { ok: false }; }
  }
  function poser(cle, valeur) {
    return envoyer({ action: "set", key: cle, value: valeur || "", prenom: moi, code: codeMarie }).then(function (r) { rendre(); return r; });
  }

  /* Mode démo : même logique que le serveur, stockée sur l'appareil. */
  var demo = {
    lire: function () { return LS.get("demo", { cases: {}, mur: [], prives: [] }); },
    ecrire: function (x) { LS.set("demo", x); },
    etat: function () { var x = this.lire(); return { ok: true, cases: x.cases, mur: x.mur.slice().sort(function (a, b) { return b.ts - a.ts; }), quiz: x.quiz || {}, ecos: x.ecos || {} }; },
    post: function (c) {
      var x = this.lire(), admin = !!c.code, prenom = String(c.prenom || "").trim();
      if (c.action === "verifierCode") return { ok: String(c.code || "").length >= 6 };
      if (c.action === "set") {
        var type = c.key.split("|")[0], ex = x.cases[c.key], v = String(c.value || "").trim();
        if (type === "med" && !admin) return { ok: false, erreur: "Case réservée à Marie" };
        if (type === "consult" && !admin && norm(c.key.split("|")[1]) !== norm(prenom)) return { ok: false, erreur: "Vous ne pouvez cocher que vos propres consultations" };
        if (["arc", "mi", "fin"].indexOf(type) >= 0 && !admin) {
          if (ex && ex.v && norm(ex.v) !== norm(prenom)) return { ok: false, erreur: "Cette place est déjà prise par " + ex.v };
          if (v) for (var k in x.cases) if (k !== c.key && k.split("|")[0] === type && norm(x.cases[k].v) === norm(prenom)) return { ok: false, erreur: "Vous êtes déjà inscrit(e) sur une autre date" };
        }
        if (v) x.cases[c.key] = { v: v, par: prenom, ts: Date.now() }; else delete x.cases[c.key];
      } else if (c.action === "mur") {
        x.mur.push({ id: Math.random().toString(36).slice(2, 10), prenom: prenom, texte: String(c.texte).slice(0, 1000), ts: Date.now() });
      } else if (c.action === "murSuppr") {
        x.mur = x.mur.filter(function (m) { return !(m.id === c.id && (admin || norm(m.prenom) === norm(prenom))); });
      } else if (c.action === "prive") {
        var fil = admin ? String(c.a || prenom).trim() : prenom;
        if (!fil || !String(c.texte || "").trim()) return { ok: false, erreur: "Message vide" };
        if (admin && norm(fil) === "marie") return { ok: false, erreur: "Destinataire manquant" };
        if (!admin && norm(fil) === "marie") return { ok: false, erreur: "Code Marie requis" };
        x.prives.push({ prenom: fil, de: admin ? "Marie" : fil, texte: String(c.texte).slice(0, 3000), ts: Date.now() });
        this.ecrire(x); return this.post({ action: "lirePrives", prenom: prenom, code: c.code });
      } else if (c.action === "quizSet" || c.action === "ecosSet") {
        var col = c.action === "quizSet" ? "quiz" : "ecos"; x[col] = x[col] || {};
        if (c.retablir) delete x[col][c.id];
        else x[col][c.id] = { q: c.supprimer ? null : Object.assign({}, c.question, { id: c.id }), cree: (x[col][c.id] || {}).cree || Date.now() };
      } else if (c.action === "lirePrives") {
        var moiN = norm(prenom);
        if (!admin && (!moiN || moiN === "marie")) return { ok: false, erreur: "Code incorrect" };
        var msgs = x.prives.map(function (m) { return Object.assign({ de: m.prenom }, m); })
          .filter(function (m) { return admin || norm(m.prenom) === moiN; })
          .sort(function (a, b) { return b.ts - a.ts; });
        return { ok: true, messages: msgs };
      }
      this.ecrire(x); return this.etat();
    }
  };

  /* ---------------- notifications : messages non lus ---------------- */
  /* « vu » = horodatage du message le plus récent déjà affiché, par messagerie (mémorisé sur l'appareil). */
  var vu = LS.get("vu", { mur: 0, prives: 0 }), vuAvant = { mur: vu.mur, prives: vu.prives, fils: Object.assign({}, vu.fils) };
  function auteurPrive(m) { return (m && (m.de || m.prenom)) || ""; }
  function estDeMoiPrive(m) { return estMarie() ? norm(auteurPrive(m)) === "marie" : norm(auteurPrive(m)) !== "marie"; }
  function vuFil(cle) { return Math.max(vu.prives || 0, (vu.fils && vu.fils[cle]) || 0); }
  function vuFilAvant(cle) { return Math.max(vuAvant.prives || 0, (vuAvant.fils && vuAvant.fils[cle]) || 0); }
  function nonLusMur() { return (etat.mur || []).filter(function (m) { return m.ts > vu.mur && norm(m.prenom) !== norm(moi); }).length; }
  function nonLusPrives(cle) {
    return (prives || []).filter(function (m) {
      if (estDeMoiPrive(m)) return false;
      var k = norm(m.prenom);
      return (!cle || k === cle) && m.ts > vuFil(k);
    }).length;
  }
  function marquerLu(quoi, liste) {
    var max = (liste || []).reduce(function (a, m) { return Math.max(a, m.ts || 0); }, 0);
    if (max > vu[quoi]) { vu[quoi] = max; LS.set("vu", vu); majBadgeIcone(); }
  }
  function marquerFilLu(cle, liste) {
    var max = (liste || []).reduce(function (a, m) { return Math.max(a, m.ts || 0); }, 0);
    if (!vu.fils) vu.fils = {};
    if (max > vuFil(cle)) { vu.fils[cle] = max; LS.set("vu", vu); majBadgeIcone(); }
  }
  function majBadgeIcone() {
    var n = nonLusMur() + nonLusPrives();
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n); else navigator.clearAppBadge(); } } catch (e) {}
  }

  /* ---------------- navigation ---------------- */
  var PAGES = {
    "":              { titre: "Accueil", rendu: pageAccueil },
    fonctionnement:  { titre: "Fonctionnement du service", rendu: pageFonctionnement },
    cours:           { titre: "Cours du service", rendu: pageCours },
    planning:        { titre: "Planning des externes", rendu: pagePlanning },
    consultations:   { titre: "Consultations", rendu: pageConsultations },
    arc:             { titre: "ARC / ECOS", rendu: pageArc },
    ecos:            { titre: "Grille d'ECOS", rendu: pageEcos },
    ecosedit:        { titre: "Modifier une grille", rendu: pageEcosEdit },
    college:         { titre: "Collège de pédiatrie", rendu: pageCollege },
    quiz:            { titre: "Quiz de pédiatrie", rendu: pageQuiz },
    quizedit:        { titre: "Modifier une question", rendu: pageQuizEdit },
    evaluations:     { titre: "Évaluations mi / fin de stage", rendu: pageEvaluations },
    mur:             { titre: "Messagerie de tous", rendu: pageMur },
    marie:           { titre: "Écrire à Marie", rendu: pageMarie },
    credits:         { titre: "À propos", rendu: pageCredits }
  };
  function route() { var h = location.hash.replace(/^#\/?/, "").split("/"); return { page: h[0] || "", arg: h[1] || "" }; }
  var minuterieMur = null;

  function rendre() {
    clearInterval(minuterieMur);
    if (!moi) return pageConnexion();
    var r = route(), p = PAGES[r.page] || PAGES[""];
    if (rendre.derniere !== location.hash) vuAvant = { mur: vu.mur, prives: vu.prives, fils: Object.assign({}, vu.fils) };
    var html =
      '<header class="entete"><div class="entete-ligne">' +
      (r.page ? '<button class="retour" data-act="retour" aria-label="Retour">‹</button>' : '<img class="logo-mini" src="assets/icon.svg" alt="">') +
      '<div class="titre-page">' + esc(r.page ? p.titre : "Externes · Pédiatrie Trousseau") + "</div>" +
      '<button class="moi" data-act="moi">' + esc(moi) + "</button>" +
      "</div></header><main>" + (DEMO && estMarie() ? '<div class="note">Mode démo : le site n\'est pas encore relié à la Google Sheet, les données restent sur cet appareil. Voir <code>backend/MODE-EMPLOI.md</code>.</div>' : "") +
      p.rendu(r.arg) + '<div class="pied"><a href="#credits">À propos · crédits photos</a></div></main>';
    var y = window.scrollY, memePage = rendre.derniere === location.hash;
    app.innerHTML = html;
    rendre.derniere = location.hash;
    if (!memePage) window.scrollTo(0, 0); else window.scrollTo(0, y);
    if (r.page === "") minuterieMur = setInterval(function () { charger().then(function () { if (route().page === "") rendre(); }); }, 60000);
    if (r.page === "mur") minuterieMur = setInterval(function () { charger().then(function () { if (route().page === "mur" && !(document.activeElement && document.activeElement.matches("textarea"))) rendre(); }); }, 30000);
    if (r.page === "marie") minuterieMur = setInterval(function () { charger().then(function () { if (route().page === "marie" && !(document.activeElement && document.activeElement.matches("textarea,input,select"))) rendre(); }); }, 30000);
  }
  window.addEventListener("hashchange", rendre);

  /* ---------------- connexion ---------------- */
  function pageConnexion() {
    app.innerHTML =
      '<div class="connexion">' +
      '<div class="photo"><img src="assets/img/hopital-trousseau.jpg" alt="Hôpital Armand Trousseau"></div>' +
      "<h1>Bienvenue en pédiatrie</h1>" +
      '<p class="doux">Stage des externes ' + esc(S.stage.periode) + ".<br>Externes, internes, médecins : identifiez-vous avec votre prénom.</p>" +
      '<div class="prenoms">' + S.stage.prenoms.map(function (p) { return '<button class="chip" data-prenom="' + esc(p) + '">' + esc(p) + "</button>"; }).join("") + "</div>" +
      '<form id="f-connexion"><input class="champ" id="prenom" autocomplete="given-name" placeholder="Votre prénom" maxlength="30" required>' +
      '<div id="zone-code" class="cache" style="margin-top:10px"><input class="champ" id="code" type="password" placeholder="Code de Marie" autocomplete="current-password"></div>' +
      '<button class="btn plein" style="margin-top:12px">Entrer</button></form></div>';
    var champ = document.getElementById("prenom"), zone = document.getElementById("zone-code");
    function maj() { zone.classList.toggle("cache", norm(champ.value) !== "marie"); }
    champ.addEventListener("input", maj);
    app.querySelectorAll("[data-prenom]").forEach(function (b) { b.onclick = function () { champ.value = b.dataset.prenom; maj(); }; });
    document.getElementById("f-connexion").onsubmit = function (ev) {
      ev.preventDefault();
      var p = joli(champ.value); if (!p) return;
      if (norm(p) === "marie") {
        var c = document.getElementById("code").value;
        envoyer({ action: "verifierCode", code: c }).then(function (r) {
          if (r.ok) { moi = "Marie"; codeMarie = c; LS.set("prenom", moi); LS.set("code", c); charger().then(rendre); }
          else toast("Code incorrect");
        });
        return;
      }
      moi = p; codeMarie = ""; LS.set("prenom", p); LS.del("code"); charger().then(rendre);
    };
  }

  /* ---------------- accueil ---------------- */
  var TUILES = [
    ["college", "Collège de pédiatrie", "Le référentiel CNPU (9e éd.) en fiches, chapitre par chapitre"],
    ["fonctionnement", "Fonctionnement du service", "Journée type, règles, Orbis"],
    ["planning", "Planning des externes", "Salle · consultation · off · vacances"],
    ["cours", "Cours du service", "Toutes les dates"],
    ["consultations", "Consultations", "Cochez celles suivies"],
    ["arc", "ARC / ECOS", "Planning et grilles"],
    ["quiz", "Quiz de pédiatrie", "QRU · QRM · QROC · KFP"],
    ["evaluations", "Évaluations", "Mi-stage et fin de stage"],
    ["mur", "Messagerie de tous", "Messages visibles par tous"],
    ["marie", "Écrire à Marie", "Message privé"]
  ];
  function prochainCours() {
    var a = aujourdhui();
    return S.cours.filter(function (c) { return c.date >= a && c.heure !== "Semaine" && c.heure.indexOf("Semaines") < 0; })
      .sort(function (x, y) { return x.date.localeCompare(y.date); })[0];
  }
  function lienExternes() { return location.origin + location.pathname + "?cle=" + encodeURIComponent(window.CLE_SITE || ""); }
  function pageAccueil() {
    var pc = prochainCours();
    return '<div class="hero hero-dessin hero-photo"><img src="assets/img/hopital-trousseau.jpg" alt="Hôpital Armand Trousseau">' +
      '<div class="txt"><h1>Bonjour ' + esc(moi) + " !</h1><p>" + (S.stage.prenoms.some(function (n) { return norm(n) === norm(moi); }) ? "Tu es en stage de pédiatrie générale à l'hôpital Trousseau " : "Site des externes de pédiatrie générale de l'hôpital Trousseau, stage ") + esc(S.stage.periode) + ".</p></div></div>" +
      (estMarie() && window.CLE_SITE ? '<div class="carte"><b>Lien d\'accès au site</b>' +
        '<p class="petit doux" style="margin:4px 0 8px">Visible seulement par vous. À envoyer aux externes et aux médecins du service : sans ce lien, le site reste fermé.</p>' +
        '<div class="petit" style="word-break:break-all;background:var(--accent-clair);border-radius:10px;padding:8px 10px">' + esc(lienExternes()) + "</div>" +
        '<div class="ligne-flex" style="margin-top:10px;gap:8px"><button class="btn" data-act="lien-copier">Copier</button>' +
        (navigator.share ? '<button class="btn sec" data-act="lien-partager">Envoyer…</button>' : "") + "</div></div>" : "") +
      (pc ? '<a class="prochain" style="display:block;text-decoration:none" href="#cours">Prochain cours : <b>' + esc(pc.theme) + "</b> — " + esc(dateCourte(pc.date)) + " à " + esc(pc.heure) + " (" + esc(pc.intervenant) + ")</a>" : "") +
      '<div class="tuiles">' + TUILES.map(function (t, i) {
        var n = t[0] === "mur" ? nonLusMur() : (t[0] === "marie" ? nonLusPrives() : 0);
        return '<a class="tuile t' + i + '" href="#' + t[0] + '">' + (n ? '<span class="pastille" aria-label="' + n + ' nouveau(x) message(s)">' + (n > 9 ? "9+" : n) + "</span>" : "") +
          "<b>" + t[1] + "</b><small>" + (n ? '<span class="nouveau">' + n + " nouveau" + (n > 1 ? "x" : "") + " message" + (n > 1 ? "s" : "") + "</span>" : t[2]) + "</small></a>";
      }).join("") + "</div>";
  }

  /* ---------------- Collège : référentiel CNPU 9e éd., texte repris tel quel ---------------- */
  var CHAP = {}, CHAP_ERR = {}, CLES_COLL = {}, rechColl = "";
  function versionSite() { var sc = document.querySelector('script[src*="config.js"]'); return (sc && (sc.getAttribute("src").match(/v=(\d+)/) || [])[1]) || ""; }
  function cleCollege(sel) {
    var k = Array.prototype.join.call(sel, ",");
    if (!CLES_COLL[k]) CLES_COLL[k] = crypto.subtle.importKey("raw", new TextEncoder().encode(window.CLE_SITE || ""), "PBKDF2", false, ["deriveKey"])
      .then(function (b) { return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sel, iterations: 200000, hash: "SHA-256" }, b, { name: "AES-GCM", length: 256 }, false, ["decrypt"]); });
    return CLES_COLL[k];
  }
  function chargerChapitre(n) {
    var nom = (n < 10 ? "0" : "") + n;
    fetch("data/college/" + nom + ".txt?v=" + versionSite()).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (b64) {
      var b = atob(b64.trim()), d = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) d[i] = b.charCodeAt(i);
      var sel = d.slice(0, 16), iv = d.slice(16, 28);
      return cleCollege(sel).then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, k, d.slice(28)); });
    }).then(function (buf) { CHAP[n] = new TextDecoder().decode(buf); }, function () { CHAP_ERR[n] = true; })
      .then(function () { var r = route(); if (r.page === "college" && +r.arg === n) rendre(); });
  }
  function filtrerCollege(v) {
    rechColl = v; var q = norm(v);
    app.querySelectorAll(".coll-ligne").forEach(function (a) { a.classList.toggle("cache", !!q && a.dataset.s.indexOf(q) < 0); });
    app.querySelectorAll(".coll-partie").forEach(function (g) { g.classList.toggle("cache", !g.querySelector(".coll-ligne:not(.cache)")); });
  }
  function pageCollege(arg) {
    var L = window.COLLEGE || [];
    var source = '<p class="petit doux">' + esc(window.REF_COLLEGE || "") + ". Texte repris sans modification du site du Collège national des pédiatres universitaires (pedia-univ.fr).</p>";
    if (arg) {
      var n = +arg, i = -1;
      L.forEach(function (c, j) { if (c.n === n) i = j; });
      var c = L[i];
      if (!c) return '<div class="carte">Chapitre introuvable.</div>';
      var tete = '<div class="carte coll-tete"><div class="petit doux">Chapitre ' + c.n + " · " + esc(c.items) + " · " + esc(c.partie) + "</div><h2>" + esc(c.titre) + "</h2>" +
        '<div class="coll-legende petit"><span class="rA">Rang A</span><span class="rB">Rang B</span><span class="rC">Rang C</span></div></div>';
      var corps;
      if (CHAP[n]) corps = '<article class="carte fiche">' + CHAP[n] + "</article>";
      else if (CHAP_ERR[n]) corps = '<div class="carte">Chapitre indisponible hors connexion. <a href="' + esc(c.lien) + '" target="_blank" rel="noopener">Le lire sur le site du Collège</a>.</div>';
      else { chargerChapitre(n); corps = '<div class="carte doux">Chargement du chapitre…</div>'; }
      var prec = L[i - 1], suiv = L[i + 1];
      return tete + corps +
        '<div class="ligne-flex" style="justify-content:space-between;gap:8px;margin:10px 0">' +
        (prec ? '<a class="btn discret" href="#college/' + prec.n + '">‹ Chap. ' + prec.n + "</a>" : "<span></span>") +
        (suiv ? '<a class="btn discret" href="#college/' + suiv.n + '">Chap. ' + suiv.n + " ›</a>" : "<span></span>") + "</div>" +
        '<div class="carte">' + source + '<p class="petit"><a href="' + esc(c.lien) + '" target="_blank" rel="noopener">Voir ce chapitre sur le site du Collège</a></p></div>';
    }
    var parties = [];
    L.forEach(function (c) { if (parties.indexOf(c.partie) < 0) parties.push(c.partie); });
    var h = '<div class="carte"><input class="champ" id="coll-rech" type="search" placeholder="Rechercher un chapitre ou un n° d\'item" value="' + esc(rechColl) + '" autocomplete="off">' + source + "</div>";
    parties.forEach(function (p) {
      h += '<div class="carte coll-partie"><h3>' + esc(p) + "</h3>" + L.filter(function (c) { return c.partie === p; }).map(function (c) {
        return '<a class="coll-ligne" href="#college/' + c.n + '" data-s="' + esc(norm(c.n + " " + c.titre + " " + c.items)) + '"><b>' + c.n + ". " + esc(c.titre) + "</b><small>" + esc(c.items) + "</small></a>";
      }).join("") + "</div>";
    });
    if (rechColl) setTimeout(function () { filtrerCollege(rechColl); }, 0);
    return h;
  }

  /* ---------------- fonctionnement ---------------- */
  function pageFonctionnement() {
    return '<div class="carte"><h2>' + esc(S.stage.titre) + "</h2>" + S.stage.service.map(function (s) { return '<span class="pastille" style="margin:2px 4px 2px 0">' + esc(s) + "</span>"; }).join("") + "</div>" +
      S.fonctionnement.map(function (b) {
        return '<div class="carte"><h3>' + esc(b.titre) + "</h3><ul>" + b.points.map(function (p) { return "<li>" + p + "</li>"; }).join("") + "</ul></div>";
      }).join("");
  }

  /* ---------------- cours ---------------- */
  function pageCours() {
    var a = aujourdhui();
    var liste = S.cours.slice().sort(function (x, y) { return x.date.localeCompare(y.date); });
    return '<div class="carte"><p class="doux petit">Cours pour tous les externes (sauf mention contraire, à 12h). Les cours passés sont grisés.</p>' +
      liste.map(function (c) {
        var x = d(c.date);
        return '<div class="cours' + (c.date < a ? " passe" : "") + '"><div class="date"><b>' + x.getDate() + "</b><span>" + MOIS[x.getMonth()] + "</span></div>" +
          '<div class="quoi"><b>' + esc(c.theme) + "</b><br><span class=\"doux petit\">" + esc(JOURS[x.getDay()]) + " · " + esc(c.heure) + " · " + esc(c.intervenant) + "</span>" +
          (c.lien ? '<br><a class="petit" href="' + c.lien + '">S\'inscrire →</a>' : "") + "</div></div>";
      }).join("") + "</div>" +
      '<div class="info">ARC / ECOS tous les vendredis à 12h à partir du 08/01/2027 — <a href="#arc">voir le planning</a>.</div>';
  }

  /* ---------------- consultations ---------------- */
  function cleConsult(prenom, id) { return "consult|" + norm(prenom) + "|" + id; }
  function pageConsultations(arg) {
    var C = S.consultations, onglet = arg || (estMarie() ? "suivi" : "moi");
    if (onglet === "suivi" && !estMarie()) onglet = "moi";
    var h = '<div class="onglets">' +
      (estMarie() ? '<button data-go="#consultations/suivi" class="' + (onglet === "suivi" ? "actif" : "") + '">Suivi</button><button data-go="#consultations/moi" class="' + (onglet === "moi" ? "actif" : "") + '">Vue externe</button>' : '<button data-go="#consultations/moi" class="' + (onglet === "moi" ? "actif" : "") + '">Mes consultations</button>') +
      '<button data-go="#consultations/planning" class="' + (onglet === "planning" ? "actif" : "") + '">Planning</button></div>';
    if (onglet === "planning") {
      h += '<div class="carte"><h3>Créneaux de consultation (' + esc(C.horaire) + ')</h3><div class="defile"><table class="tableau"><tr><th>Jour</th><th>Consult. 1</th><th>Consult. 2</th><th>Consult. 3</th></tr>' +
        C.jours.map(function (j) { return "<tr><td><b>" + esc(j.jour) + "</b></td>" + j.creneaux.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") +
        '</table></div><p class="petit doux">Vendredi 12h : ARC / ECOS.</p></div>' +
        '<div class="carte"><h3>Externes en consultation par semaine</h3><table class="tableau"><tr><th>Semaine du</th><th>Externes</th></tr>' +
        ((window.PLANNING || {}).semaines || []).map(function (s) { return "<tr><td>" + esc(dateCourte(s.date)) + "</td><td><b>" + esc(s.consult.concat(s.consult3).join(", ")) + "</b></td></tr>"; }).join("") +
        "</table></div><div class=\"note\">" + esc(C.note) + "</div>";
      return h;
    }
    if (onglet === "suivi" && estMarie()) {
      var parExterne = {};
      S.stage.prenoms.forEach(function (n) { parExterne[norm(n)] = { nom: n, m: {} }; });
      Object.keys(etat.cases).forEach(function (k) {
        var p = k.split("|"); if (p[0] !== "consult") return;
        var cn = norm(p[1]);
        if (!parExterne[cn]) parExterne[cn] = { nom: etat.cases[k].par || joli(p[1]), m: {} };
        parExterne[cn].m[p[2]] = etat.cases[k].v;
      });
      var noms = Object.keys(parExterne).map(function (k) { return parExterne[k]; })
        .sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); });
      h += '<div class="carte"><h3>Consultations suivies par chaque externe</h3>' + (noms.length ? "" : '<p class="doux">Aucune consultation cochée pour l\'instant.</p>') +
        '<p class="petit doux">Chaque externe coche ses consultations dans Consultations › Mes consultations (voir l\'onglet « Vue externe »). Touchez un prénom pour le détail.</p>' +
        noms.map(function (e) {
          var m = e.m, nb = C.medecins.filter(function (med) { return m[med.id]; }).length;
          return '<details class="bloc" style="box-shadow:none;border:1px solid var(--ligne);padding:0 12px"><summary>' + esc(e.nom) + ' <span class="pastille vert">' + nb + " / " + C.medecins.length + "</span></summary><div>" +
            C.medecins.map(function (med) {
              var di = m[med.id] ? versIso(m[med.id]) : "";
              return '<div class="petit">' + (m[med.id] ? "✓ " : "· ") + esc(med.nom) + (di ? ' <span class="doux">— ' + esc(dateCourte(di)) + "</span>" : "") + "</div>";
            }).join("") +
            "</div></details>";
        }).join("") + "</div>";
      return h;
    }
    var apercu = estMarie();   // Marie voit l'écran des externes, sans pouvoir cocher
    var faits = apercu ? 0 : C.medecins.filter(function (m) { return etat.cases[cleConsult(moi, m.id)]; }).length;
    if (apercu) h += '<div class="note">Aperçu de ce que voit chaque externe (ici vide : vous ne pouvez pas cocher à leur place). Leurs coches apparaissent dans l\'onglet « Suivi ».</div>';
    h += '<div class="carte"><b>' + faits + " / " + C.medecins.length + ' consultations suivies</b><div class="barre"><i style="width:' + Math.round(100 * faits / C.medecins.length) + '%"></i></div>' +
      '<p class="petit doux">Cochez la case quand vous avez assisté à la consultation et indiquez la date.</p></div><div class="carte">' +
      C.medecins.map(function (m) {
        var v = apercu ? null : etat.cases[cleConsult(moi, m.id)], val = v ? versIso(v.v) : "";
        return '<div class="medecin"><button class="coche' + (v ? " ok" : "") + '"' + (apercu ? " disabled" : "") + ' data-consult="' + m.id + '" aria-label="Consultation suivie">' + (v ? "✓" : "") + "</button>" +
          '<div class="nom"><b>' + esc(m.nom) + "</b><small>" + esc(m.jours) + "</small></div>" +
          '<input type="date"' + (apercu ? " disabled" : "") + ' data-consult-date="' + m.id + '" value="' + val + '" min="2026-12-07" max="2027-02-21" aria-label="Date de la consultation"></div>';
      }).join("") + '</div><div class="note">' + esc(C.note) + "</div>";
    return h;
  }

  /* ---------------- ARC / ECOS ---------------- */
  function slot(cle, opts) {
    opts = opts || {};
    var v = etat.cases[cle], nom = v ? v.v : "";
    var cls = "slot " + (opts.med ? "med " : "") + (nom ? "pris " : "vide ");
    var mien = nom && norm(nom) === norm(moi);
    if (mien && !opts.med) cls += "moi ";
    if (estMarie()) cls += "admin ";
    var lib = nom ? esc(nom) : (opts.med ? (estMarie() ? "+ médecin" : "Médecin à venir") : (estMarie() ? "+ externe" : "+ Je m'inscris"));
    var x = nom && (mien || estMarie()) ? '<span class="x">×</span>' : "";
    return '<button class="' + cls + '" data-slot="' + esc(cle) + '"' + (opts.med ? ' data-med="1"' : "") + "><span>" + lib + "</span>" + x + "</button>";
  }
  function pageArc(arg) {
    var onglet = arg || "planning";
    var h = '<div class="onglets"><button data-go="#arc/planning" class="' + (onglet === "planning" ? "actif" : "") + '">Planning</button>' +
      '<button data-go="#arc/grilles" class="' + (onglet === "grilles" ? "actif" : "") + '">Grilles ECOS</button></div>';
    if (onglet === "grilles") return h + pageGrilles();
    h += '<div class="info">' + S.consigneArc + '</div>';
    S.arc.forEach(function (a) {
      var badge = a.type === "ARC" ? '<span class="pastille">ARC · 2 externes</span>' : a.type === "ECOS" ? '<span class="pastille rose">ECOS · 1 externe</span>' : '<span class="pastille gris">Bilan</span>';
      h += '<div class="carte"><div class="ligne-flex" style="justify-content:space-between"><b>' + esc(dateLongue(a.date)) + " · 12h</b>" + badge + "</div>";
      if (a.places) {
        h += '<div class="slots">';
        for (var i = 1; i <= a.places; i++) h += slot("arc|" + a.date + "|" + i);
        h += "</div>";
      } else h += '<p class="doux petit">' + esc(a.note || "") + "</p>";
      h += "</div>";
    });
    return h + '<p class="petit doux">' + esc(S.arcNote) + "</p>";
  }
  function pageGrilles() {
    var admin = estMarie();
    return '<p class="doux petit">Touchez une grille pour l\'ouvrir. Vous pouvez cocher les items pour vous entraîner à deux (score sur 15).</p>' +
      (admin ? '<div class="ligne-flex" style="margin-bottom:10px"><button class="btn sec" data-act="e-nouvelle">＋ Nouvelle grille</button></div>' : "") +
      E.map(function (g) {
        return '<a class="carte" style="display:block;text-decoration:none;color:inherit" href="#ecos/' + g.id + '"><div class="ligne-flex" style="justify-content:space-between"><b>' + esc(g.titre) + "</b>" +
          (g.origine === "drive" ? '<span class="pastille orange">Drive du service</span>' : '<span class="pastille vert">Nouvelle grille</span>') + '</div><div class="petit doux">' + esc(g.item) + "</div>" +
          (admin && EMODIF[g.id] ? '<div class="petit doux">Grille ' + EMODIF[g.id] + " sur le site</div>" : "") + "</a>";
      }).join("") +
      (admin && ESUPPR.length ? '<details class="bloc"><summary>Grilles supprimées (' + ESUPPR.length + ")</summary><div>" + ESUPPR.map(function (g) {
        return '<div class="ligne-flex" style="justify-content:space-between;margin:6px 0"><span class="petit">' + esc(g.titre) + '</span><button class="btn discret" data-eretablir="' + esc(g.id) + '">Rétablir</button></div>';
      }).join("") + "</div></details>" : "") +
      '<details class="bloc"><summary>Liste des ECOS du service (classeur, bureau des CCA)</summary><div><ul>' + (window.ECOS_LISTE_SERVICE || []).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul></div></details>";
  }
  function pageEcos(id) {
    var g = E.filter(function (x) { return x.id === id; })[0];
    if (!g) return '<p>Grille introuvable. <a href="#arc/grilles">Retour</a></p>';
    var coches = LS.get("ecos-" + id, {});
    var items = g.cibles.map(function (t, i) { return ["c" + i, "Objectif ciblé", t]; })
      .concat((window.ECOS_GENERAUX || []).map(function (t, i) { return ["g" + i, t[0], t[1]]; }));
    var total = items.filter(function (it) { return coches[it[0]]; }).length;
    function li(a) { return "<ul>" + a.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; }
    return (estMarie() ? '<div class="ligne-flex" style="justify-content:space-between;margin-bottom:10px"><span class="petit doux">' + (EMODIF[g.id] ? "Grille " + EMODIF[g.id] + " sur le site" : "") + '</span><button class="btn discret" data-emodif="' + esc(g.id) + '">Modifier la grille</button></div>' : "") +
      '<div class="carte"><h2>' + esc(g.titre) + '</h2><span class="pastille ' + (g.origine === "drive" ? "orange" : "vert") + '">' + (g.origine === "drive" ? "Drive du service" : "Nouvelle grille") + '</span> <span class="petit doux">' + esc(g.auteurs) + "</span>" +
      '<table class="garde" style="margin-top:10px">' +
      "<tr><th>Domaine(s)</th><td>" + (g.domaines || []).map(esc).join("<br>") + "</td></tr>" +
      "<tr><th>Situation de départ</th><td>" + esc(g.sdd) + "</td></tr>" +
      "<tr><th>Objectif de connaissance</th><td>" + esc(g.item) + "</td></tr>" +
      "<tr><th>Attendu d'apprentissage</th><td>" + esc(g.attendu) + "</td></tr>" +
      "<tr><th>Contexte</th><td>" + esc(g.contexte) + "</td></tr></table></div>" +
      '<details class="bloc" open><summary>Vignette candidat</summary><div><p>' + esc(g.candidat.situation) + "</p><b>Vous devez :</b>" + li(g.candidat.doit) + "<b>Vous ne devez pas :</b>" + li(g.candidat.doitPas) + "</div></details>" +
      (g.documents && g.documents.length ? '<details class="bloc" open><summary>Documents remis par l\'évaluateur</summary><div>' + g.documents.map(function (d) {
        return "<b>" + esc(d.titre) + "</b>" + (d.img ? '<img src="' + esc(d.img) + '" alt="' + esc(d.titre) + '" style="display:block;width:100%;max-width:280px;margin:8px auto 2px;border-radius:12px">' + (d.credit ? '<p class="petit doux" style="text-align:center;margin:0 0 6px">' + esc(d.credit) + "</p>" : "") : "") +
          (d.legende ? '<details style="margin:4px 0 10px"><summary class="petit doux">Voir la description attendue</summary><p class="petit">' + esc(d.legende) + "</p></details>" : "") + (d.lignes ? li(d.lignes) : "");
      }).join("") + "</div></details>" : "") +
      '<details class="bloc"><summary>Vignette patient standardisé</summary><div><table class="garde">' +
      "<tr><th>Identité / contexte</th><td>" + esc(g.patient.identite) + "</td></tr>" +
      "<tr><th>Antécédents</th><td>" + esc(g.patient.antecedents) + "</td></tr>" +
      "<tr><th>Motif de venue</th><td>" + esc(g.patient.motif) + "</td></tr>" +
      "<tr><th>Si demandé spécifiquement</th><td>" + li(g.patient.siDemande) + "</td></tr>" +
      "<tr><th>État d'esprit</th><td>" + esc(g.patient.etat) + "</td></tr>" +
      "<tr><th>Questions à poser</th><td>" + li(g.patient.questions) + "</td></tr></table></div></details>" +
      '<details class="bloc" open><summary>Grille d\'évaluation (0 = non observé, 1 = observé)</summary><div>' +
      '<div class="etiquette-slots">Objectifs ciblés (/' + g.cibles.length + ")</div>" +
      items.map(function (it, i) {
        return (i === g.cibles.length ? '<div class="etiquette-slots">Objectifs généraux (/5)</div>' : "") +
          '<div class="grille-item"><button class="coche' + (coches[it[0]] ? " ok" : "") + '" data-ecos="' + id + '" data-it="' + it[0] + '">' + (coches[it[0]] ? "✓" : "") + '</button><div class="txt"><small>' + esc(it[1]) + "</small>" + esc(it[2]) + "</div></div>";
      }).join("") +
      '<div class="total"><span>Total</span><b>' + total + " / " + items.length + '</b></div><div class="ligne-flex" style="margin-top:10px"><button class="btn discret" data-ecos-raz="' + id + '">Remettre à zéro</button><button class="btn discret" data-act="imprimer">Imprimer</button></div></div></details>' +
      '<p class="petit doux">Source : ' + esc(window.REF_COLLEGE || "") + (function () { var ch = g.chapitre && (window.COLLEGE || []).filter(function (c) { return c.n === +g.chapitre; })[0]; return ch ? ' — <a href="#college/' + ch.n + '">Chapitre ' + ch.n + " : " + esc(ch.titre) + "</a>" : ""; })() + ". Format : guide de rédaction d'une station d'ECOS, Médecine Sorbonne Université.</p>";
  }

  /* ---------------- évaluations ---------------- */
  function pageEvaluations() {
    var h = '<p class="doux petit">2 externes maximum par jour. Inscrivez votre prénom sur une seule date par type d\'évaluation. Les médecins évaluateurs sont indiqués par Marie.</p>';
    S.evaluations.forEach(function (ev) {
      h += '<h2 style="margin-top:16px">' + esc(ev.titre) + '</h2><p class="doux petit" style="margin-top:-4px">' + esc(ev.sousTitre) + "</p>";
      ev.jours.forEach(function (j) {
        h += '<div class="carte"><b>' + esc(dateLongue(j)) + "</b>" +
          '<div class="etiquette-slots">Externes</div><div class="slots">' + slot(ev.id + "|" + j + "|1") + slot(ev.id + "|" + j + "|2") + "</div>" +
          '<div class="etiquette-slots">Médecins évaluateurs</div><div class="slots">' + slot("med|" + ev.id + "|" + j + "|1", { med: true }) + slot("med|" + ev.id + "|" + j + "|2", { med: true }) + "</div></div>";
      });
    });
    return h;
  }

  /* ---------------- planning des externes ---------------- */
  var ROLES = [
    ["salle", "En salle", "r-salle"], ["epiver", "Epiver", "r-epi"], ["consult", "En consultation", "r-consult"],
    ["off", "Off", "r-off"], ["vacances", "En vacances", "r-vac"]
  ];
  function semaineDe(s) {
    var c = s.consult.concat(s.consult3.map(function (n) { return n + " (3e consult. si besoin, sinon off)"; }));
    return {
      salle: s.salle830.map(function (n) { return n + " (8h30)"; }).concat(s.salle),
      epiver: s.epiver || [], consult: c, off: s.off, vacances: s.vacances, astreinte: s.astreinte
    };
  }
  function roleDe(s, prenom) {
    var n = norm(prenom), has = function (l) { return l.some(function (x) { return norm(x) === n; }); };
    var r = has(s.salle830) ? "Salle (8h30)" : has(s.salle) ? "Salle" : has(s.epiver || []) ? "Epiver" : has(s.consult) ? "Consultation" :
      has(s.consult3) ? "3e consult. / off" : has(s.off) ? "Off" : has(s.vacances) ? "Vacances" : "";
    if (r && has(s.astreinte)) r += " + astreinte";
    return r;
  }
  function pagePlanning() {
    var P = window.PLANNING;
    if (!P || !P.semaines || !P.semaines.length) return '<p class="doux">Planning pas encore disponible.</p>';
    var a = aujourdhui(), courante = null;
    P.semaines.forEach(function (s) { if (s.date <= a) courante = s.date; });
    var dansPlanning = P.semaines.some(function (s) { return roleDe(s, moi); });
    var h = (P.definitif ? "" : '<div class="note"><b>Planning du 7 décembre</b>, modifié par les externes, en attente de validation par Marie.</div>');
    if (dansPlanning) {
      h += '<div class="carte"><b>Mon planning — ' + esc(moi) + "</b>" +
        '<table class="tableau petit" style="margin-top:8px"><tr><th>Semaine du</th><th>Je suis</th></tr>' +
        P.semaines.map(function (s) {
          return '<tr' + (s.date === courante ? ' class="courante"' : "") + "><td>" + esc(dateCourte(s.date)) + "</td><td><b>" + esc(roleDe(s, moi) || "—") + "</b></td></tr>";
        }).join("") + "</table></div>";
    }
    h += P.semaines.map(function (s) {
      var w = semaineDe(s);
      return '<div class="carte semaine' + (s.date === courante ? " courante" : "") + '" id="sem-' + s.date + '">' +
        '<div class="ligne-flex" style="justify-content:space-between"><b>Semaine du ' + esc(dateLongue(s.date)) + "</b>" +
        (s.date === courante ? '<span class="etiq-neuf">Cette semaine</span>' : "") + "</div>" +
        (s.note ? '<p class="petit doux" style="margin:4px 0 0">' + esc(s.note) + "</p>" : "") +
        ROLES.map(function (r) {
          var l = w[r[0]];
          return '<div class="role ' + r[2] + '"><span class="role-t">' + r[1] + "</span><span>" +
            (l.length ? l.map(function (n) { return norm(n.split(" (")[0]) === norm(moi) ? "<b><u>" + esc(n) + "</u></b>" : esc(n); }).join(", ") : "—") + "</span></div>";
        }).join("") +
        (w.astreinte.length ? '<div class="role r-astr"><span class="role-t">Astreinte</span><span>' + esc(w.astreinte.join(", ")) + "</span></div>" : "") +
        "</div>";
    }).join("");
    return h + '<p class="petit doux">Source : ' + esc(P.source) + " (Drive du service), mis à jour le " + esc(dateLongue(P.maj)) + ".</p>";
  }

  /* ---------------- mur ---------------- */
  function pageMur() {
    marquerLu("mur", etat.mur);
    return '<form id="f-mur" class="carte"><textarea class="champ" id="t-mur" maxlength="1000" placeholder="Votre message pour tout le groupe (échange de garde, question, info…)" required></textarea>' +
      '<div class="ligne-flex" style="justify-content:space-between;margin-top:8px"><span class="petit doux">Visible par tous · pas de données patient</span><button class="btn">Publier</button></div></form>' +
      (etat.mur.length ? "" : '<p class="doux" style="text-align:center">Aucun message pour l\'instant.</p>') +
      etat.mur.map(function (m) {
        var peut = estMarie() || norm(m.prenom) === norm(moi);
        var neuf = m.ts > vuAvant.mur && norm(m.prenom) !== norm(moi);
        return '<div class="msg' + (norm(m.prenom) === "marie" ? " marie" : "") + '"><div class="qui"><span><b>' + esc(m.prenom) + "</b> · " + esc(quand(m.ts)) + (neuf ? ' <span class="etiq-neuf">Nouveau</span>' : "") + "</span>" +
          (peut ? '<button class="lien-suppr" data-suppr="' + esc(m.id) + '">Supprimer</button>' : "") + '</div><div class="corps">' + esc(m.texte) + "</div></div>";
      }).join("");
  }

  /* ---------------- message à Marie ---------------- */
  var privesEnCours = false;
  function chargerPrives() {
    if (privesEnCours || !moi) return;
    privesEnCours = true;
    envoyer({ action: "lirePrives", prenom: moi, code: codeMarie }).then(function (r) {
      privesEnCours = false;
      prives = (r && r.messages) || prives || [];
      majBadgeIcone();
      rendre();
    });
  }
  function rendreMessagesPrives(cle, liste) {
    var trie = liste.slice().sort(function (a, b) { return a.ts - b.ts; });
    marquerFilLu(cle, trie);
    var avant = vuFilAvant(cle);
    return trie.map(function (m) {
      var aut = auteurPrive(m), deMarie = norm(aut) === "marie";
      var neuf = !estDeMoiPrive(m) && m.ts > avant;
      return '<div class="msg' + (deMarie ? " marie" : "") + '"><div class="qui"><span><b>' + esc(aut) + "</b> · " + esc(quand(m.ts)) +
        (neuf ? ' <span class="etiq-neuf">Nouveau</span>' : "") + '</span></div><div class="corps">' + esc(m.texte) + "</div></div>";
    }).join("");
  }
  function nomDepuisCle(cle, brut) {
    var m = (prives || []).find(function (x) { return norm(x.prenom) === cle; });
    if (m) return m.prenom;
    var p = (S.stage.prenoms || []).find(function (x) { return norm(x) === cle; });
    return p || joli(brut || cle);
  }
  function pageMarie(arg) {
    if (prives === null) { chargerPrives(); return '<p class="doux">Chargement des messages…</p>'; }
    if (estMarie()) {
      var brut = "";
      if (arg) { try { brut = decodeURIComponent(arg); } catch (e) { brut = arg; } }
      var cle = norm(brut);
      if (cle && cle !== "marie") {
        var nom = nomDepuisCle(cle, brut);
        var msgs = prives.filter(function (m) { return norm(m.prenom) === cle; });
        return '<div class="ligne-flex" style="justify-content:space-between;margin-bottom:10px"><h2 style="margin:0">' + esc(nom) + '</h2>' +
          '<button class="btn sec" data-act="recharger-prives">Actualiser</button></div>' +
          (msgs.length ? rendreMessagesPrives(cle, msgs) : '<p class="doux">Aucun message dans cette conversation pour l\'instant.</p>') +
          '<form id="f-marie" class="carte" data-dest="' + esc(nom) + '">' +
          '<textarea class="champ" id="t-marie" maxlength="3000" placeholder="' + esc((msgs.length ? "Répondre à " : "Écrire à ") + nom + "…") + '" required></textarea>' +
          '<div class="ligne-flex" style="justify-content:space-between;margin-top:8px"><span class="petit doux">Visible par ' + esc(nom) + ' dans « Écrire à Marie »</span><button class="btn">Envoyer</button></div></form>';
      }
      var parCle = {};
      prives.forEach(function (m) {
        var k = norm(m.prenom); if (!k || k === "marie") return;
        if (!parCle[k]) parCle[k] = { cle: k, nom: m.prenom, msgs: [] };
        parCle[k].msgs.push(m);
      });
      var fils = Object.keys(parCle).map(function (k) {
        var g = parCle[k];
        g.msgs.sort(function (a, b) { return b.ts - a.ts; });
        g.dernier = g.msgs[0];
        g.nl = nonLusPrives(k);
        return g;
      }).sort(function (a, b) { return b.dernier.ts - a.dernier.ts; });
      var noms = {};
      (S.stage.prenoms || []).forEach(function (p) { noms[norm(p)] = p; });
      fils.forEach(function (g) { if (!noms[g.cle]) noms[g.cle] = g.nom; });
      var opts = Object.keys(noms).sort(function (a, b) { return noms[a].localeCompare(noms[b], "fr"); })
        .map(function (k) { return '<option value="' + esc(noms[k]) + '">'; }).join("");
      return '<div class="info">Messages privés avec les externes (vous les recevez aussi par mail). Touchez une conversation pour lire et répondre.</div>' +
        '<div class="ligne-flex" style="margin-bottom:10px"><button class="btn sec" data-act="recharger-prives">Actualiser</button></div>' +
        (fils.length ? fils.map(function (g) {
          var pref = norm(auteurPrive(g.dernier)) === "marie" ? "Vous : " : "";
          var nb = g.msgs.length + " message" + (g.msgs.length > 1 ? "s" : "");
          return '<a class="msg fil-item' + (g.nl ? " fil-neuf" : "") + '" href="#marie/' + encodeURIComponent(g.nom) + '">' +
            '<div class="qui"><span><b>' + esc(g.nom) + "</b>" +
            (g.nl ? ' <span class="etiq-neuf">' + g.nl + " nouveau" + (g.nl > 1 ? "x" : "") + "</span>" : "") +
            "</span><span>" + esc(quand(g.dernier.ts)) + "</span></div>" +
            '<div class="fil-apercu">' + esc(pref + g.dernier.texte) + "</div>" +
            '<div class="fil-pied"><span>' + nb + '</span><span class="fil-rep">Répondre →</span></div></a>';
        }).join("") : '<p class="doux">Aucun message reçu pour l\'instant.</p>') +
        '<form id="f-marie-nouveau" class="carte"><h3>Écrire à quelqu\'un</h3>' +
        '<div class="ligne-flex"><input class="champ" id="marie-dest" list="dl-prenoms" placeholder="Prénom (externe, interne, médecin)" maxlength="40" style="flex:1;min-width:160px" required>' +
        '<datalist id="dl-prenoms">' + opts + '</datalist><button class="btn sec">Ouvrir</button></div></form>';
    }
    var monCle = norm(moi);
    var mesMsgs = prives.filter(function (m) { return norm(m.prenom) === monCle; });
    return '<div class="carte" style="display:flex;gap:12px;align-items:center"><img src="assets/img/nouveau-ne-examen.jpg" alt="" style="width:64px;height:64px;border-radius:16px;object-fit:cover"><div><b>Marie Parizot</b><br><span class="petit doux">CCA — équipe mobile d\'infectiologie pédiatrique et pédiatrie générale</span></div></div>' +
      (mesMsgs.length ? '<div class="ligne-flex" style="margin-bottom:10px"><button class="btn sec" data-act="recharger-prives">Actualiser</button></div>' + rendreMessagesPrives(monCle, mesMsgs) : "") +
      '<form id="f-marie" class="carte"><p class="petit doux">Échange privé avec Marie (absence, question, difficulté…). Ses réponses apparaîtront ici. N\'y mettez aucune donnée patient identifiante.</p>' +
      '<textarea class="champ" id="t-marie" maxlength="3000" placeholder="' + (mesMsgs.length ? "Répondre à Marie…" : "Votre message pour Marie") + '" required></textarea>' +
      '<button class="btn plein" style="margin-top:10px">Envoyer à Marie</button></form>';
  }

  /* ---------------- quiz ---------------- */
  var quiz = { type: "Tous", theme: "Tous", idx: 0, liste: [], rep: null, valide: false, etape: 0, scores: LS.get("scores", {}) };
  /* Questions du fichier data/quiz.js + questions modifiées / ajoutées / supprimées par Marie sur le site
     (Google Sheet, onglet « Quiz »). Le numéro d'une question ne change pas quand on en supprime une autre. */
  function construireQuiz() {
    var en = etat.quiz || {}, tous = [], ids = {};
    BASE.forEach(function (q) { ids[q.id] = 1; var o = en[q.id]; tous.push({ id: q.id, q: o ? o.q : q, modif: !!o, base: true }); });
    Object.keys(en).filter(function (id) { return !ids[id]; })
      .sort(function (a, b) { return (en[a].cree || 0) - (en[b].cree || 0); })
      .forEach(function (id) { tous.push({ id: id, q: en[id].q, modif: true, base: false }); });
    Q = []; NUM = {}; QSUPPR = []; QMODIF = {};
    tous.forEach(function (x, i) {
      NUM[x.id] = i + 1; QMODIF[x.id] = x.modif ? (x.base ? "modifiée" : "ajoutée") : "";
      if (x.q) { x.q.id = x.id; Q.push(x.q); } else if (x.base) QSUPPR.push(BASE.filter(function (b) { return b.id === x.id; })[0]);
    });
    if (quiz.liste.length) {           // garder la question affichée si elle existe toujours
      var cur = quiz.liste[quiz.idx], avant = JSON.stringify(cur);
      quiz.liste = Q.filter(garderQuestion);
      var j = -1; quiz.liste.forEach(function (q, k) { if (cur && q.id === cur.id) j = k; });
      if (j >= 0) { quiz.idx = j; if (JSON.stringify(quiz.liste[j]) !== avant) nouvelleQuestion(); }
      else { quiz.idx = Math.max(0, Math.min(quiz.idx, quiz.liste.length - 1)); nouvelleQuestion(); }
    }
  }
  function garderQuestion(q) { return (quiz.type === "Tous" || q.type === quiz.type) && (quiz.theme === "Tous" || q.theme === quiz.theme); }
  function filtrerQuiz() {
    quiz.liste = Q.filter(garderQuestion);
    quiz.idx = 0; nouvelleQuestion();
  }
  function nouvelleQuestion() { quiz.rep = null; quiz.valide = false; quiz.etape = 0; quiz.kfp = []; }
  function noteQRM(choisis, justes, n) {
    var disc = 0;
    for (var i = 0; i < n; i++) if ((choisis.indexOf(i) >= 0) !== (justes.indexOf(i) >= 0)) disc++;
    return disc === 0 ? 1 : disc === 1 ? 0.5 : disc === 2 ? 0.2 : 0;
  }
  function noteQROC(txt, accepte) { var t = norm(txt); return t && accepte.some(function (a) { var n = norm(a); return t === n || t.indexOf(n) >= 0; }) ? 1 : 0; }
  function noter(q, rep) {
    if (q.type === "QROC") return noteQROC(rep, q.accepte);
    if (q.type === "QRU") return rep && rep[0] === q.reponses[0] ? 1 : 0;
    return noteQRM(rep || [], q.reponses, q.propositions.length);
  }
  function srcHtml(s) {
    if (!s || !(s.chapitre || s.item || s.intitule || s.section || s.page || s.autre)) return "";
    var ch = s.chapitre && (window.COLLEGE || []).filter(function (c) { return c.n === +s.chapitre; })[0];
    var h = '<div class="source"><b>Référence :</b> ' + esc(window.REF_COLLEGE);
    if (ch) h += ' — <a href="#college/' + ch.n + '"><b>Chapitre ' + ch.n + " : " + esc(ch.titre) + "</b></a> (" + esc(ch.items) + ")";
    else {
      if (s.item) h += " — <b>Item " + esc(s.item) + "</b>";
      if (s.intitule) h += " : " + esc(s.intitule);
    }
    if (s.section) h += "<br>Section : " + esc(s.section);
    if (s.page) h += "<br>Pages du PDF Collège 9e éd. : p. " + esc(s.page);
    if (s.autre) h += "<br>Voir aussi : " + esc(s.autre);
    return h + "</div>";
  }
  function formatExpl(txt) {
    var lignes = String(txt || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lignes.length) return "";
    return '<div class="expl-lignes">' + lignes.map(function (l) {
      var m = l.match(/^([A-H](?:,\s*[A-H])*\s*\((Valide|Valides|Fausse|Fausses)\)\s*:)\s*(.*)$/);
      if (m) {
        var ok = m[2].indexOf("Valide") === 0;
        return '<p class="expl-item"><span class="expl-tag ' + (ok ? "ok" : "ko") + '">' + esc(m[1]) + "</span> " + esc(m[3]) + "</p>";
      }
      return "<p>" + esc(l) + "</p>";
    }).join("") + "</div>";
  }
  function imgQuiz(o) {
    if (!o || !o.image) return "";
    return '<figure class="q-fig"><img src="' + esc(o.image) + '" alt="' + esc(o.legende || "Illustration clinique") + '">' +
      (o.legende ? "<figcaption>" + esc(o.legende) + "</figcaption>" : "") + "</figure>";
  }
  function blocQuestion(q, rep, valide, prefixe) {
    var h = "";
    if (q.type === "QROC") {
      h += '<input class="champ" data-qroc="' + prefixe + '" placeholder="Votre réponse (1 à 3 mots)" value="' + esc(rep || "") + '"' + (valide ? " disabled" : "") + ">";
      if (valide) h += '<div class="correction"><span class="score">' + (noteQROC(rep, q.accepte) ? "Juste" : "Réponse attendue") + "</span> : <b>" + esc(q.reponseAffichee) + "</b>" + formatExpl(q.explication) + "</div>";
      return h;
    }
    var choisis = rep || [];
    h += q.propositions.map(function (p, i) {
      var c = "prop";
      if (valide) { var j = q.reponses.indexOf(i) >= 0, ch = choisis.indexOf(i) >= 0; c += j && ch ? " juste" : ch ? " faux" : j ? " oubli" : ""; }
      else if (choisis.indexOf(i) >= 0) c += " choisi";
      return '<button class="' + c + '" data-prop="' + prefixe + "|" + i + '"' + (valide ? " disabled" : "") + '><span class="lettre">' + "ABCDEFGH"[i] + "</span><span>" + esc(p) + "</span></button>";
    }).join("");
    if (valide) {
      var n = q.type === "QRU" ? (choisis[0] === q.reponses[0] ? 1 : 0) : noteQRM(choisis, q.reponses, q.propositions.length);
      h += '<div class="correction"><span class="score">' + "Note : " + String(n).replace(".", ",") + " / 1</span> — réponse" + (q.reponses.length > 1 ? "s attendues" : " attendue") + " : <b>" + q.reponses.map(function (i) { return "ABCDEFGH"[i]; }).join(", ") + "</b>" + formatExpl(q.explication) + "</div>";
    }
    return h;
  }
  function badgeRang(r) { return r ? '<span class="pastille rang-b rang-' + esc(r) + '">Rang ' + esc(r) + "</span>" : ""; }
  function pageQuiz() {
    if (!quiz.liste.length && quiz.type === "Tous" && quiz.theme === "Tous") filtrerQuiz();
    var themes = ["Tous"].concat(Q.map(function (q) { return q.theme; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).sort());
    var faits = Object.keys(quiz.scores).length, somme = Object.keys(quiz.scores).reduce(function (s, k) { return s + quiz.scores[k]; }, 0);
    var h = '<div class="filtres">' + ["Tous", "QRU", "QRM", "QROC", "KFP"].map(function (t) { return '<button class="chip' + (quiz.type === t ? " actif" : "") + '" data-qtype="' + t + '">' + t + "</button>"; }).join("") + "</div>" +
      '<select class="champ" id="q-theme" style="margin-bottom:10px">' + themes.map(function (t) { return "<option" + (t === quiz.theme ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select>" +
      '<p class="petit doux">' + Q.length + " cas &amp; questions (format UNESS · Rangs A et B) · vous avez répondu à " + faits + (faits ? " (moyenne " + (Math.round(100 * somme / faits) / 10).toString().replace(".", ",") + "/10)" : "") +
      ". QRM notées comme à l'EDN : 0 discordance = 1 ; 1 = 0,5 ; 2 = 0,2 ; ≥ 3 = 0.</p>";
    var admin = estMarie();
    if (admin) h += '<div class="ligne-flex" style="margin-bottom:10px"><button class="btn sec" data-act="q-nouvelle">＋ Nouvelle question</button></div>';
    var fin = admin && QSUPPR.length ? '<details class="bloc"><summary>Questions supprimées (' + QSUPPR.length + ")</summary><div>" + QSUPPR.map(function (q) {
      return '<div class="ligne-flex" style="justify-content:space-between;margin:6px 0"><span class="petit">n° ' + NUM[q.id] + " · " + esc(q.type) + " · " + esc(String(q.enonce || q.vignette || "").slice(0, 70)) + '…</span><button class="btn discret" data-qretablir="' + esc(q.id) + '">Rétablir</button></div>';
    }).join("") + "</div></details>" : "";
    if (!quiz.liste.length) return h + '<p class="doux">Aucune question pour ce filtre.</p>' + fin;
    var q = quiz.liste[quiz.idx];
    var itemTxt = q.source && q.source.item ? " · Item " + esc(String(q.source.item)) : "";
    h += '<div class="carte"><div class="ligne-flex" style="justify-content:space-between;flex-wrap:wrap;gap:6px"><span class="ligne-flex" style="gap:6px"><span class="pastille">n° ' + NUM[q.id] + " · " + q.type + "</span>" + (q.type !== "KFP" ? badgeRang(q.rang) : "") + '</span><span class="petit doux">' + (quiz.idx + 1) + " / " + quiz.liste.length + " · " + esc(q.theme) + itemTxt + "</span></div>" +
      (admin ? '<div class="ligne-flex" style="justify-content:space-between;margin-top:8px"><span class="petit doux">' + (QMODIF[q.id] ? "Question " + QMODIF[q.id] + " sur le site" : "") + '</span><button class="btn discret" data-qmodif="' + esc(q.id) + '">Modifier</button></div>' : "");
    if (q.type === "KFP") {
      h += '<div class="q-vignette-kfp"><b>Vignette clinique</b><p>' + esc(q.vignette) + "</p>" + imgQuiz(q) + "</div>";
      for (var e = 0; e <= quiz.etape && e < q.etapes.length; e++) {
        var et = q.etapes[e], st = quiz.kfp[e] || { rep: null, valide: false };
        h += '<div class="etape"><div class="ligne-flex" style="gap:6px;margin-bottom:6px"><b>Question ' + (e + 1) + " (" + et.type + ")</b>" + badgeRang(et.rang) + "</div>" +
          (et.contexte ? '<p class="q-contexte">' + esc(et.contexte) + "</p>" : "") +
          imgQuiz(et) +
          '<p class="q-stem">' + esc(et.question) + "</p>" +
          blocQuestion(et, st.rep, st.valide, "k" + e) +
          (!st.valide ? '<button class="btn" style="margin-top:8px" data-valider="k' + e + '">Valider</button>' : "") + "</div>";
      }
      var fini = quiz.kfp[q.etapes.length - 1] && quiz.kfp[q.etapes.length - 1].valide;
      if (quiz.kfp[quiz.etape] && quiz.kfp[quiz.etape].valide && !fini) h += '<button class="btn sec" data-act="kfp-suite">Question suivante du cas →</button>';
      if (fini) {
        var tot = q.etapes.reduce(function (s, et2, i) { return s + noter(et2, quiz.kfp[i].rep); }, 0);
        h += '<div class="correction"><span class="score">Score du KFP : ' + String(Math.round(tot * 10) / 10).replace(".", ",") + " / " + q.etapes.length + "</span></div>" + srcHtml(q.source);
      }
    } else {
      h += '<p class="q-vignette">' + esc(q.enonce) + "</p>" + imgQuiz(q) +
        (q.question ? '<p class="q-stem">' + esc(q.question) + "</p>" : (q.type === "QRM" ? '<p class="petit doux">Plusieurs réponses attendues.</p>' : "")) +
        blocQuestion(q, quiz.rep, quiz.valide, "q") +
        (!quiz.valide ? '<button class="btn" style="margin-top:8px" data-valider="q">Valider</button>' : srcHtml(q.source));
    }
    h += '</div><div class="ligne-flex" style="justify-content:space-between"><button class="btn discret" data-act="q-prec">← Précédente</button><button class="btn discret" data-act="q-hasard">Au hasard</button><button class="btn sec" data-act="q-suiv">Suivante →</button></div>';
    return h + (fin ? '<div style="margin-top:14px">' + fin + "</div>" : "");
  }

  /* ---------------- modifier une question (Marie) ---------------- */
  var edition = null;   // { id, q : brouillon, base : vient du fichier ? }
  var LETTRES = "ABCDEFGH";
  function copie(o) { return JSON.parse(JSON.stringify(o)); }
  function poserChemin(o, chemin, v) {
    var p = chemin.split(".");
    for (var i = 0; i < p.length - 1; i++) { if (o[p[i]] == null) o[p[i]] = {}; o = o[p[i]]; }
    o[p[p.length - 1]] = v;
  }
  function lireChemin(o, chemin) { return chemin ? chemin.split(".").reduce(function (x, k) { return x == null ? x : x[k]; }, o) : o; }
  function preparerBloc(b, type) {      // complète les champs nécessaires quand on change de type
    b.type = type;
    if (type === "QROC") { if (!b.accepte) b.accepte = []; if (b.reponseAffichee == null) b.reponseAffichee = ""; }
    else {
      if (!b.propositions || b.propositions.length < 2) b.propositions = (b.propositions || []).concat(["", "", "", "", ""]).slice(0, 5);
      b.reponses = (b.reponses || []).filter(function (i) { return i < b.propositions.length; });
      if (type === "QRU") b.reponses = b.reponses.slice(0, 1);
    }
    if (b.explication == null) b.explication = "";
  }
  function nouvelleEdition(id) {
    if (id === "nouveau") {
      var q = { type: "QRU", theme: quiz.theme !== "Tous" ? quiz.theme : "", enonce: "", source: { item: "", intitule: "" } };
      preparerBloc(q, "QRU");
      return { id: "m-" + Date.now().toString(36), q: q, base: false, nouveau: true };
    }
    var x = Q.filter(function (y) { return y.id === id; })[0];
    return x ? { id: id, q: copie(x), base: BASE.some(function (b) { return b.id === id; }) } : null;
  }
  function edZone(chemin, val, opts) {
    opts = opts || {};
    return '<textarea class="champ ed-texte" rows="' + (opts.rows || 3) + '" data-f="' + chemin + '"' + (opts.lignes ? ' data-lignes="1"' : "") + ' placeholder="' + esc(opts.ph || "") + '">' + esc(val) + "</textarea>";
  }
  function edLigne(chemin, val, ph) { return '<input class="champ" data-f="' + chemin + '" value="' + esc(val == null ? "" : val) + '" placeholder="' + esc(ph || "") + '">'; }
  function edTitre(t, aide) { return '<div class="ed-lab">' + t + (aide ? ' <span class="doux">' + aide + "</span>" : "") + "</div>"; }
  function edReponses(b, p) {
    if (b.type === "QROC") {
      return edTitre("Réponse attendue", "(affichée dans la correction)") + edLigne(p + "reponseAffichee", b.reponseAffichee, "Ex. : Virus respiratoire syncytial (VRS)") +
        edTitre("Réponses acceptées comme justes", "(une par ligne ; majuscules et accents indifférents)") +
        edZone(p + "accepte", (b.accepte || []).join("\n"), { lignes: true, rows: 4, ph: "vrs\nvirus respiratoire syncytial" });
    }
    return edTitre("Propositions", b.type === "QRU" ? "(cochez LA bonne réponse)" : "(cochez toutes les bonnes réponses)") +
      b.propositions.map(function (t, i) {
        var juste = b.reponses.indexOf(i) >= 0;
        return '<div class="ed-prop' + (juste ? " juste" : "") + '"><label class="ed-coche"><input type="checkbox" data-juste="' + p + "|" + i + '"' + (juste ? " checked" : "") + "><b>" + LETTRES[i] + "</b></label>" +
          edZone(p + "propositions." + i, t, { rows: 2, ph: "Proposition " + LETTRES[i] }) +
          '<button class="ed-x" data-ed="prop-suppr" data-p="' + p + '" data-i="' + i + '" aria-label="Supprimer la proposition">×</button></div>';
      }).join("") +
      (b.propositions.length < 8 ? '<button class="btn discret" data-ed="prop-ajout" data-p="' + p + '">＋ Ajouter une proposition</button>' : "");
  }
  function edType(chemin, val, kfp) {
    return '<select class="champ" data-edtype="' + chemin + '">' + (kfp ? ["QRU", "QRM", "QROC", "KFP"] : ["QRU", "QRM", "QROC"]).map(function (t) {
      return "<option" + (t === val ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>";
  }
  function pageQuizEdit(id) {
    if (!estMarie()) return '<div class="carte"><p>Réservé à Marie.</p></div>';
    if (!edition || edition.id !== id) edition = nouvelleEdition(id);
    if (!edition) return '<div class="carte"><p>Question introuvable.</p><button class="btn sec" data-go="#quiz">Retour au quiz</button></div>';
    var q = edition.q, themes = Q.map(function (x) { return x.theme; }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }).sort();
    var h = '<div class="carte"><div class="ligne-flex" style="justify-content:space-between"><span class="pastille">' + (edition.nouveau ? "Nouvelle question" : "n° " + NUM[edition.id]) + "</span>" +
      (QMODIF[edition.id] ? '<span class="petit doux">' + (QMODIF[edition.id] === "modifiée" ? "déjà modifiée sur le site" : "ajoutée sur le site") + "</span>" : "") + "</div>" +
      edTitre("Type") + edType("", q.type, true) +
      (q.type !== "KFP" ? edTitre("Rang R2C", "(A ou B)") + '<select class="champ" data-f="rang">' + ["", "A", "B"].map(function (r) { return '<option value="' + r + '"' + ((q.rang || "") === r ? " selected" : "") + ">" + (r ? "Rang " + r : "Non précisé") + "</option>"; }).join("") + "</select>" : "") +
      edTitre("Thème") + '<input class="champ" list="ed-themes" data-f="theme" value="' + esc(q.theme) + '" placeholder="Ex. : Infectiologie"><datalist id="ed-themes">' + themes.map(function (t) { return '<option value="' + esc(t) + '">'; }).join("") + "</datalist>";
    if (q.type === "KFP") {
      h += edTitre("Vignette clinique commune", "(sans nom réel de patient)") + edZone("vignette", q.vignette, { rows: 5 }) + "</div>";
      q.etapes.forEach(function (et, e) {
        var p = "etapes." + e + ".";
        h += '<div class="carte"><div class="ligne-flex" style="justify-content:space-between"><b>Question ' + (e + 1) + " du cas</b>" +
          (q.etapes.length > 1 ? '<button class="btn discret" data-ed="etape-suppr" data-i="' + e + '">Supprimer</button>' : "") + "</div>" +
          edTitre("Type") + edType("etapes." + e, et.type, false) +
          edTitre("Rang R2C", "(A ou B)") + '<select class="champ" data-f="' + p + 'rang">' + ["", "A", "B"].map(function (r) { return '<option value="' + r + '"' + ((et.rang || "") === r ? " selected" : "") + ">" + (r ? "Rang " + r : "Non précisé") + "</option>"; }).join("") + "</select>" +
          edTitre("Évolution clinique de l'étape", "(facultatif)") + edZone(p + "contexte", et.contexte || "", { rows: 2 }) +
          edTitre("Question") + edZone(p + "question", et.question, { rows: 2 }) +
          edReponses(et, p) +
          edTitre("Explication", "(affichée après la réponse — une ligne par proposition A–E)") + edZone(p + "explication", et.explication, { rows: 5 }) + "</div>";
      });
      h += '<button class="btn sec plein" data-ed="etape-ajout" style="margin-bottom:12px">＋ Ajouter une question au cas</button><div class="carte">';
    } else {
      h += edTitre("Vignette clinique / Énoncé", "(sans nom réel de patient)") + edZone("enonce", q.enonce, { rows: 5 }) +
        edTitre("Question posée", "(facultatif, affichée en gras sous la vignette)") + edZone("question", q.question || "", { rows: 2 }) +
        edReponses(q, "") +
        edTitre("Explication", "(affichée après la réponse — une ligne par proposition A–E)") + edZone("explication", q.explication, { rows: 5 });
    }
    var s = q.source || {};
    h += edTitre("Source (Collège de pédiatrie, 9e éd.)") +
      '<div class="ed-source">' + edLigne("source.chapitre", s.chapitre, "Chapitre n°") + edLigne("source.item", s.item, "Item n°") + edLigne("source.page", s.page, "Pages PDF") + "</div>" +
      edLigne("source.section", s.section, "Section du Collège") +
      '<div style="margin-top:6px">' + edLigne("source.intitule", s.intitule, "Intitulé de l'item") + "</div>" +
      '<div style="margin-top:6px">' + edLigne("source.autre", s.autre, "Voir aussi (recommandation, article…)") + "</div></div>" +
      '<button class="btn plein" data-ed="enregistrer">Enregistrer</button>' +
      '<p class="petit doux" style="text-align:center">La question est mise à jour pour tous les externes dès l\'enregistrement.</p>' +
      '<div class="ligne-flex" style="justify-content:space-between;margin-top:10px"><button class="btn discret" data-ed="annuler">Annuler</button>' +
      (edition.base && QMODIF[edition.id] ? '<button class="btn discret" data-ed="origine">Version d\'origine</button>' : "") +
      (!edition.nouveau ? '<button class="btn danger" data-ed="supprimer">Supprimer</button>' : "") + "</div>";
    return h;
  }
  function nettoyerBloc(b, nom) {   // renvoie un message d'erreur, ou "" si tout va bien
    if (b.type === "QROC") {
      b.accepte = (b.accepte || []).map(function (a) { return String(a).trim(); }).filter(Boolean);
      b.reponseAffichee = String(b.reponseAffichee || "").trim() || b.accepte[0] || "";
      delete b.propositions; delete b.reponses;
      if (!b.accepte.length) return nom + " : indiquez au moins une réponse acceptée.";
    } else {
      b.propositions = b.propositions.map(function (t) { return String(t).trim(); });
      for (var i = 0; i < b.propositions.length; i++) if (!b.propositions[i]) return nom + " : la proposition " + LETTRES[i] + " est vide (remplissez-la ou supprimez-la avec ×).";
      if (b.propositions.length < 2) return nom + " : il faut au moins 2 propositions.";
      b.reponses = b.reponses.filter(function (i) { return i < b.propositions.length; }).sort();
      if (b.type === "QRU" && b.reponses.length !== 1) return nom + " : cochez une bonne réponse (et une seule).";
      if (b.type === "QRM" && !b.reponses.length) return nom + " : cochez au moins une bonne réponse.";
      delete b.accepte; delete b.reponseAffichee;
    }
    b.explication = String(b.explication || "").trim();
    return "";
  }
  function enregistrerEdition() {
    var q = copie(edition.q), err = "";
    q.theme = String(q.theme || "").trim();
    if (!q.theme) err = "Indiquez un thème.";
    q.rang = String(q.rang || "").trim(); if (!q.rang) delete q.rang;
    if (q.type === "KFP") {
      q.vignette = String(q.vignette || "").trim(); delete q.enonce; delete q.question; delete q.explication;
      if (!err && !q.vignette) err = "La vignette est vide.";
      q.etapes.forEach(function (et, e) {
        et.question = String(et.question || "").trim();
        et.contexte = String(et.contexte || "").trim(); if (!et.contexte) delete et.contexte;
        et.rang = String(et.rang || "").trim(); if (!et.rang) delete et.rang;
        if (!err && !et.question) err = "Question " + (e + 1) + " du cas : le texte est vide.";
        if (!err) err = nettoyerBloc(et, "Question " + (e + 1) + " du cas");
      });
    } else {
      q.enonce = String(q.enonce || "").trim(); delete q.vignette; delete q.etapes;
      q.question = String(q.question || "").trim(); if (!q.question) delete q.question;
      if (!err && !q.enonce) err = "L'énoncé est vide.";
      if (!err) err = nettoyerBloc(q, "Propositions");
    }
    if (err) { toast(err); return; }
    var s = q.source || {};
    ["chapitre", "item", "section", "page", "intitule", "autre"].forEach(function (k) { s[k] = String(s[k] == null ? "" : s[k]).trim(); if (!s[k]) delete s[k]; });
    if (s.item && /^\d+$/.test(s.item)) s.item = +s.item;
    if (s.chapitre && /^\d+$/.test(s.chapitre)) s.chapitre = +s.chapitre;
    if (Object.keys(s).length) q.source = s; else delete q.source;
    var id = edition.id;
    envoyer({ action: "quizSet", code: codeMarie, id: id, question: q }).then(function (r) {
      if (!r.ok) return;
      toast("Question enregistrée"); edition = null; montrerQuestion(id);
    });
  }
  function montrerQuestion(id) {
    quiz.type = "Tous"; quiz.theme = "Tous"; quiz.liste = Q.slice(); nouvelleQuestion();
    quiz.idx = Math.max(0, quiz.liste.map(function (q) { return q.id; }).indexOf(id));
    if (location.hash === "#quiz") rendre(); else location.hash = "#quiz";
  }
  function actionEdition(a, ds) {
    var q = edition && edition.q; if (!q) return;
    if (a === "prop-ajout") { var b = lireChemin(q, ds.p.replace(/\.$/, "")); b.propositions.push(""); rendre(); return; }
    if (a === "prop-suppr") {
      var b2 = lireChemin(q, ds.p.replace(/\.$/, "")), i = +ds.i;
      if (b2.propositions.length <= 2) { toast("Il faut au moins 2 propositions"); return; }
      b2.propositions.splice(i, 1);
      b2.reponses = b2.reponses.filter(function (x) { return x !== i; }).map(function (x) { return x > i ? x - 1 : x; });
      rendre(); return;
    }
    if (a === "etape-ajout") { var et = { question: "" }; preparerBloc(et, "QRU"); q.etapes.push(et); rendre(); return; }
    if (a === "etape-suppr") { if (confirm("Supprimer la question " + (+ds.i + 1) + " du cas ?")) { q.etapes.splice(+ds.i, 1); rendre(); } return; }
    if (a === "enregistrer") { enregistrerEdition(); return; }
    if (a === "annuler") { edition = null; location.hash = "#quiz"; return; }
    if (a === "origine") {
      if (!confirm("Annuler toutes vos modifications de cette question et revenir à la version d'origine ?")) return;
      var id0 = edition.id;
      envoyer({ action: "quizSet", code: codeMarie, id: id0, retablir: true }).then(function (r) { if (r.ok) { toast("Version d'origine rétablie"); edition = null; montrerQuestion(id0); } });
      return;
    }
    if (a === "supprimer") {
      if (!confirm("Supprimer cette question du quiz pour tous les externes ?" + (edition.base ? "\n(Vous pourrez la rétablir en bas de la page du quiz.)" : ""))) return;
      envoyer(edition.base ? { action: "quizSet", code: codeMarie, id: edition.id, supprimer: true } : { action: "quizSet", code: codeMarie, id: edition.id, retablir: true })
        .then(function (r) { if (r.ok) { toast("Question supprimée"); edition = null; location.hash = "#quiz"; } });
    }
  }
  function changerType(chemin, type) {
    var q = edition.q, b = lireChemin(q, chemin);
    if (!chemin && type === "KFP" && b.type !== "KFP") {
      b.vignette = b.vignette || b.enonce || "";
      if (!b.etapes || !b.etapes.length) { var et = { question: "" }; preparerBloc(et, "QRU"); b.etapes = [et]; }
      b.type = "KFP";
    } else if (!chemin && b.type === "KFP" && type !== "KFP") {
      b.enonce = b.enonce || b.vignette || ""; preparerBloc(b, type);
    } else preparerBloc(b, type);
    rendre();
  }

  /* ---------------- grilles d'ECOS en ligne (Marie) ---------------- */
  function construireEcos() {
    var en = etat.ecos || {}, ids = {}, tous = [];
    BASE_E.forEach(function (g) { ids[g.id] = 1; var o = en[g.id]; tous.push({ id: g.id, g: o ? o.q : g, modif: !!o, base: true, orig: g }); });
    Object.keys(en).filter(function (id) { return !ids[id]; })
      .sort(function (a, b) { return (en[a].cree || 0) - (en[b].cree || 0); })
      .forEach(function (id) { tous.push({ id: id, g: en[id].q, modif: true, base: false }); });
    E = []; ESUPPR = []; EMODIF = {};
    tous.forEach(function (x) {
      EMODIF[x.id] = x.modif ? (x.base ? "modifiée" : "ajoutée") : "";
      if (x.g) { x.g.id = x.id; E.push(x.g); } else if (x.base) ESUPPR.push(x.orig);
    });
  }
  var editionE = null;   // { id, g : brouillon, base, nouveau }
  function grilleVide() {
    return { titre: "", origine: "cree", auteurs: "", domaines: [], sdd: "", item: "", attendu: "", contexte: "",
      candidat: { situation: "", doit: [], doitPas: [] }, documents: [],
      patient: { identite: "", antecedents: "", motif: "", siDemande: [], etat: "", questions: [] }, cibles: [] };
  }
  function nouvelleEditionE(id) {
    if (id === "nouveau") {
      var gv = grilleVide(); gv.cibles = ["", "", "", "", "", "", "", "", "", ""];
      return { id: "e-" + Date.now().toString(36), g: gv, base: false, nouveau: true };
    }
    var x = E.filter(function (y) { return y.id === id; })[0];
    if (!x) return null;
    var g = Object.assign(grilleVide(), copie(x));
    if (!g.cibles.length) g.cibles = [""];
    g.candidat = Object.assign(grilleVide().candidat, g.candidat); g.patient = Object.assign(grilleVide().patient, g.patient);
    return { id: id, g: g, base: BASE_E.some(function (b) { return b.id === id; }) };
  }
  function eZone(chemin, val, rows, ph) {
    var lignes = Array.isArray(val);
    return '<textarea class="champ ed-texte" rows="' + (rows || 3) + '" data-fe="' + chemin + '"' + (lignes ? ' data-lignes="1"' : "") + ' placeholder="' + esc(ph || "") + '">' + esc(lignes ? val.join("\n") : (val || "")) + "</textarea>";
  }
  function eLigne(chemin, val, ph) { return '<input class="champ" data-fe="' + chemin + '" value="' + esc(val || "") + '" placeholder="' + esc(ph || "") + '">'; }
  var UNE_PAR_LIGNE = "(un élément par ligne)";
  function pageEcosEdit(id) {
    if (!estMarie()) return '<div class="carte"><p>Réservé à Marie.</p></div>';
    if (!editionE || editionE.id !== id) editionE = nouvelleEditionE(id);
    if (!editionE) return '<div class="carte"><p>Grille introuvable.</p><button class="btn sec" data-go="#arc/grilles">Retour aux grilles</button></div>';
    var g = editionE.g;
    var h = '<div class="carte"><h3>Page de garde</h3>' +
      edTitre("Titre de la station") + eLigne("titre", g.titre, "Ex. : Bronchiolite et DRP") +
      edTitre("Origine") + '<select class="champ" data-fe="origine"><option value="cree"' + (g.origine !== "drive" ? " selected" : "") + '>Nouvelle grille</option><option value="drive"' + (g.origine === "drive" ? " selected" : "") + ">Drive du service</option></select>" +
      edTitre("Auteur(s)") + eLigne("auteurs", g.auteurs, "Ex. : Dr …, 12/2026") +
      edTitre("Domaine(s)", UNE_PAR_LIGNE) + eZone("domaines", g.domaines, 2, "Éducation et prévention (majeur)") +
      edTitre("Situation de départ") + eZone("sdd", g.sdd, 2) +
      edTitre("Objectif de connaissance", "(item R2C)") + eZone("item", g.item, 2, "Item … — …") +
      edTitre("Attendu d'apprentissage") + eZone("attendu", g.attendu, 2) +
      edTitre("Contexte", "(sans nom réel de patient)") + eZone("contexte", g.contexte, 3) + "</div>" +
      '<div class="carte"><h3>Vignette candidat</h3>' +
      edTitre("Situation") + eZone("candidat.situation", g.candidat.situation, 4) +
      edTitre("Vous devez", UNE_PAR_LIGNE) + eZone("candidat.doit", g.candidat.doit, 3) +
      edTitre("Vous ne devez pas", UNE_PAR_LIGNE) + eZone("candidat.doitPas", g.candidat.doitPas, 2) + "</div>" +
      '<div class="carte"><h3>Documents remis par l\'évaluateur</h3>' +
      (g.documents.length ? "" : '<p class="petit doux">Aucun document (examen clinique, résultats, photo…).</p>') +
      g.documents.map(function (d, i) {
        var p = "documents." + i + ".";
        return '<div class="ed-doc"><div class="ligne-flex" style="justify-content:space-between"><b>Document ' + (i + 1) + '</b><button class="btn discret" data-ede="doc-suppr" data-i="' + i + '">Supprimer</button></div>' +
          edTitre("Titre") + eLigne(p + "titre", d.titre, "Ex. : Résultats du bilan (à donner si demandé)") +
          edTitre("Contenu", UNE_PAR_LIGNE) + eZone(p + "lignes", d.lignes || [], 3, "CRP 165 mg/L") +
          (d.img ? '<img src="' + esc(d.img) + '" alt="" style="display:block;width:100%;max-width:200px;margin:10px auto 0;border-radius:12px">' : "") +
          edTitre("Photo", "(facultatif : adresse d'une image)") + eLigne(p + "img", d.img, "https://…") +
          edTitre("Description attendue", "(cachée, à déplier)") + eZone(p + "legende", d.legende, 2) +
          edTitre("Crédit de la photo") + eLigne(p + "credit", d.credit, "Photo : …, Wikimedia Commons, licence …") + "</div>";
      }).join("") +
      '<button class="btn discret" data-ede="doc-ajout">＋ Ajouter un document</button></div>' +
      '<div class="carte"><h3>Vignette patient standardisé</h3>' +
      edTitre("Identité / contexte") + eZone("patient.identite", g.patient.identite, 2) +
      edTitre("Antécédents") + eZone("patient.antecedents", g.patient.antecedents, 2) +
      edTitre("Motif de venue") + eZone("patient.motif", g.patient.motif, 2) +
      edTitre("Si demandé spécifiquement", UNE_PAR_LIGNE) + eZone("patient.siDemande", g.patient.siDemande, 3) +
      edTitre("État d'esprit") + eZone("patient.etat", g.patient.etat, 2) +
      edTitre("Questions à poser", UNE_PAR_LIGNE) + eZone("patient.questions", g.patient.questions, 2) + "</div>" +
      '<div class="carte"><h3>Grille d\'évaluation</h3>' +
      edTitre("Objectifs ciblés", "(10 en général)") +
      g.cibles.map(function (c, i) {
        return '<div class="ed-prop"><span class="ed-coche"><b>' + (i + 1) + "</b></span>" + eZone("cibles." + i, c, 2, "Objectif " + (i + 1)) +
          '<button class="ed-x" data-ede="cible-suppr" data-i="' + i + '" aria-label="Supprimer l\'objectif">×</button></div>';
      }).join("") +
      '<button class="btn discret" data-ede="cible-ajout">＋ Ajouter un objectif</button>' +
      '<p class="petit doux">Les 5 objectifs généraux (communication, structure…) sont ajoutés automatiquement.</p></div>' +
      '<button class="btn plein" data-ede="enregistrer">Enregistrer</button>' +
      '<p class="petit doux" style="text-align:center">La grille est mise à jour pour tous les externes dès l\'enregistrement.</p>' +
      '<div class="ligne-flex" style="justify-content:space-between;margin-top:10px"><button class="btn discret" data-ede="annuler">Annuler</button>' +
      (editionE.base && EMODIF[editionE.id] ? '<button class="btn discret" data-ede="origine">Version d\'origine</button>' : "") +
      (!editionE.nouveau ? '<button class="btn danger" data-ede="supprimer">Supprimer</button>' : "") + "</div>";
    return h;
  }
  function nettoyer(v) {
    if (Array.isArray(v)) return v.map(function (x) { return x && typeof x === "object" ? nettoyer(x) : String(x == null ? "" : x).trim(); }).filter(Boolean);
    if (v && typeof v === "object") { Object.keys(v).forEach(function (k) { v[k] = nettoyer(v[k]); }); return v; }
    return typeof v === "string" ? v.trim() : v;
  }
  function enregistrerEditionE() {
    var g = nettoyer(copie(editionE.g));
    g.documents = g.documents.map(function (d) { Object.keys(d).forEach(function (k) { if (!d[k] || (Array.isArray(d[k]) && !d[k].length)) delete d[k]; }); return d; })
      .filter(function (d) { return Object.keys(d).length; });
    if (!g.titre) { toast("Indiquez le titre de la station."); return; }
    if (!g.cibles.length) { toast("Indiquez au moins un objectif ciblé."); return; }
    for (var i = 0; i < g.documents.length; i++) if (!g.documents[i].titre) { toast("Document " + (i + 1) + " : indiquez un titre."); return; }
    var id = editionE.id;
    envoyer({ action: "ecosSet", code: codeMarie, id: id, question: g }).then(function (r) {
      if (!r.ok) return;
      toast("Grille enregistrée"); editionE = null; location.hash = "#ecos/" + id;
    });
  }
  function actionEditionE(a, ds) {
    var g = editionE && editionE.g; if (!g) return;
    if (a === "cible-ajout") { g.cibles.push(""); rendre(); return; }
    if (a === "cible-suppr") { g.cibles.splice(+ds.i, 1); rendre(); return; }
    if (a === "doc-ajout") { g.documents.push({ titre: "", lignes: [] }); rendre(); return; }
    if (a === "doc-suppr") { if (confirm("Supprimer le document " + (+ds.i + 1) + " ?")) { g.documents.splice(+ds.i, 1); rendre(); } return; }
    if (a === "enregistrer") { enregistrerEditionE(); return; }
    var id = editionE.id;
    if (a === "annuler") { editionE = null; location.hash = E.some(function (x) { return x.id === id; }) ? "#ecos/" + id : "#arc/grilles"; return; }
    if (a === "origine") {
      if (!confirm("Annuler toutes vos modifications de cette grille et revenir à la version d'origine ?")) return;
      envoyer({ action: "ecosSet", code: codeMarie, id: id, retablir: true }).then(function (r) { if (r.ok) { toast("Version d'origine rétablie"); editionE = null; location.hash = "#ecos/" + id; } });
      return;
    }
    if (a === "supprimer") {
      if (!confirm("Supprimer cette grille pour tous les externes ?" + (editionE.base ? "\n(Vous pourrez la rétablir en bas de la liste des grilles.)" : ""))) return;
      envoyer(editionE.base ? { action: "ecosSet", code: codeMarie, id: id, supprimer: true } : { action: "ecosSet", code: codeMarie, id: id, retablir: true })
        .then(function (r) { if (r.ok) { toast("Grille supprimée"); editionE = null; location.hash = "#arc/grilles"; } });
    }
  }

  /* ---------------- crédits ---------------- */
  function pageCredits() {
    return '<div class="carte"><h3>À propos</h3><p>Site des externes du service de pédiatrie générale de l\'hôpital Armand Trousseau (AP-HP), stage ' + esc(S.stage.periode) + ".</p>" +
      "<p><b>Site géré par Dr Marie Parizot</b>, Cheffe de Clinique, service de pédiatrie générale du Pr Lorrot, CHU Armand Trousseau.</p>" +
      "<p>Contenu repris du livret d'accueil des externes. Quiz et grilles d'ECOS fondés sur le " + esc(window.REF_COLLEGE) + ".</p>" +
      '<p class="petit doux">Ne jamais écrire de nom, de date de naissance ou de numéro de dossier patient sur ce site.</p></div>' +
      '<div class="carte"><h3>Crédits photos</h3><ul>' + S.credits.map(function (c) { return '<li><a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.texte) + "</a></li>"; }).join("") + "</ul></div>" +
      '<button class="btn danger plein" data-act="deconnexion">Changer de prénom / se déconnecter</button>';
  }

  /* ---------------- événements ---------------- */
  app.addEventListener("click", function (ev) {
    var b = ev.target.closest("button,[data-go]"); if (!b) return;
    var ds = b.dataset;
    if (ds.go) { location.hash = ds.go; return; }
    if (ds.act === "retour") { var r = route(); location.hash = r.page === "college" && r.arg ? "#college" : r.page === "ecos" ? "#arc/grilles" : r.page === "quizedit" ? "#quiz" : r.page === "ecosedit" ? (E.some(function (x) { return x.id === r.arg; }) ? "#ecos/" + r.arg : "#arc/grilles") : r.page === "marie" && r.arg ? "#marie" : "#"; return; }
    if (ds.ede) { actionEditionE(ds.ede, ds); return; }
    if (ds.emodif) { editionE = null; location.hash = "#ecosedit/" + ds.emodif; return; }
    if (ds.act === "e-nouvelle") { editionE = nouvelleEditionE("nouveau"); location.hash = "#ecosedit/" + editionE.id; return; }
    if (ds.eretablir) { var ide = ds.eretablir; envoyer({ action: "ecosSet", code: codeMarie, id: ide, retablir: true }).then(function (r) { if (r.ok) { toast("Grille rétablie"); location.hash = "#ecos/" + ide; } }); return; }
    if (ds.ed) { actionEdition(ds.ed, ds); return; }
    if (ds.qmodif) { edition = null; location.hash = "#quizedit/" + ds.qmodif; return; }
    if (ds.act === "q-nouvelle") { edition = nouvelleEdition("nouveau"); location.hash = "#quizedit/" + edition.id; return; }
    if (ds.qretablir) { var idr = ds.qretablir; envoyer({ action: "quizSet", code: codeMarie, id: idr, retablir: true }).then(function (r) { if (r.ok) { toast("Question rétablie"); montrerQuestion(idr); } }); return; }
    if (ds.act === "moi") { location.hash = "#credits"; return; }
    if (ds.act === "deconnexion") { if (confirm("Se déconnecter de ce téléphone ?")) { moi = ""; codeMarie = ""; LS.del("prenom"); LS.del("code"); prives = null; privesEnCours = false; location.hash = ""; rendre(); } return; }
    if (ds.act === "imprimer") { window.print(); return; }
    if (ds.act === "lien-copier") {
      var l = lienExternes();
      (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(function () { toast("Lien copié"); })
        .catch(function () { window.prompt("Copiez le lien :", l); });
      return;
    }
    if (ds.act === "lien-partager") {
      navigator.share({ title: "Site des externes PG TRS", text: "Le site des externes de pédiatrie générale (Trousseau) :", url: lienExternes() }).catch(function () {});
      return;
    }
    if (ds.act === "recharger-prives") { chargerPrives(); return; }

    if (ds.slot) {
      var cle = ds.slot, v = etat.cases[cle], nom = v ? v.v : "";
      if (ds.med) {
        if (!estMarie()) return;
        var m = prompt("Médecin évaluateur (laisser vide pour effacer) :", nom); if (m === null) return;
        poser(cle, m.trim()); return;
      }
      if (estMarie()) {
        var p = prompt("Prénom de l'externe (laisser vide pour libérer la place) :", nom); if (p === null) return;
        poser(cle, joli(p)); return;
      }
      if (!nom) { poser(cle, moi).then(function (r) { if (r.ok) toast("Inscription enregistrée"); }); return; }
      if (norm(nom) === norm(moi)) { if (confirm("Libérer cette place ?")) poser(cle, ""); return; }
      return;
    }
    if (ds.consult) {
      var k = cleConsult(moi, ds.consult);
      if (etat.cases[k]) { if (confirm("Décocher cette consultation ?")) poser(k, ""); }
      else poser(k, aujourdhui());
      return;
    }
    if (ds.suppr) { if (confirm("Supprimer ce message ?")) envoyer({ action: "murSuppr", id: ds.suppr, prenom: moi, code: codeMarie }).then(rendre); return; }
    if (ds.ecos) { var c = LS.get("ecos-" + ds.ecos, {}); c[ds.it] = !c[ds.it]; LS.set("ecos-" + ds.ecos, c); rendre(); return; }
    if (ds.ecosRaz) { LS.del("ecos-" + ds.ecosRaz); rendre(); return; }

    /* quiz */
    if (ds.qtype) { quiz.type = ds.qtype; filtrerQuiz(); rendre(); return; }
    if (ds.prop) {
      var parts = ds.prop.split("|"), i = +parts[1], q = quiz.liste[quiz.idx];
      var cible = parts[0] === "q" ? q : q.etapes[+parts[0].slice(1)];
      var cur = parts[0] === "q" ? (quiz.rep || []) : ((quiz.kfp[+parts[0].slice(1)] || {}).rep || []);
      cur = cible.type === "QRU" ? [i] : (cur.indexOf(i) >= 0 ? cur.filter(function (x) { return x !== i; }) : cur.concat([i]));
      if (parts[0] === "q") quiz.rep = cur; else quiz.kfp[+parts[0].slice(1)] = { rep: cur, valide: false };
      rendre(); return;
    }
    if (ds.valider) {
      var qq = quiz.liste[quiz.idx];
      if (ds.valider === "q") {
        if (qq.type === "QROC") quiz.rep = (app.querySelector('[data-qroc="q"]') || {}).value || "";
        if (!quiz.rep || (Array.isArray(quiz.rep) && !quiz.rep.length) || quiz.rep === "") { toast("Choisissez une réponse"); return; }
        quiz.valide = true; quiz.scores[qq.id] = noter(qq, quiz.rep); LS.set("scores", quiz.scores);
      } else {
        var e = +ds.valider.slice(1), et = qq.etapes[e], st = quiz.kfp[e] || { rep: null };
        if (et.type === "QROC") st.rep = (app.querySelector('[data-qroc="k' + e + '"]') || {}).value || "";
        if (!st.rep || (Array.isArray(st.rep) && !st.rep.length)) { toast("Choisissez une réponse"); return; }
        st.valide = true; quiz.kfp[e] = st;
        if (e === qq.etapes.length - 1) {
          var tot = qq.etapes.reduce(function (s, x, j) { return s + noter(x, quiz.kfp[j].rep); }, 0);
          quiz.scores[qq.id] = tot / qq.etapes.length; LS.set("scores", quiz.scores);
        }
      }
      rendre(); return;
    }
    if (ds.act === "kfp-suite") { quiz.etape++; rendre(); return; }
    if (ds.act === "q-suiv") { quiz.idx = (quiz.idx + 1) % quiz.liste.length; nouvelleQuestion(); rendre(); return; }
    if (ds.act === "q-prec") { quiz.idx = (quiz.idx - 1 + quiz.liste.length) % quiz.liste.length; nouvelleQuestion(); rendre(); return; }
    if (ds.act === "q-hasard") { quiz.idx = Math.floor(Math.random() * quiz.liste.length); nouvelleQuestion(); rendre(); return; }
  });

  app.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.id === "q-theme") { quiz.theme = t.value; filtrerQuiz(); rendre(); }
    if (editionE && t.dataset.fe === "origine") editionE.g.origine = t.value;
    if (edition && t.dataset.edtype != null) changerType(t.dataset.edtype, t.value);
    if (edition && t.dataset.f) poserChemin(edition.q, t.dataset.f, t.dataset.lignes ? t.value.split("\n") : t.value);
    if (edition && t.dataset.juste) {
      var pj = t.dataset.juste.split("|"), bj = lireChemin(edition.q, pj[0].replace(/\.$/, "")), ij = +pj[1];
      if (bj.type === "QRU") bj.reponses = t.checked ? [ij] : [];
      else bj.reponses = t.checked ? bj.reponses.concat([ij]) : bj.reponses.filter(function (x) { return x !== ij; });
      rendre();
    }
    if (t.dataset.consultDate) poser(cleConsult(moi, t.dataset.consultDate), t.value || (etat.cases[cleConsult(moi, t.dataset.consultDate)] ? "✓" : ""));
  });
  app.addEventListener("input", function (ev) {
    var t = ev.target;
    if (editionE && t.dataset.fe) { poserChemin(editionE.g, t.dataset.fe, t.dataset.lignes ? t.value.split("\n") : t.value); return; }
    if (edition && t.dataset.f) { poserChemin(edition.q, t.dataset.f, t.dataset.lignes ? t.value.split("\n") : t.value); return; }
    if (t.id === "coll-rech") { filtrerCollege(t.value); return; }
    if (t.dataset.qroc) { if (t.dataset.qroc === "q") quiz.rep = t.value; else { var e = +t.dataset.qroc.slice(1); quiz.kfp[e] = { rep: t.value, valide: false }; } }
  });
  app.addEventListener("submit", function (ev) {
    var f = ev.target;
    if (f.id === "f-mur") {
      ev.preventDefault(); var t = document.getElementById("t-mur").value.trim(); if (!t) return;
      envoyer({ action: "mur", prenom: moi, texte: t }).then(function (r) { if (r.ok) rendre(); });
    }
    if (f.id === "f-marie") {
      ev.preventDefault(); var m = document.getElementById("t-marie").value.trim(); if (!m) return;
      var btn = f.querySelector("button"), dest = f.dataset.dest || "";
      btn.disabled = true;
      var charge = estMarie() ? { action: "prive", code: codeMarie, a: dest, texte: m } : { action: "prive", prenom: moi, texte: m };
      envoyer(charge).then(function (r) {
        if (r.ok) {
          if (r.messages) prives = r.messages;
          toast(estMarie() ? "Réponse envoyée" : "Message envoyé à Marie");
          rendre();
        } else btn.disabled = false;
      });
    }
    if (f.id === "f-marie-nouveau") {
      ev.preventDefault(); var destNom = joli(document.getElementById("marie-dest").value);
      if (!destNom || norm(destNom) === "marie") return;
      location.hash = "#marie/" + encodeURIComponent(destNom);
    }
  });

  /* ---------------- tirer pour rafraîchir ---------------- */
  (function () {
    var y0 = null, ind = document.getElementById("ptr"), actif = false;
    window.addEventListener("touchstart", function (e) { y0 = window.scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    window.addEventListener("touchmove", function (e) {
      if (y0 === null) return;
      actif = e.touches[0].clientY - y0 > 80; ind.classList.toggle("visible", actif);
    }, { passive: true });
    window.addEventListener("touchend", function () {
      if (actif) { prives = null; privesEnCours = false; ind.classList.add("tourne"); verifierVersion(); charger().then(function () { rendre(); setTimeout(function () { ind.classList.remove("visible", "tourne"); }, 300); }); }
      else ind.classList.remove("visible");
      y0 = null; actif = false;
    });
  })();

  /* Mise à jour du site : si une nouvelle version est en ligne, on recharge la page toute seule. */
  function verifierVersion() {
    var ici = versionSite();
    if (!ici) return;
    fetch("index.html?_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
      var enLigne = (t.match(/config\.js\?v=(\d+)/) || [])[1];
      if (enLigne && enLigne !== ici) location.reload();
    }).catch(function () {});
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { verifierVersion(); if (moi) charger().then(function () { if (!(document.activeElement && document.activeElement.matches("textarea,input,select"))) rendre(); }); } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});

  construireQuiz();
  construireEcos();
  rendre();
  if (moi) charger().then(rendre);
  verifierVersion();
})();
