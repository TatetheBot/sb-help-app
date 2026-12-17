/* SB-Help – Website
   Das Handy oben zeigt echte Stellen aus angebote.json mit ihrem Status von jetzt
   (gleiche Regeln wie in der App). Wenn das Laden nicht klappt, bleibt die feste Vorschau stehen. */
(function () {
  var ICONS = {
    Essen: ['k-essen', '<path d="M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 22V2c-2.5 1-4 4-4 8h4"/>'],
    Kleidung: ['k-kleidung', '<path d="M8 3 3 6l2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 0 1-8 0z"/>'],
    Wohnen: ['k-wohnen', '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6"/>'],
    Tagestreff: ['k-treff', '<path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5V5M12 2.5V5"/>'],
    Beratung: ['k-beratung', '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>'],
    Medizin: ['k-medizin', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>']
  };
  var TAGE = ['', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  // Uhrzeit in Deutschland, egal wo der Besucher gerade ist
  function jetztInDeutschland() {
    var t = {};
    new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short'
    }).formatToParts(new Date()).forEach(function (p) { t[p.type] = p.value; });
    var wt = { Mo: 1, Di: 2, Mi: 3, Do: 4, Fr: 5, Sa: 6, So: 7 }[t.weekday.replace('.', '')];
    return { datum: t.year + '-' + t.month + '-' + t.day, tag: wt, min: (+t.hour) * 60 + (+t.minute) };
  }
  function minuten(s) { var p = s.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function uhr(s) { return s.replace(/^0/, ''); }

  function status(a, j, feiertage) {
    if ((a.geschlossen || []).indexOf(j.datum) >= 0) return { art: 'zu', text: 'Geschlossen', info: 'heute' };
    if (!a.oeffnung || !a.oeffnung.length) return null;
    var gestern = j.tag === 1 ? 7 : j.tag - 1, offenBis = null;
    a.oeffnung.forEach(function (f) {
      var von = minuten(f.von), bis = minuten(f.bis);
      var offen = bis > von
        ? f.tage.indexOf(j.tag) >= 0 && j.min >= von && j.min < bis
        : (f.tage.indexOf(j.tag) >= 0 && j.min >= von) || (f.tage.indexOf(gestern) >= 0 && j.min < bis);
      if (offen) offenBis = f.bis;
    });
    if (offenBis && feiertage.indexOf(j.datum) >= 0) return { art: 'feiertag', text: 'Feiertag', info: 'bitte vorher anrufen' };
    if (offenBis) return { art: 'offen', text: 'Jetzt geöffnet', info: 'bis ' + uhr(offenBis) + ' Uhr', bis: offenBis };
    // Nächste Öffnung in den kommenden 7 Tagen suchen
    for (var d = 0; d < 8; d++) {
      var tag = ((j.tag - 1 + d) % 7) + 1, beste = null;
      a.oeffnung.forEach(function (f) {
        if (f.tage.indexOf(tag) < 0) return;
        var von = minuten(f.von);
        if (d === 0 && von <= j.min) return;
        if (beste === null || von < minuten(beste)) beste = f.von;
      });
      if (beste) return { art: 'zu', text: 'Geschlossen', info: 'öffnet ' + (d === 0 ? 'heute' : d === 1 ? 'morgen' : TAGE[tag]) + ' ' + uhr(beste) };
    }
    return { art: 'zu', text: 'Geschlossen', info: '' };
  }

  function ort(adresse) {
    var teil = adresse.split(',').pop().trim().replace(/^\d{5}\s*/, '');
    return teil.split('-')[0].trim();
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function karte(a, s) {
    var ic = ICONS[a.kategorie] || ICONS.Beratung;
    var klasse = { offen: 's-offen', zu: 's-zu', feiertag: 's-feiertag' }[s.art];
    return '<div class="app-karte"><div class="app-karte-kopf"><span class="app-symbol ' + ic[0] + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ic[1] + '</svg></span>' +
      '<div><b>' + esc(a.name) + '</b><small>' + esc(a.kategorie) + ' · ' + esc(ort(a.adresse)) + '</small></div></div>' +
      '<div class="app-status"><span class="schild ' + klasse + '">' + s.text + '</span>' + esc(s.info) + '</div>' +
      '<div class="app-knoepfe"><span>Anrufen</span><span>Route</span></div></div>';
  }

  var liste = document.getElementById('app-liste');
  if (!liste || !window.fetch || !window.Intl) return;

  fetch('angebote.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
    var j = jetztInDeutschland(), feiertage = d.feiertage || [];
    var mit = (d.angebote || []).map(function (a) { return { a: a, s: status(a, j, feiertage) }; })
      .filter(function (x) { return x.s; });
    if (!mit.length) return;
    var offen = mit.filter(function (x) { return x.s.art === 'offen'; });
    var rest = mit.filter(function (x) { return x.s.art !== 'offen'; });
    // Jeden Tag andere Stellen zeigen, aber nicht bei jedem Neuladen springen
    var start = parseInt(j.datum.replace(/-/g, ''), 10);
    function dreh(arr) { var n = arr.length; return n ? arr.slice(start % n).concat(arr.slice(0, start % n)) : arr; }
    // Möglichst verschiedene Kategorien
    var auswahl = [], kats = {};
    dreh(offen).concat(dreh(rest)).forEach(function (x) {
      if (auswahl.length < 3 && !kats[x.a.kategorie]) { auswahl.push(x); kats[x.a.kategorie] = 1; }
    });
    dreh(offen).concat(dreh(rest)).forEach(function (x) {
      if (auswahl.length < 3 && auswahl.indexOf(x) < 0) auswahl.push(x);
    });
    liste.innerHTML = auswahl.map(function (x) { return karte(x.a, x.s); }).join('');

    var chip = document.getElementById('chip-status');
    if (chip) {
      if (offen.length) {
        var hh = Math.floor(j.min / 60), mm = ('0' + (j.min % 60)).slice(-2);
        chip.innerHTML = '<span class="live-punkt" aria-hidden="true"></span><div><b>Jetzt geöffnet</b><small>Stand: heute, ' + hh + ':' + mm + ' Uhr</small></div>';
      } else {
        chip.innerHTML = '<span class="live-punkt" aria-hidden="true" style="background:#A8231C;animation:none"></span><div><b>Gerade ist alles zu</b><small>Im Notfall: 112</small></div>';
      }
    }
  }).catch(function () { /* feste Vorschau bleibt */ });
})();

/* „Link teilen“ */
(function () {
  var knopf = document.getElementById('teilen');
  if (!knopf) return;
  var info = document.getElementById('teilen-info');
  var url = 'https://tatethebot.github.io/sb-help-app/';
  knopf.addEventListener('click', function () {
    if (navigator.share) {
      navigator.share({ title: 'SB-Help – Hilfe finden im Saarland', text: 'Kostenlose App: Tafeln, Kleiderkammern, Schlafplätze und Beratung im Saarland.', url: url })
        .catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { info.textContent = 'Link kopiert.'; });
    } else {
      info.textContent = url;
    }
  });
})();
