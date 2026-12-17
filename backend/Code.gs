/**
 * Site des externes — serveur Google Apps Script (relié à une Google Sheet de Marie).
 * Stocke : cases d'inscription (ARC/ECOS, évaluations, consultations), mur de messages,
 * messages privés à Marie (envoyés aussi par e-mail au propriétaire de la feuille).
 *
 * Installation : voir backend/MODE-EMPLOI.md
 */

var FEUILLE_CASES = 'Cases';
var FEUILLE_MUR = 'Mur';
var FEUILLE_PRIVES = 'Messages à Marie';
var FEUILLE_QUIZ = 'Quiz';   // questions du quiz modifiées / ajoutées / supprimées par Marie depuis le site
var FEUILLE_ECOS = 'ECOS';   // grilles d'ECOS modifiées / ajoutées / supprimées par Marie depuis le site
// Empreinte (SHA-256) de la clé du lien secret : la clé elle-même n'est écrite nulle part ici.
var CLE_EMPREINTE = 'd1d9609d36db4e06a599645b09bfbf33198dcc71e78b7c91eb771028b508ca92';

function cleValide_(cle) {
  if (!cle) return false;
  var o = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(cle), Utilities.Charset.UTF_8);
  var hex = o.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
  return hex === CLE_EMPREINTE;
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Site des externes')
    .addItem('Définir mon code Marie', 'definirCodeMarie')
    .addItem('Envoyer les messages privés par mail : oui / non', 'basculerMail')
    .addToUi();
}

function definirCodeMarie() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Code Marie', 'Choisissez un code (6 caractères minimum). Il vous sera demandé sur le site quand vous vous identifiez « Marie ».', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var code = String(r.getResponseText() || '').trim();
  if (code.length < 6) { ui.alert('Code trop court (6 caractères minimum).'); return; }
  PropertiesService.getScriptProperties().setProperty('CODE_MARIE', code);
  preparerFeuilles_();
  ui.alert('Code enregistré.');
}

function basculerMail() {
  var p = PropertiesService.getScriptProperties();
  var actuel = p.getProperty('MAIL_OFF') === '1';
  p.setProperty('MAIL_OFF', actuel ? '0' : '1');
  SpreadsheetApp.getUi().alert(actuel ? 'Les messages privés vous seront envoyés par mail.' : 'Plus d\'envoi par mail (les messages restent dans la feuille).');
}

/* ------------------------------------------------------------------ */

function doGet(e) {
  return repondre_(function () {
    var p = (e && e.parameter) || {};
    if (!cleValide_(p.cle)) return { ok: false, erreur: 'Accès réservé' };
    if (p.action === 'ping') return { ok: true };
    return Object.assign({ ok: true }, etatPublic_());
  });
}

function doPost(e) {
  return repondre_(function () {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!cleValide_(d.cle)) return { ok: false, erreur: 'Accès réservé' };
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      switch (d.action) {
        case 'verifierCode': return { ok: estMarie_(d.code) };
        case 'set':          return poserCase_(d);
        case 'mur':          return posterMur_(d);
        case 'murSuppr':     return supprimerMur_(d);
        case 'prive':        return posterPrive_(d);
        case 'lirePrives':   return lirePrives_(d);
        case 'quizSet':      return poserQuestion_(d, FEUILLE_QUIZ);
        case 'ecosSet':      return poserQuestion_(d, FEUILLE_ECOS);
        default:             return { ok: false, erreur: 'Action inconnue' };
      }
    } finally {
      lock.releaseLock();
    }
  });
}

/* ------------------------------------------------------------------ */

function repondre_(fn) {
  var out;
  try { out = fn(); } catch (err) { out = { ok: false, erreur: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function feuille_(nom, entetes) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var f = ss.getSheetByName(nom);
  if (!f) {
    f = ss.insertSheet(nom); f.appendRow(entetes); f.setFrozenRows(1);
    // colonnes de texte en format « texte brut » (évite les conversions en date / nombre)
    var col = { 'Cases': [1, 2, 3], 'Mur': [1, 2, 3], 'Messages à Marie': [2, 3, 4], 'Quiz': [1, 2], 'ECOS': [1, 2] }[nom] || [];
    col.forEach(function (c) { f.getRange(1, c, f.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return f;
}
function preparerFeuilles_() {
  feuille_(FEUILLE_CASES, ['clé', 'valeur', 'par', 'horodatage']);
  feuille_(FEUILLE_MUR, ['id', 'prénom', 'message', 'horodatage']);
  feuillePrives_();
  feuille_(FEUILLE_QUIZ, ENTETES_QUIZ);
  feuille_(FEUILLE_ECOS, ENTETES_ECOS);
}

function norm_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function propre_(s, max) {
  var t = String(s || '').replace(/[<>]/g, '').trim().slice(0, max || 80);
  return /^[=+\-@]/.test(t) ? "'" + t : t; // jamais interprété comme une formule
}
function estMarie_(code) {
  var vrai = PropertiesService.getScriptProperties().getProperty('CODE_MARIE');
  return !!vrai && String(code || '') === vrai;
}

function lireCases_() {
  var f = feuille_(FEUILLE_CASES, ['clé', 'valeur', 'par', 'horodatage']);
  var tz = f.getParent().getSpreadsheetTimeZone();
  var v = f.getDataRange().getValues();
  var cases = {}, lignes = {};
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var raw = v[i][1];
    var val = raw instanceof Date ? Utilities.formatDate(raw, tz, 'yyyy-MM-dd') : String(raw);
    cases[v[i][0]] = { v: val, par: String(v[i][2]), ts: v[i][3] ? new Date(v[i][3]).getTime() : 0 };
    lignes[v[i][0]] = i + 1;
  }
  return { f: f, cases: cases, lignes: lignes };
}

function etatPublic_() {
  var c = lireCases_().cases;
  var f = feuille_(FEUILLE_MUR, ['id', 'prénom', 'message', 'horodatage']);
  var v = f.getDataRange().getValues(), mur = [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    mur.push({ id: String(v[i][0]), prenom: String(v[i][1]), texte: String(v[i][2]), ts: new Date(v[i][3]).getTime() });
  }
  mur.sort(function (a, b) { return b.ts - a.ts; });
  return { cases: c, mur: mur.slice(0, 300), quiz: lireQuiz_(FEUILLE_QUIZ).quiz, ecos: lireQuiz_(FEUILLE_ECOS).quiz };
}

/* ---------------- quiz modifié en ligne ----------------
   Une ligne par question : id, question (JSON, ou vide = supprimée), horodatage de création, de modification.
   La question en ligne remplace celle du fichier data/quiz.js qui porte le même id. */
var ENTETES_QUIZ = ['id', 'question (JSON ; vide = supprimée)', 'créée le', 'modifiée le'];
var ENTETES_ECOS = ['id', 'grille (JSON ; vide = supprimée)', 'créée le', 'modifiée le'];
function lireQuiz_(nom) {
  var f = feuille_(nom, nom === FEUILLE_ECOS ? ENTETES_ECOS : ENTETES_QUIZ), v = f.getDataRange().getValues(), quiz = {}, lignes = {};
  for (var i = 1; i < v.length; i++) {
    var id = String(v[i][0] || '');
    if (!id) continue;
    var q = null;
    if (v[i][1]) { try { q = JSON.parse(String(v[i][1])); } catch (e) { continue; } }
    quiz[id] = { q: q, cree: v[i][2] ? new Date(v[i][2]).getTime() : 0 };
    lignes[id] = i + 1;
  }
  return { f: f, quiz: quiz, lignes: lignes };
}
function poserQuestion_(d, nom) {
  if (!estMarie_(d.code)) return { ok: false, erreur: 'Réservé à Marie' };
  var id = String(d.id || '');
  if (!/^[a-z0-9-]{2,60}$/.test(id)) return { ok: false, erreur: 'Identifiant de question invalide' };
  var L = lireQuiz_(nom), maintenant = new Date(), json = '';
  if (d.retablir) {                      // revenir à la version du fichier
    if (L.lignes[id]) L.f.deleteRow(L.lignes[id]);
    return Object.assign({ ok: true }, etatPublic_());
  }
  if (!d.supprimer) {
    var q = d.question;
    if (!q || typeof q !== 'object') return { ok: false, erreur: 'Contenu invalide' };
    if (nom === FEUILLE_QUIZ && ['QRU', 'QRM', 'QROC', 'KFP'].indexOf(q.type) < 0) return { ok: false, erreur: 'Question invalide' };
    if (nom === FEUILLE_ECOS && (!q.titre || !Array.isArray(q.cibles))) return { ok: false, erreur: 'Grille invalide' };
    q.id = id;
    json = JSON.stringify(q);
    if (json.length > 45000) return { ok: false, erreur: 'Contenu trop long' };
  }
  if (L.lignes[id]) L.f.getRange(L.lignes[id], 2, 1, 3).setValues([[json, L.f.getRange(L.lignes[id], 3).getValue() || maintenant, maintenant]]);
  else L.f.appendRow([id, json, maintenant, maintenant]);
  return Object.assign({ ok: true }, etatPublic_());
}

/* Règles :
   - med|…               : réservé à Marie (médecins évaluateurs)
   - consult|<prénom>|…  : seulement l'externe concerné (ou Marie)
   - arc|… mi|… fin|…    : une case occupée ne peut être prise/vidée que par son auteur (ou Marie),
                           et un externe ne s'inscrit qu'une fois par type (arc / mi / fin). */
function poserCase_(d) {
  var cle = String(d.key || ''), prenom = propre_(d.prenom, 40), valeur = propre_(d.value, 60);
  var admin = estMarie_(d.code);
  if (!cle || cle.length > 120) return { ok: false, erreur: 'Case invalide' };
  if (!prenom) return { ok: false, erreur: 'Prénom manquant' };
  var type = cle.split('|')[0];
  if (['arc', 'mi', 'fin', 'med', 'consult'].indexOf(type) < 0) return { ok: false, erreur: 'Case inconnue' };

  var L = lireCases_(), existant = L.cases[cle];
  if (type === 'med' && !admin) return { ok: false, erreur: 'Case réservée à Marie' };
  if (type === 'consult' && !admin && norm_(cle.split('|')[1]) !== norm_(prenom)) return { ok: false, erreur: 'Vous ne pouvez cocher que vos propres consultations' };

  if ((type === 'arc' || type === 'mi' || type === 'fin') && !admin) {
    if (existant && existant.v && norm_(existant.v) !== norm_(prenom)) return { ok: false, erreur: 'Cette place est déjà prise par ' + existant.v };
    if (valeur) {
      if (norm_(valeur) !== norm_(prenom)) return { ok: false, erreur: 'Inscrivez votre propre prénom' };
      for (var k in L.cases) {
        if (k !== cle && k.split('|')[0] === type && L.cases[k].v && norm_(L.cases[k].v) === norm_(prenom)) {
          return { ok: false, erreur: 'Vous êtes déjà inscrit(e) sur une autre date' };
        }
      }
    }
  }

  var maintenant = new Date();
  if (L.lignes[cle]) {
    if (valeur) {
      L.f.getRange(L.lignes[cle], 2, 1, 2).setNumberFormat('@');
      L.f.getRange(L.lignes[cle], 2, 1, 3).setValues([[valeur, prenom, maintenant]]);
    } else L.f.deleteRow(L.lignes[cle]);
  } else if (valeur) {
    var lig = L.f.getLastRow() + 1;
    if (lig > L.f.getMaxRows()) L.f.insertRowAfter(L.f.getMaxRows());
    L.f.getRange(lig, 1, 1, 3).setNumberFormat('@');
    L.f.getRange(lig, 1, 1, 4).setValues([[cle, valeur, prenom, maintenant]]);
  }
  return Object.assign({ ok: true }, etatPublic_());
}

function posterMur_(d) {
  var prenom = propre_(d.prenom, 40), texte = propre_(d.texte, 1000);
  if (!prenom || !texte) return { ok: false, erreur: 'Message vide' };
  var f = feuille_(FEUILLE_MUR, ['id', 'prénom', 'message', 'horodatage']);
  f.appendRow([Utilities.getUuid().slice(0, 8), prenom, texte, new Date()]);
  return Object.assign({ ok: true }, etatPublic_());
}

function supprimerMur_(d) {
  var f = feuille_(FEUILLE_MUR, ['id', 'prénom', 'message', 'horodatage']);
  var v = f.getDataRange().getValues(), admin = estMarie_(d.code);
  for (var i = v.length - 1; i >= 1; i--) {
    if (String(v[i][0]) === String(d.id)) {
      if (!admin && norm_(v[i][1]) !== norm_(d.prenom)) return { ok: false, erreur: 'Vous ne pouvez supprimer que vos messages' };
      f.deleteRow(i + 1);
    }
  }
  return Object.assign({ ok: true }, etatPublic_());
}

function feuillePrives_() {
  var f = feuille_(FEUILLE_PRIVES, ['horodatage', 'prénom', 'message', 'de']);
  if (f.getMaxColumns() < 4) f.insertColumnAfter(f.getMaxColumns());
  if (!f.getRange(1, 4).getValue()) {
    f.getRange(1, 4).setValue('de');
    f.getRange(1, 4, f.getMaxRows(), 1).setNumberFormat('@');
  }
  return f;
}

function posterPrive_(d) {
  var admin = estMarie_(d.code), texte = propre_(d.texte, 3000);
  if (!texte) return { ok: false, erreur: 'Message vide' };
  var fil, de;
  if (admin) {
    fil = propre_(d.a || d.prenom, 40);
    if (!fil || norm_(fil) === 'marie') return { ok: false, erreur: 'Destinataire manquant' };
    de = 'Marie';
  } else {
    fil = propre_(d.prenom, 40);
    if (!fil) return { ok: false, erreur: 'Prénom manquant' };
    if (norm_(fil) === 'marie') return { ok: false, erreur: 'Code Marie requis' };
    de = fil;
  }
  feuillePrives_().appendRow([new Date(), fil, texte, de]);
  if (!admin && PropertiesService.getScriptProperties().getProperty('MAIL_OFF') !== '1') {
    try {
      MailApp.sendEmail({
        to: Session.getEffectiveUser().getEmail(),
        subject: '[Site des externes] Message de ' + fil,
        body: texte + '\n\n— envoyé depuis le site des externes'
      });
    } catch (e) { /* quota ou autorisation : le message reste dans la feuille */ }
  }
  return lirePrives_(d);
}

function lirePrives_(d) {
  var admin = estMarie_(d.code), moi = norm_(d.prenom);
  if (!admin && (!moi || moi === 'marie')) return { ok: false, erreur: 'Code incorrect' };
  var v = feuillePrives_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][2]) continue;
    var fil = String(v[i][1] || '').trim();
    if (!fil) continue;
    if (!admin && norm_(fil) !== moi) continue;
    var de = String(v[i][3] || '').trim() || fil;
    var ts = v[i][0] ? new Date(v[i][0]).getTime() : 0;
    if (isNaN(ts)) ts = 0;
    out.push({ ts: ts, prenom: fil, de: de, texte: String(v[i][2]) });
  }
  out.sort(function (a, b) { return b.ts - a.ts; });
  return { ok: true, messages: out };
}
