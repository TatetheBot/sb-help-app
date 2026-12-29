/* SB-Help – Website: Karte und Liste mit Live-Status.
   Die Daten sind dieselben wie in der App:
   - assets/data/eingebaut.json: die Stellen, die fest in der App stecken
   - angebote.json: die Online-Liste, die die App beim Start lädt
   Ein Online-Eintrag mit gleichem Namen ersetzt den eingebauten, `entfernt` blendet eingebaute aus.
   Die Regeln für „geöffnet“ sind wie in der App (istGeoeffnet). */
(function () {
  'use strict';

  var KAT = {
    Essen: { icon: 'essen', name: 'Essen' },
    Kleidung: { icon: 'kleidung', name: 'Kleidung' },
    Wohnen: { icon: 'wohnen', name: 'Schlafen und Wohnen' },
    Tagestreff: { icon: 'tagestreff', name: 'Tagestreff' },
    Beratung: { icon: 'beratung', name: 'Beratung' },
    Medizin: { icon: 'medizin', name: 'Medizin' },
    Amt: { icon: 'amt', name: 'Amt' }
  };
  var TAGE = ['', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  var RANG = { offen: 0, feiertag: 1, zu: 2, unbekannt: 3 };
  var ANFANG = matchMedia('(max-width: 600px)').matches ? 6 : 12;

  var $ = function (id) { return document.getElementById(id); };
  var alle = [], feiertage = [], karte = null, jetzt = null;
  var filter = { q: '', kat: '', offen: false, alle: false, sb: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(n) { return '<svg aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  function holeJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  /* ---------- Zeit in Deutschland ---------- */
  var fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short'
  });
  var WT = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  function berlin(d) {
    var p = {};
    fmt.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    var datum = p.year + '-' + p.month + '-' + p.day;
    return { datum: datum, tag: WT[p.weekday], min: (+p.hour) * 60 + (+p.minute), hhmm: p.hour + ':' + p.minute };
  }
  function plusTage(datum, n) {
    var t = new Date(datum + 'T12:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function wochentag(datum) { var t = new Date(datum + 'T12:00:00Z').getUTCDay(); return t === 0 ? 7 : t; }
  function minuten(s) { var a = String(s).split(':'); return (+a[0]) * 60 + (+(a[1] || 0)); }
  function uhr(s) { return String(s).replace(/^0(\d)/, '$1'); }

  /* ---------- Status wie in der App ---------- */
  function status(a, j) {
    var zu = a.geschlossen || [];
    if (zu.indexOf(j.datum) >= 0) return { art: 'zu', text: 'Heute geschlossen' };
    var oe = a.oeffnung || [];
    if (!oe.length) return /Termin/.test(a.zeiten || '')
      ? { art: 'unbekannt', text: 'Nur mit Termin' }
      : { art: 'unbekannt', text: 'Zeiten bitte erfragen' };
    var gestern = j.tag === 1 ? 7 : j.tag - 1, offenBis = null;
    oe.forEach(function (f) {
      var von = minuten(f.von), bis = minuten(f.bis), tage = f.tage || [];
      if (bis > von) {
        if (tage.indexOf(j.tag) >= 0 && j.min >= von && j.min < bis) offenBis = f.bis;
      } else { // über Nacht
        if (tage.indexOf(j.tag) >= 0 && j.min >= von) offenBis = f.bis;
        if (tage.indexOf(gestern) >= 0 && j.min < bis) offenBis = f.bis;
      }
    });
    if (offenBis && feiertage.indexOf(j.datum) >= 0) return { art: 'feiertag', text: 'Feiertag – vorher anrufen' };
    if (offenBis) return { art: 'offen', text: 'Geöffnet bis ' + uhr(offenBis) };
    return { art: 'zu', text: naechste(a, j) };
  }
  function naechste(a, j) {
    var zu = a.geschlossen || [];
    for (var n = 0; n < 8; n++) {
      var datum = plusTage(j.datum, n), tag = wochentag(datum), best = null;
      if (zu.indexOf(datum) >= 0) continue;
      (a.oeffnung || []).forEach(function (f) {
        var von = minuten(f.von);
        if ((f.tage || []).indexOf(tag) < 0) return;
        if (n === 0 && von <= j.min) return;
        if (best === null || von < minuten(best)) best = f.von;
      });
      if (best) {
        var wann = n === 0 ? 'heute' : n === 1 ? 'morgen' : n === 7 ? 'nächsten ' + TAGE[tag] : 'am ' + TAGE[tag];
        return 'Öffnet ' + wann + ' um ' + uhr(best);
      }
    }
    return 'Gerade geschlossen';
  }

  /* ---------- Daten zusammenführen ---------- */
  function ort(adresse) {
    var m = /\b\d{5}\s+([^,(]+)/.exec(adresse || '');
    return m ? m[1].trim() : '';
  }
  function zusammen(eingebaut, online) {
    var liste = (online && online.angebote) || [];
    var namen = {}, weg = {};
    liste.forEach(function (a) { namen[a.name] = 1; });
    ((online && online.entfernt) || []).forEach(function (n) { weg[n] = 1; });
    var drin = eingebaut.filter(function (a) { return !namen[a.name] && !weg[a.name]; });
    return drin.concat(liste).map(function (a, i) {
      a._id = i; a._ort = ort(a.adresse);
      a._suche = [a.name, a.adresse, a.kategorie, (KAT[a.kategorie] || {}).name, a.zeiten].join(' ').toLowerCase();
      return a;
    });
  }

  /* ---------- Karte ---------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function projiziere(lat, lon) {
    return [(lon * karte.k - karte.minx) * karte.sc, (-lat - karte.miny) * karte.sc];
  }
  function baueKarte() {
    var g = $('punkte');
    if (!g || !karte) return;
    g.textContent = '';
    var sb = karte.orte['Saarbrücken'], belegt = {}, i = 0;
    alle.forEach(function (a) {
      var p = (typeof a.lat === 'number') ? projiziere(a.lat, a.lon) : null;
      if (!p || Math.hypot(p[0] - sb[0], p[1] - sb[1]) < 64) { a._sb = true; return; }
      var key = Math.round(p[0] / 8) + ':' + Math.round(p[1] / 8), n = belegt[key] || 0;
      belegt[key] = n + 1;
      if (n) { var w = n * 2.4; p = [p[0] + Math.cos(w) * 15, p[1] + Math.sin(w) * 15]; }
      var c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', p[0].toFixed(1)); c.setAttribute('cy', p[1].toFixed(1)); c.setAttribute('r', 13);
      c.setAttribute('class', 'k-pkt'); c.setAttribute('tabindex', '0'); c.setAttribute('role', 'button');
      c.style.setProperty('--i', i++);
      c.dataset.id = a._id; a._p = p; a._el = c;
      g.appendChild(c);
    });
    var b = document.createElementNS(SVGNS, 'g');
    b.setAttribute('class', 'k-sb'); b.setAttribute('tabindex', '0'); b.setAttribute('role', 'button'); b.id = 'k-sb';
    b.innerHTML = '<circle cx="' + sb[0] + '" cy="' + sb[1] + '" r="52"/><text x="' + sb[0] + '" y="' + (sb[1] + 10) + '"></text>';
    g.appendChild(b);
    g.addEventListener('click', klickKarte);
    g.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); klickKarte(e); }
    });
  }
  function malKarte() {
    var sbAlle = 0, sbOffen = 0;
    alle.forEach(function (a) {
      var passt = passtFilter(a);
      if (a._sb) { if (passt) { sbAlle++; if (a._st.art === 'offen') sbOffen++; } return; }
      if (!a._el) return;
      a._el.setAttribute('class', 'k-pkt' + (a._st.art === 'offen' ? ' offen' : '') + (passt ? '' : ' aus'));
      a._el.setAttribute('aria-label', a.name + ', ' + a._st.text);
    });
    // Geöffnete Punkte nach oben legen, damit sie nicht verdeckt sind
    var g = $('punkte');
    alle.forEach(function (a) { if (a._el && a._st.art === 'offen') g.appendChild(a._el); });
    var b = $('k-sb');
    if (b) {
      g.appendChild(b);
      b.querySelector('text').textContent = sbAlle;
      b.setAttribute('class', 'k-sb' + (sbOffen ? '' : ' zu') + (sbAlle ? '' : ' aus'));
      b.setAttribute('aria-label', 'Saarbrücken: ' + sbAlle + ' Stellen, davon ' + sbOffen + ' gerade geöffnet. In der Liste zeigen.');
    }
  }
  function klickKarte(e) {
    var t = e.target.closest ? e.target.closest('.k-pkt,.k-sb') : null;
    if (!t) return;
    if (t.id === 'k-sb') { zeigeInListe('', true); return; }
    var a = alle[+t.dataset.id];
    if (a) oeffneInfo(a, t);
  }
  var letzterPunkt = null;
  function oeffneInfo(a, el) {
    var info = $('info'), box = $('karte').getBoundingClientRect(), r = el.getBoundingClientRect();
    $('info-schild').className = 'schild s-' + a._st.art;
    $('info-schild').textContent = a._st.text;
    $('info-name').textContent = a.name;
    $('info-ort').textContent = a.adresse || '';
    $('info-zeit').textContent = a.zeiten || '';
    info.dataset.id = a._id;
    info.hidden = false;
    var w = info.offsetWidth, h = info.offsetHeight;
    var x = r.left - box.left + r.width / 2, y = r.top - box.top + r.height / 2;
    var left = x + 18 + w > box.width ? x - 18 - w : x + 18;
    var top = Math.max(0, Math.min(y - h / 2, box.height - h));
    info.style.left = Math.max(0, left) + 'px';
    info.style.top = top + 'px';
    letzterPunkt = el;
    info.querySelector('.zu').focus({ preventScroll: true });
  }
  function schliesseInfo() {
    var info = $('info');
    if (info.hidden) return;
    info.hidden = true;
    if (letzterPunkt) letzterPunkt.focus({ preventScroll: true });
  }
  function zeigeInListe(q, sb) {
    $('info').hidden = true;
    filter.q = q; filter.sb = !!sb; filter.kat = ''; filter.offen = false; filter.alle = true;
    document.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
    $('suche').value = q;
    malAlles();
    var ziel = $('stellen');
    ziel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /* ---------- Liste ---------- */
  function passtFilter(a) {
    if (filter.sb && !a._sb) return false;
    if (filter.kat && a.kategorie !== filter.kat) return false;
    if (filter.offen && a._st.art !== 'offen') return false;
    if (filter.q) {
      var w = filter.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < w.length; i++) if (a._suche.indexOf(w[i]) < 0) return false;
    }
    return true;
  }
  function karteHtml(a) {
    var k = KAT[a.kategorie] || { icon: 'ort', name: a.kategorie || '' };
    var tel = a.telefon ? String(a.telefon).split(/\s*(?:oder|\/|,)\s*/)[0] : '';
    var telNr = tel.replace(/[^\d+]/g, '');
    var weg = a.adresse && !/erfragen/i.test(a.adresse)
      ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a.adresse) : '';
    return '<li class="stelle">' +
      '<span class="sym k-' + esc((a.kategorie || '').toLowerCase()) + '">' + icon(k.icon) + '</span>' +
      '<h3>' + esc(a.name) + '</h3>' +
      '<p class="meta"><span class="schild s-' + a._st.art + '">' + esc(a._st.text) + '</span><span>' + esc(k.name) +
      (a._ort ? ' · ' + esc(a._ort) : '') + '</span></p>' +
      (a.zeiten ? '<p class="zeiten">' + esc(a.zeiten) + '</p>' : '') +
      '<p class="kontakt">' +
      (telNr.length > 4 ? '<a href="tel:' + esc(telNr) + '">' + icon('tel') + esc(tel) + '</a>' : '') +
      (weg ? '<a href="' + esc(weg) + '" target="_blank" rel="noopener">' + icon('weg') + 'Weg zeigen<span class="sr"> (öffnet Google Maps)</span></a>' : '') +
      '</p></li>';
  }
  function malListe() {
    var treffer = alle.filter(passtFilter).sort(function (x, y) {
      return (RANG[x._st.art] - RANG[y._st.art]) || x.name.localeCompare(y.name, 'de');
    });
    var zeige = filter.alle ? treffer : treffer.slice(0, ANFANG);
    var liste = $('liste');
    if (!treffer.length) {
      liste.innerHTML = '<li class="leer"><b>Keine Stelle gefunden.</b><br>Versuche ein anderes Wort oder nimm einen Filter weg.</li>';
    } else {
      liste.innerHTML = zeige.map(karteHtml).join('');
    }
    var n = treffer.length;
    $('treffer').textContent = (n === 1 ? '1 Stelle' : n + ' Stellen') +
      (filter.sb ? ' in und um Saarbrücken' : '') + (filter.q ? ' für „' + filter.q + '“' : '') + (filter.offen ? ', gerade geöffnet' : '');
    if (filter.sb) {
      var los = document.createElement('button');
      los.type = 'button'; los.className = 'zuruecksetzen'; los.textContent = 'Ganzes Saarland zeigen';
      los.addEventListener('click', function () { filter.sb = false; filter.alle = false; malKarte(); malListe(); });
      $('treffer').appendChild(document.createTextNode(' · ')); $('treffer').appendChild(los);
    }
    var mehr = $('mehr');
    mehr.hidden = filter.alle || n <= ANFANG;
    mehr.querySelector('button').textContent = 'Alle ' + n + ' Stellen anzeigen';
  }

  /* ---------- Kopf: Zahlen ---------- */
  function malZahlen() {
    var offen = alle.filter(function (a) { return a._st.art === 'offen'; }).length;
    $('anzahl').textContent = alle.length;
    $('stand').textContent = 'Stand: heute, ' + jetzt.hhmm + ' Uhr';
    $('jetzt-text').innerHTML = offen
      ? 'Gerade geöffnet: <b>' + offen + (offen === 1 ? ' Stelle' : ' Stellen') + '</b> im Saarland'
      : 'Gerade ist überall zu. Die Liste zeigt, wann es wieder losgeht.';
  }

  function malAlles() {
    jetzt = berlin(new Date());
    alle.forEach(function (a) { a._st = status(a, jetzt); });
    malZahlen(); malKarte(); malListe();
  }

  /* ---------- Bedienung ---------- */
  function verbinde() {
    var t;
    $('suche').addEventListener('input', function (e) {
      clearTimeout(t);
      t = setTimeout(function () { filter.q = e.target.value.trim(); filter.sb = false; filter.alle = false; malKarte(); malListe(); }, 120);
    });
    document.querySelectorAll('.chip[data-kat]').forEach(function (b) {
      b.addEventListener('click', function () {
        filter.kat = filter.kat === b.dataset.kat ? '' : b.dataset.kat; filter.sb = false;
        filter.alle = false;
        document.querySelectorAll('.chip[data-kat]').forEach(function (c) {
          c.setAttribute('aria-pressed', String(c.dataset.kat === filter.kat));
        });
        malKarte(); malListe();
      });
    });
    $('nur-offen').addEventListener('click', function () {
      filter.offen = !filter.offen; filter.alle = false;
      this.setAttribute('aria-pressed', String(filter.offen));
      malKarte(); malListe();
    });
    $('mehr').querySelector('button').addEventListener('click', function () {
      filter.alle = true; malListe();
    });
    $('info').querySelector('.zu').addEventListener('click', schliesseInfo);
    $('info-link').addEventListener('click', function (e) {
      e.preventDefault();
      var a = alle[+$('info').dataset.id];
      if (a) zeigeInListe(a.name);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') schliesseInfo(); });
    document.addEventListener('click', function (e) {
      var info = $('info');
      if (!info.hidden && !info.contains(e.target) && !e.target.closest('.k-pkt')) info.hidden = true;
    });

    var teilen = $('teilen');
    if (teilen) teilen.addEventListener('click', function () {
      var url = location.origin + location.pathname;
      var daten = { title: 'SB-Help', text: 'Alle Anlaufstellen im Saarland in einer App: Tafeln, Kleidung, Schlafplätze, Beratung.', url: url };
      if (navigator.share) { navigator.share(daten).catch(function () {}); return; }
      var ok = function () { $('geteilt').textContent = 'Link kopiert. Du kannst ihn jetzt einfügen.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, function () { $('geteilt').textContent = url; });
      else $('geteilt').textContent = url;
    });
  }

  /* ---------- Start ---------- */
  // Wer über einen Link wie sb-help.de/#helfer kommt, würde danebenlanden, sobald die Liste die Seite verlängert.
  var bewegt = false;
  ['wheel', 'touchmove', 'keydown'].forEach(function (art) {
    addEventListener(art, function () { bewegt = true; }, { once: true, passive: true });
  });
  function zurueckZumZiel() {
    var ziel = location.hash.length > 1 ? $(location.hash.slice(1)) : null;
    if (ziel && !bewegt) ziel.scrollIntoView({ behavior: 'instant' });
  }

  verbinde();
  Promise.all([
    holeJson('assets/data/eingebaut.json').catch(function () { return { angebote: [] }; }),
    holeJson('angebote.json').catch(function () { return null; }),
    holeJson('assets/data/saarland.json').catch(function () { return null; })
  ]).then(function (r) {
    feiertage = (r[1] && r[1].feiertage) || [];
    alle = zusammen(r[0].angebote || [], r[1]);
    karte = r[2];
    baueKarte();
    malAlles();
    zurueckZumZiel();
    setInterval(malAlles, 60000);
  });
})();
