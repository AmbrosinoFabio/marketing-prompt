/* Archivio dei "miei prompt".
   Tutti i dati restano nel browser (localStorage): nessun server, nessun invio.
   Tutto l'accesso passa da qui: se un giorno servirà IndexedDB, si cambia solo questo file. */
(function () {
  "use strict";
  var CHIAVE = "mp_miei_prompt";
  var VERSIONE_SCHEMA = 1;
  var MP = window.MP = window.MP || {};

  function disponibile() {
    try { var k = "mp_test"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  }

  function leggiTutti() {
    try {
      var raw = localStorage.getItem(CHIAVE);
      if (!raw) return [];
      var dati = JSON.parse(raw);
      return Array.isArray(dati.prompt) ? dati.prompt : [];
    } catch (e) { return []; }
  }

  function scriviTutti(lista) {
    try {
      localStorage.setItem(CHIAVE, JSON.stringify({ schemaVersion: VERSIONE_SCHEMA, prompt: lista }));
      return true;
    } catch (e) {
      MP.toast && MP.toast(MP.t("ui.saveFail"));
      return false;
    }
  }

  var MAX_IMPORT = 2000; // prompts read from one backup file

  function nuovoId() {
    return "mio-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  var MAX_TAG = 10, MAX_TAG_LUNGO = 30; // tags per prompt, characters per tag

  /** Cleans a list of tags: text only, one line, no "#", commas or invisible characters, no duplicates. */
  function pulisciTag(x) {
    var visti = Object.create(null), out = [];
    (Array.isArray(x) ? x.slice(0, 100) : []).forEach(function (t) {
      if (typeof t !== "string" || out.length >= MAX_TAG) return;
      t = t.slice(0, 500).replace(MP.INVISIBILI, "").replace(/[\s,]+/g, " ").replace(/^[#\s]+/, "");
      t = Array.from(t).slice(0, MAX_TAG_LUNGO).join("").trim(); // Array.from: never cuts an emoji in half
      var k = MP.normalizza(t).trim();
      if (!k || visti[k]) return; // also drops tags made only of accents: nothing to search
      visti[k] = true;
      out.push(t);
    });
    return out;
  }

  /** Tiene solo i campi previsti e li riporta a stringhe: protegge dai file importati malformati. */
  function pulisci(p) {
    var s = function (v, max) { return String(v == null ? "" : v).slice(0, max); };
    var ora = new Date().toISOString();
    // dates are compared as text when merging a backup: accept only real dates,
    // rewritten in the same ISO format (a value like "zzzz" would always "win")
    var data = function (v) {
      var ms = Date.parse(s(v, 40));
      return isNaN(ms) ? ora : new Date(ms).toISOString();
    };
    // field labels and examples (prompts saved from the library)
    var variabili = (Array.isArray(p.variabili) ? p.variabili : []).slice(0, 50).filter(function (v) {
      return v && typeof v === "object" && /^[a-z][a-z0-9_]*$/.test(String(v.nome));
    }).map(function (v) {
      return { nome: s(v.nome, 40), etichetta: s(v.etichetta, 200), esempio: s(v.esempio, 500) };
    });
    return {
      id: s(p.id, 80) || nuovoId(),
      titolo: s(p.titolo, 200) || (MP.t ? MP.t("mine.untitled") : "Untitled"),
      categoria: s(p.categoria, 40) || "altro",
      testo: s(p.testo, 50000),
      note: s(p.note, 5000),
      variabili: variabili,
      tag: pulisciTag(p.tag),
      preferito: !!p.preferito,
      origine: s(p.origine, 80),
      creato: data(p.creato),
      modificato: data(p.modificato)
    };
  }

  // ---------- remembered field values (off until the user turns them on) ----------
  // { attivo: bool, en: [[field, value], …], it: […] } — most recently used last.
  // Separate lists per language: the same field has different names (audience / pubblico).
  // Not part of the JSON backup, so they are never shared by mistake.
  var CHIAVE_VALORI = "mp_valori";
  var MAX_VALORI = 200, MAX_LUNGO = 200; // values per language, characters per value

  // Field names that suggest private data are never remembered (people choose the names in My prompts).
  // Whole words only: "pin" matches {pin} and {pin_carta}, not {opinione}.
  var PRIVATI = /(^|_)(password|passwd|passcode|pwd|psw|pin|otp|token|tokens|secret|segreto|segreta|apikey|api_key|credenziali|credentials|login|username|email|emails|mail|pec|telefono|telefoni|cellulare|phone|phones|indirizzo|indirizzi|address|addresses|iban|cvv|carta_di_credito|numero_carta|credit_card|card_number|codice_fiscale|partita_iva|ssn|passaporto|passport|data_di_nascita|data_nascita|birthday|birth_date|date_of_birth|cognome|surname|last_name|nome_cognome|full_name)\d*(_|$)/;

  function leggiCoppie(x) {
    var visti = Object.create(null);
    return (Array.isArray(x) ? x : []).filter(function (c) {
      if (!Array.isArray(c) || typeof c[0] !== "string" || typeof c[1] !== "string") return false;
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(c[0]) || visti[c[0]] || !c[1].trim() || c[1].length > MAX_LUNGO) return false;
      return !PRIVATI.test(c[0]) && (visti[c[0]] = true);
    }).slice(-MAX_VALORI);
  }
  function leggiValori() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(CHIAVE_VALORI)); } catch (e) { /* blocked or damaged: start empty */ }
    d = d && typeof d === "object" ? d : {};
    return { attivo: d.attivo === true, en: leggiCoppie(d.en), it: leggiCoppie(d.it) };
  }
  function scriviValori(d) {
    try { localStorage.setItem(CHIAVE_VALORI, JSON.stringify(d)); return true; }
    catch (e) { MP.toast && MP.toast(MP.t("ui.saveFail")); return false; }
  }

  MP.ricordi = {
    /** False for fields whose name suggests private data. */
    ammesso: function (nome) { return !PRIVATI.test(nome); },
    /** Deletes one saved value (current language). */
    togli: function (nome) {
      var d = leggiValori();
      d[MP.lingua] = d[MP.lingua].filter(function (c) { return c[0] !== nome; });
      return scriviValori(d);
    },
    attivo: function () { return leggiValori().attivo; },
    attiva: function (si) { var d = leggiValori(); d.attivo = !!si; return scriviValori(d); },
    /** True if something is saved, in any language. */
    presenti: function () { var d = leggiValori(); return !!(d.en.length || d.it.length); },
    /** Saved values in the current language, as a map without prototype. */
    leggi: function () {
      var out = Object.create(null);
      leggiValori()[MP.lingua].forEach(function (c) { out[c[0]] = c[1]; });
      return out;
    },
    /** Saves { field: value }. Too long to be kept whole: not saved, and the old value goes. */
    salva: function (valori) {
      var d = leggiValori(), lista = d[MP.lingua], cambiato = false;
      if (!d.attivo) return;
      Object.keys(valori).forEach(function (n) {
        var v = String(valori[n]).replace(MP.INVISIBILI, "").replace(/\s+/g, " ").trim();
        if (!v || !/^[a-z][a-z0-9_]{0,39}$/.test(n) || PRIVATI.test(n)) return;
        lista = lista.filter(function (c) { return c[0] !== n; });
        if (v.length <= MAX_LUNGO) lista.push([n, v]);
        cambiato = true;
      });
      if (!cambiato) return;
      d[MP.lingua] = lista.slice(-MAX_VALORI);
      scriviValori(d);
    },
    /** Deletes every saved value (both languages); the on/off choice stays. */
    dimentica: function () { return scriviValori({ attivo: leggiValori().attivo, en: [], it: [] }); }
  };

  MP.store = {
    disponibile: disponibile,
    tutti: leggiTutti,
    pulisciTag: pulisciTag,
    MAX_TAG: MAX_TAG,

    /** Saves a prompt. With soloPreferito (star toggle) the "edited" date is kept,
        so the list does not reorder just because a star changed. */
    salva: function (p, soloPreferito) {
      var lista = leggiTutti();
      var ora = new Date().toISOString();
      var rec = pulisci(p);
      if (!soloPreferito) rec.modificato = ora;
      var i = lista.findIndex(function (x) { return x.id === rec.id; });
      if (i >= 0) { rec.creato = lista[i].creato; lista[i] = rec; }
      else { rec.creato = ora; lista.unshift(rec); }
      return scriviTutti(lista) ? rec : null;
    },

    elimina: function (id) {
      return scriviTutti(leggiTutti().filter(function (x) { return x.id !== id; }));
    },

    /** Scarica un backup .json (funziona anche su file://). */
    esporta: function () {
      var dati = {
        app: "marketing-prompt",
        schemaVersion: VERSIONE_SCHEMA,
        esportato: new Date().toISOString(),
        prompt: leggiTutti()
      };
      var blob = new Blob([JSON.stringify(dati, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "miei-prompt-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      return dati.prompt.length;
    },

    /** Unisce un backup: stesso id → vince la versione modificata più di recente. */
    importa: function (testoJson) {
      var dati = JSON.parse(testoJson);
      var arrivati = Array.isArray(dati) ? dati : dati && dati.prompt;
      if (!Array.isArray(arrivati)) throw new Error(MP.lingua === "it" ? "il file non contiene un elenco di prompt" : "the file does not contain a list of prompts");
      if (dati.schemaVersion && dati.schemaVersion > VERSIONE_SCHEMA) {
        throw new Error(MP.lingua === "it" ? "il backup viene da una versione più recente dell'app" : "the backup comes from a newer version of the app");
      }
      var lista = leggiTutti(), nuovi = 0, aggiornati = 0, invisibili = 0;
      var pos = new Map(); // id -> position: fast merge also for big backups
      lista.forEach(function (x, i) { pos.set(x.id, i); });
      // removes characters you cannot see (they could hide instructions in a shared file)
      var visibile = function (t) {
        return t.replace(MP.INVISIBILI, function () { invisibili++; return ""; });
      };
      arrivati.slice(0, MAX_IMPORT).forEach(function (grezzo) {
        if (!grezzo || typeof grezzo !== "object") return;
        var p = pulisci(grezzo);
        // tags are already clean here: count what was removed from them, for the final message
        (Array.isArray(grezzo.tag) ? grezzo.tag.slice(0, 100) : []).forEach(function (t) { if (typeof t === "string") visibile(t.slice(0, 500)); });
        p.titolo = visibile(p.titolo); p.testo = visibile(p.testo); p.note = visibile(p.note);
        p.variabili.forEach(function (v) { v.etichetta = visibile(v.etichetta); v.esempio = visibile(v.esempio); });
        // the link to a library prompt is set only by this site, never by a file
        // (a crafted file could take over the library's "Saved - Open" button)
        var i = pos.get(p.id);
        // backup made before tags existed: keep the tags added since
        if (i !== undefined && !Array.isArray(grezzo.tag)) p.tag = pulisciTag(lista[i].tag);
        p.origine = i === undefined ? "" : lista[i].origine;
        if (i === undefined) { pos.set(p.id, lista.length); lista.push(p); nuovi++; }
        else if (p.modificato > lista[i].modificato) { lista[i] = p; aggiornati++; }
      });
      // e.g. browser storage full: say so instead of reporting a success
      if ((nuovi || aggiornati) && !scriviTutti(lista)) throw new Error(MP.t("ui.saveFail"));
      return { nuovi: nuovi, aggiornati: aggiornati, invisibili: invisibili, troppi: arrivati.length > MAX_IMPORT };
    }
  };
})();
