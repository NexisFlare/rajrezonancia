/**
 * Anchor Engine v0.1 – felület.
 * Az AnchorEngine (anchor.js) a mag; ez a fájl csak az űrlapot, a listát, a szűrőket,
 * az exportot és az importot köti hozzá. A horgonyok szövegét mindig textContent-tel
 * jelenítjük meg, soha nem innerHTML-lel.
 */
(function () {
  'use strict';

  var TYPES = {
    thought: 'Gondolat',
    decision: 'Döntés',
    open_question: 'Nyitott kérdés',
    falsification_condition: 'Cáfolati feltétel'
  };
  var STATUSES = { draft: 'Vázlat', open: 'Nyitott', verified: 'Ellenőrzött' };
  var MAX_IMPORT_BYTES = 2 * 1024 * 1024;

  var $ = function (id) { return document.getElementById(id); };

  // ---------- indulás ----------
  var corruptSaved = AnchorStorage.guardCorrupt();
  var engine = new AnchorEngine(AnchorStorage.KEY);

  function el(tag, props, children) {
    var n = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        if (k === 'class') n.className = props[k];
        else if (k === 'text') n.textContent = props[k];
        else n.setAttribute(k, props[k]);
      });
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function setStatus(msg, kind) {
    var s = $('status');
    s.textContent = msg || '';
    s.className = kind || '';
  }

  // ---------- segédek ----------
  function splitList(str) {
    return String(str || '').split(/[,\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function splitTags(str) {
    var seen = {};
    return String(str || '').split(',').map(function (s) { return s.trim(); }).filter(function (s) {
      if (!s || seen[s.toLowerCase()]) return false;
      seen[s.toLowerCase()] = true;
      return true;
    });
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return new Intl.DateTimeFormat('hu-HU', {
        timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit'
      }).format(d) + ' (Europe/Amsterdam)';
    } catch (e) {
      return d.toISOString();
    }
  }

  function todayStamp() {
    try {
      return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function download(filename, mime, text) {
    var blob = new Blob([text], { type: mime + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---------- import: ellenőrzés és normalizálás ----------
  function strList(v) {
    return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim(); }) : [];
  }

  /** Egy importált elemből tiszta horgonyt készít, vagy null-t ad, ha használhatatlan. */
  function normalizeAnchor(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    if (typeof a.id !== 'string' || !a.id.trim() || a.id.length > 200) return null;
    if (typeof a.content !== 'string' || !a.content.trim()) return null;
    if (typeof a.timestamp !== 'string' || isNaN(Date.parse(a.timestamp))) return null;
    var src = a.source && typeof a.source === 'object' && !Array.isArray(a.source) ? a.source : {};
    var meta = {};
    if (a.meta && typeof a.meta === 'object' && !Array.isArray(a.meta)) {
      Object.keys(a.meta).forEach(function (k) {
        var v = a.meta[k];
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') meta[k] = v;
      });
    }
    return {
      id: a.id.trim(),
      type: TYPES.hasOwnProperty(a.type) ? a.type : 'thought',
      content: a.content,
      timestamp: a.timestamp,
      source: {
        member: typeof src.member === 'string' && src.member.trim() ? src.member : 'ismeretlen',
        platform: typeof src.platform === 'string' && src.platform.trim() ? src.platform : 'ismeretlen',
        thread: typeof src.thread === 'string' ? src.thread : ''
      },
      status: STATUSES.hasOwnProperty(a.status) ? a.status : 'draft',
      tags: strList(a.tags),
      related_ids: strList(a.related_ids),
      meta: meta
    };
  }

  /**
   * JSON-szövegből importál. A tiszta elemeket a mag importFromJSON-ja adja hozzá
   * (azonos id esetén a meglévőt nem írja felül). Az újonnan bekerülteket importáltnak jelöljük.
   */
  function importText(text) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error('Az import nem érvényes JSON.'); }
    if (!Array.isArray(parsed)) throw new Error('A JSON gyökérnek tömbnek kell lennie (a JSON-export formátuma).');
    var valid = [];
    var invalid = 0;
    parsed.forEach(function (item) {
      var n = normalizeAnchor(item);
      if (n) valid.push(n); else invalid++;
    });
    var before = {};
    engine.anchors.forEach(function (a) { before[a.id] = true; });
    var seenNew = {};
    var newIds = [];
    valid.forEach(function (a) {
      if (!before[a.id] && !seenNew[a.id]) { seenNew[a.id] = true; newIds.push(a.id); }
    });
    engine.importFromJSON(JSON.stringify(valid));
    if (newIds.length) AnchorStorage.markImported(newIds);
    return { total: parsed.length, added: newIds.length, skipped: valid.length - newIds.length, invalid: invalid };
  }

  // ---------- megjelenítés ----------
  function currentFilter() {
    return {
      type: $('flt-type').value,
      status: $('flt-status').value,
      origin: $('flt-origin').value,
      tag: $('flt-tag').value,
      text: $('flt-text').value.trim().toLowerCase()
    };
  }

  function matchesExtra(a, f) {
    if (f.origin && AnchorStorage.originOf(a.id) !== f.origin) return false;
    if (f.text) {
      var hay = [a.id, a.content, a.source.member, a.source.platform, a.source.thread, (a.tags || []).join(' '),
        (a.meta && a.meta.falsification_criteria) || ''].join(' ').toLowerCase();
      if (hay.indexOf(f.text) === -1) return false;
    }
    return true;
  }

  function refreshTagOptions() {
    var sel = $('flt-tag');
    var keep = sel.value;
    var tags = {};
    engine.anchors.forEach(function (a) { (a.tags || []).forEach(function (t) { tags[t] = true; }); });
    var names = Object.keys(tags).sort(function (x, y) { return x.localeCompare(y, 'hu'); });
    while (sel.options.length > 1) sel.remove(1);
    names.forEach(function (t) { sel.appendChild(el('option', { value: t, text: t })); });
    sel.value = tags[keep] ? keep : '';
  }

  function chip(text, onClick, title) {
    var b = el('button', { type: 'button', class: 'chip-btn', text: text });
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderCard(a) {
    var origin = AnchorStorage.originOf(a.id);
    var known = {};
    engine.anchors.forEach(function (x) { known[x.id] = true; });

    var head = el('div', { class: 'a-head' }, [
      el('span', { class: 'badge type-' + a.type, text: TYPES[a.type] || a.type }),
      el('span', {
        class: 'badge ' + (origin === 'imported' ? 'origin-imported' : 'origin-new'),
        text: origin === 'imported' ? 'Importált / archivált' : 'Új'
      }),
      el('span', { class: 'a-id mono', text: a.id })
    ]);

    var body = el('p', { class: 'a-content', text: a.content });

    var src = a.source || {};
    var srcLine = el('p', { class: 'source', text: 'Forrás: ' + (src.member || 'ismeretlen') + ' · ' + (src.platform || 'ismeretlen') +
      (src.thread ? ' · szál: ' + src.thread : '') });
    var timeLine = el('p', { class: 'source', title: a.timestamp, text: 'Rögzítve: ' + fmtTime(a.timestamp) });

    var parts = [head, body, srcLine, timeLine];

    if (a.meta && a.meta.falsification_criteria) {
      parts.push(el('p', { class: 'falsif' }, [
        el('strong', { text: 'Cáfolati feltétel: ' }),
        document.createTextNode(String(a.meta.falsification_criteria))
      ]));
    }
    if (a.meta && a.meta.verification_note) {
      parts.push(el('p', { class: 'falsif' }, [
        el('strong', { text: 'Ellenőrzési megjegyzés: ' }),
        document.createTextNode(String(a.meta.verification_note))
      ]));
    }

    if ((a.tags || []).length) {
      var tagBox = el('p', { class: 'chips' });
      a.tags.forEach(function (t) {
        tagBox.appendChild(chip('#' + t, function () { $('flt-tag').value = t; renderList(); }, 'Szűrés erre a címkére'));
      });
      parts.push(tagBox);
    }

    if ((a.related_ids || []).length) {
      var relBox = el('p', { class: 'chips' }, [el('span', { class: 'source', text: 'Kapcsolódó: ' })]);
      a.related_ids.forEach(function (rid) {
        var label = known[rid] ? rid : rid + ' (nincs ebben a böngészőben)';
        relBox.appendChild(chip(label, function () {
          clearFilters();
          $('flt-text').value = rid;
          renderList();
        }, 'Ugrás erre a horgonyra'));
      });
      parts.push(relBox);
    }

    var statusSel = el('select', { 'data-act': 'status', 'data-id': a.id, 'aria-label': 'Státusz módosítása' });
    Object.keys(STATUSES).forEach(function (k) {
      var o = el('option', { value: k, text: STATUSES[k] });
      if (a.status === k) o.selected = true;
      statusSel.appendChild(o);
    });
    var del = el('button', { type: 'button', class: 'danger', 'data-act': 'delete', 'data-id': a.id, text: 'Törlés' });
    parts.push(el('div', { class: 'a-actions' }, [
      el('label', { class: 'inline' }, [el('span', { text: 'Státusz' }), statusSel]),
      el('span', { class: 'grow' }),
      del
    ]));

    return el('article', { class: 'card anchor ' + (origin === 'imported' ? 'is-imported' : 'is-new'), 'data-id': a.id }, parts);
  }

  function renderList() {
    refreshTagOptions();
    var f = currentFilter();
    var rows = engine.getAnchors({ type: f.type, status: f.status, tag: f.tag }).filter(function (a) { return matchesExtra(a, f); });
    rows.sort(function (x, y) { return Date.parse(y.timestamp) - Date.parse(x.timestamp); });
    var list = $('list');
    while (list.firstChild) list.removeChild(list.firstChild);
    rows.forEach(function (a) { list.appendChild(renderCard(a)); });
    $('empty').hidden = rows.length > 0;
    $('count').textContent = '(' + rows.length + ' / ' + engine.anchors.length + ')';
  }

  function clearFilters() {
    ['flt-type', 'flt-status', 'flt-origin', 'flt-tag', 'flt-text'].forEach(function (id) { $(id).value = ''; });
  }

  // ---------- események ----------
  function showFormError(msg) {
    var e = $('form-error');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  function onSubmit(ev) {
    ev.preventDefault();
    showFormError('');
    var content = $('f-content').value.trim();
    if (!content) { showFormError('A tartalom kötelező.'); $('f-content').focus(); return; }
    var member = $('f-member').value.trim();
    var platform = $('f-platform').value.trim();
    var thread = $('f-thread').value.trim();
    var falsif = $('f-falsif').value.trim();
    var related = splitList($('f-related').value);

    var anchor = engine.addAnchor({
      type: $('f-type').value,
      content: content,
      source: { member: member || 'ismeretlen', platform: platform || 'ismeretlen', thread: thread },
      status: $('f-status').value,
      tags: splitTags($('f-tags').value),
      related_ids: related,
      meta: falsif ? { falsification_criteria: falsif } : {}
    });
    AnchorStorage.forget(anchor.id); // biztosan "új" legyen
    AnchorStorage.setPrefs({ member: member, platform: platform, thread: thread });

    ['f-content', 'f-falsif', 'f-tags', 'f-related'].forEach(function (id) { $(id).value = ''; });
    var unknown = related.filter(function (rid) { return !engine.anchors.some(function (a) { return a.id === rid; }); });
    setStatus('Rögzítve: ' + anchor.id + (unknown.length ? ' · figyelem: ezek a kapcsolódó azonosítók nincsenek ebben a böngészőben: ' + unknown.join(', ') : ''),
      unknown.length ? 'warn' : 'ok');
    renderList();
  }

  function onListChange(ev) {
    var t = ev.target;
    if (t && t.getAttribute && t.getAttribute('data-act') === 'status') {
      try {
        engine.updateAnchorStatus(t.getAttribute('data-id'), t.value);
        setStatus('Státusz módosítva: ' + t.getAttribute('data-id') + ' → ' + STATUSES[t.value], 'ok');
      } catch (e) {
        setStatus(e.message, 'err');
      }
      renderList();
    }
  }

  function onListClick(ev) {
    var t = ev.target;
    if (t && t.getAttribute && t.getAttribute('data-act') === 'delete') {
      var id = t.getAttribute('data-id');
      if (!window.confirm('Biztosan törlöd ezt a horgonyt?\n\n' + id + '\n\nA törlés nem vonható vissza. Ha kell, előbb exportálj.')) return;
      try {
        engine.deleteAnchor(id);
        AnchorStorage.forget(id);
        setStatus('Törölve: ' + id, 'ok');
      } catch (e) {
        setStatus(e.message, 'err');
      }
      renderList();
    }
  }

  function exportMD() {
    if (!engine.anchors.length) { setStatus('Még nincs mit exportálni.', 'warn'); return; }
    download('anchors_' + todayStamp() + '.md', 'text/markdown', engine.exportToMarkdown());
    setStatus('Markdown export letöltve (' + engine.anchors.length + ' horgony).', 'ok');
  }

  function exportJSON() {
    if (!engine.anchors.length) { setStatus('Még nincs mit exportálni.', 'warn'); return; }
    download('anchors_' + todayStamp() + '.json', 'application/json', engine.exportToJSON());
    setStatus('JSON export letöltve (' + engine.anchors.length + ' horgony).', 'ok');
  }

  function onImportFile(ev) {
    var input = ev.target;
    var file = input.files && input.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus('A fájl túl nagy (legfeljebb 2 MB).', 'err');
      input.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var r = importText(String(reader.result));
        setStatus('Import kész: ' + r.added + ' új importált horgony, ' + r.skipped + ' kihagyva (már létező azonosító)' +
          (r.invalid ? ', ' + r.invalid + ' használhatatlan elem' : '') + '.', r.added ? 'ok' : 'warn');
        renderList();
      } catch (e) {
        setStatus('Az import nem sikerült: ' + e.message, 'err');
      }
      input.value = '';
    };
    reader.onerror = function () { setStatus('A fájl nem olvasható.', 'err'); input.value = ''; };
    reader.readAsText(file, 'utf-8');
  }

  function init() {
    if (!AnchorStorage.isPersistent()) {
      var n = $('notice-storage');
      n.textContent = 'A böngésző tárolója nem érhető el, ezért a horgonyok csak ennek az oldalnak a megnyitásáig maradnak meg. Exportálj, mielőtt bezárod.';
      n.hidden = false;
    }
    if (corruptSaved) {
      setStatus('A korábban tárolt horgony-adat nem volt olvasható, ezért átmásoltam a nexis_flare_anchors_corrupt_backup kulcsra, és üres listával indulok.', 'warn');
    }
    var prefs = AnchorStorage.getPrefs();
    if (prefs.member) $('f-member').value = prefs.member;
    if (prefs.platform) $('f-platform').value = prefs.platform;
    if (prefs.thread) $('f-thread').value = prefs.thread;

    $('anchor-form').addEventListener('submit', onSubmit);
    $('anchor-form').addEventListener('reset', function () { showFormError(''); });
    $('list').addEventListener('change', onListChange);
    $('list').addEventListener('click', onListClick);
    $('btn-export-md').addEventListener('click', exportMD);
    $('btn-export-json').addEventListener('click', exportJSON);
    $('import-file').addEventListener('change', onImportFile);
    ['flt-type', 'flt-status', 'flt-origin', 'flt-tag'].forEach(function (id) { $(id).addEventListener('change', renderList); });
    $('flt-text').addEventListener('input', renderList);
    $('btn-clear-filters').addEventListener('click', function () { clearFilters(); renderList(); });
    renderList();
  }

  window.AnchorUI = { engine: engine, normalizeAnchor: normalizeAnchor, importText: importText, renderList: renderList };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
