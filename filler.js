// Consent filler — fills KSUMC eConsent AD-CON-01 (surgical) and AD-CON-03 (blood).
// Spec: Obsidian Vault/Systems/machine/consent-filler.md
// Two ways to run it:
// - the iPhone Shortcut "Fill consent" (Share sheet), which prepends
//   var CF_STAFF="<base64 of staff.md>"; var CF_CLIP="<base64 of clipboard>";
//   and gets the answer through completion(). Each such run saves the staff list and this
//   script in the site's localStorage, for:
// - the "Fill" Safari bookmark (bookmark.txt), which evals the saved script: no clipboard, no
//   vault, answer shown as a message on the page. Follow-on work only (blood tab, signer copy,
//   nurse swap) — it refuses a blank surgical form, so a stale block can't fill a new patient.
// Never submits, never signs, and never reloads a page that has ink in a signature box.
// Answers with a message starting ✅, 👉 (tap something, then Fill again), 🔄 (reloading: Fill again), ⚠️,
// or, for the shared Shortcut only, 🔢 (it asks the MRN) and ❓ (it asks this question, answer in CF_ANSWER),
// and, for Shortcut version 2 only, 📋 (a pick list: the first line is its title, the other lines its choices; the pick in CF_ANSWER).
(function cfMain() {
  var viaShortcut = typeof completion === 'function';
  // Bookmark runs show the answer on the page; it disappears by itself or when tapped.
  function toast(r) {
    try {
      var old = document.getElementById('cfToast'); if (old) old.remove();
      var t = document.createElement('div');
      t.id = 'cfToast';
      t.textContent = r;
      t.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;padding:14px 16px;border-radius:14px;' +
        'background:' + (/^⚠️/.test(r) ? '#fff1f0' : '#f0f9f0') + ';color:#111;border:2px solid ' + (/^⚠️/.test(r) ? '#d4380d' : '#389e0d') +
        ';box-shadow:0 6px 24px rgba(0,0,0,.25);font:16px/1.35 -apple-system,sans-serif;white-space:pre-line';
      t.onclick = function () { t.remove(); };
      document.body.appendChild(t);
      setTimeout(function () { if (t.parentNode) t.remove(); }, /^(⚠️|👉)/.test(r) ? 9000 : 5000);
    } catch (e) { alert(r); }
  }
  var done = function (r) { if (viaShortcut) completion(r); else toast(r); return r; };
  try {
    var dec = function (b) {
      try { return new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, '')), function (c) { return c.charCodeAt(0); })); }
      catch (e) { return ''; }
    };
    var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
    var staffTxt = viaShortcut ? (typeof CF_STAFF !== 'undefined' ? dec(CF_STAFF) : (window.CF_STAFF_TXT || '')) : (ls('consentFillerStaff') || window.CF_STAFF_TXT || '');
    var clipTxt = viaShortcut ? (typeof CF_CLIP !== 'undefined' ? dec(CF_CLIP) : (window.CF_CLIP_TXT || '')) : '';
    // MRN typed in the Shortcut's popup (colleagues keep it out of their AI chat).
    var askedMrn = viaShortcut && typeof CF_MRN !== 'undefined' ? String(CF_MRN).replace(/[.,]0+$/, '').replace(/\D/g, '').replace(/^0+/, '') : '';
    // Answer typed in the shared Shortcut's question popup (it asks when an answer starts with ❓).
    var canAsk = viaShortcut && typeof CF_ANSWER !== 'undefined';
    var answer = canAsk ? dec(CF_ANSWER).trim() : '';
    // Google Apps Script web app on the staff Sheet that adds a new person or another name for someone (sheet-add-person.gs).
    var ADD_URL = 'https://script.google.com/macros/s/AKfycbwtFI7RBqQ2mvVmTQsT_ZEhngIK4mtfvlO8IkFO2Mhjee6DBYNW0vWRMmiO-MBr3-MAkQ/exec';
    if (viaShortcut && staffTxt) { ls('consentFillerStaff', staffTxt); ls('consentFillerCode', '(' + cfMain.toString() + ')();'); }
    var $ = function (id) { return document.getElementById(id); };
    var val = function (id) { var e = $(id); return e ? String(e.value || '').trim() : ''; };
    var low = function (s) { return String(s || '').trim().toLowerCase(); };
    var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
    // The form wants the MRN without leading zeros ("0123456" → "123456"); every MRN read goes through this.
    var mrnOf = function (s) { return digits(s).replace(/^0+/, ''); };
    var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
    var titled = function (s) { return String(s).trim().toLowerCase().replace(/(^|[\s'-])(\S)/g, function (m, a, ch) { return a + ch.toUpperCase(); }); };

    // ---------- staff list: "role: key | id | full name" lines (staff.md), rows of the shared
    // Google Sheet as CSV (Role, Short name, Full name, ID, Notes), and the Shortcut's own
    // "my registrar: / my resident: / my hospital:" defaults.
    var staff = { dr: [], consultant: [], resident: [], nurse: [] }, me = {};
    // ---------- specialties (2026-12-17): the Sheet's Specialty column (blank = ortho; "ortho, plastic"
    // for both). Names are looked up in the chosen specialty first, then in everyone's.
    var SPEC_NAME = { ortho: 'Ortho', urology: 'Urology', plastic: 'Plastic Surgery' };
    // One word per specialty, however it was written: "Orthopedics" → ortho, "Uro"/"Euro" → urology, "Plastics" → plastic.
    var specKey = function (s) {
      var w = String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z ]/g, ' ').trim().split(/\s+/)[0] || '';
      if (/^orth/.test(w)) return 'ortho';
      if (/^(uro|euro|urol)/.test(w)) return 'urology';
      if (/^plast/.test(w)) return 'plastic';
      return w;
    };
    var specsOf = function (cell) {
      var out = String(cell || '').split(/\s*[,\/;&+]\s*/).map(specKey).filter(Boolean);
      return out.length ? out : ['ortho'];
    };
    var specName = function (k) { return SPEC_NAME[k] || (k.charAt(0).toUpperCase() + k.slice(1)); };
    var section = '';
    var csvRow = function (line) {
      var out = [], cur = '', q = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line.charAt(i);
        if (q) { if (ch === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
      }
      out.push(cur);
      return out.map(function (x) { return x.trim(); });
    };
    staffTxt.split(/\r?\n/).forEach(function (line) {
      var my = line.match(/^\s*my\s+(registrar|resident|hospital|specialty|speciality|rotation)\s*:\s*(.*?)\s*$/i);
      if (my) { if (my[2]) me[/^(spec|rot)/i.test(my[1]) ? 'specialty' : low(my[1])] = my[2]; return; }
      // Added by the version 2 Shortcut after its My defaults text: it can show 📋 pick lists.
      var ver = line.match(/^\s*shortcut\s*:\s*(\d+)\s*$/i);
      if (ver) { me.version = +ver[1]; return; }
      // staff.md: "specialty: urology" puts the lines after it in that specialty (until the next one).
      var sp = line.match(/^\s*(?:#+\s*)?specialty\s*:\s*(.*?)\s*$/i);
      if (sp) { section = specKey(sp[1]); return; }
      var h = line.match(/^\s*hospital\s*:\s*(\S.*?)\s*$/i);
      if (h) { staff.hospital = h[1]; return; }
      var m = line.match(/^\s*[-*]?\s*(dr user|consultant|resident|nurse)\s*:\s*(.+)$/i);
      if (!m && line.indexOf(',') >= 0) {
        var r = csvRow(line), role = low(r[0]), key = low(r[1]), full = r[2] || r[1] || '', id = /^-?$/.test(r[3] || '') ? '' : r[3];
        if (role === 'hospital' && r[1]) staff.hospital = r[1];
        else if (!key) return;
        else if (role === 'registrar' && id) staff.dr.push({ key: key, id: id, name: full + (r[4] ? ' — ' + r[4] : ''), specs: specsOf(r[5]) });
        else if (role === 'consultant') staff.consultant.push({ key: key, name: full, specs: specsOf(r[5]) });
        else if (role === 'resident' || role === 'nurse') staff[role].push({ key: key, id: id || '', name: full, specs: specsOf(r[5]) });
        return;
      }
      if (!m) return;
      var p = m[2].split('|').map(function (x) { return x.trim(); });
      var role = low(m[1]) === 'dr user' ? 'dr' : low(m[1]);
      var before = staff[role === 'dr' ? 'dr' : role].length;
      if (role === 'consultant') staff.consultant.push({ key: low(p[0]), name: p[1] || p[0] });
      // "dr user: key | ID | name" (key and name also match a subspecialty, e.g. "trauma"); old form "ID | name"
      else if (role === 'dr') staff.dr.push(p.length >= 3 ? { key: low(p[0]), id: p[1], name: p[2] } : { key: low(p[0]), id: p[0], name: p[1] || '' });
      // "key | full name" (no ID) or "key | ID | full name" (ID "-" = none)
      else if (p.length === 2) staff[role].push({ key: low(p[0]), id: '', name: p[1] });
      else staff[role].push({ key: low(p[0]), id: (p[1] && p[1] !== '-') ? p[1] : '', name: p[2] || p[0] });
      staff[role].slice(before).forEach(function (x) { x.specs = specsOf(section); });
    });
    // A short name cell can hold several names for one person: "almuhanna, muhanna".
    ['dr', 'consultant', 'resident', 'nurse'].forEach(function (r) {
      staff[r].forEach(function (x) { x.keys = String(x.key).split(/\s*[,\/]\s*/).filter(Boolean); x.key = x.keys[0] || ''; });
    });
    var base = function (x) { return String(x.name || '').split(' — ')[0]; };
    // Names compared without letters case, spaces, hyphens or a leading "al"/"el": "Al-Muhanna" = "muhanna".
    var norm = function (s) { s = low(s).replace(/[^a-z]/g, ''); return s.length > 4 ? s.replace(/^(al|el)/, '') : s; };
    // Letters added, dropped, changed or swapped (optimal string alignment distance).
    var dist = function (a, b) {
      var d = [], i, j;
      for (i = 0; i <= a.length; i++) d[i] = [i];
      for (j = 0; j <= b.length; j++) d[0][j] = j;
      for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      return d[a.length][b.length];
    };
    // Everyone within a small typo of q (1 letter for short names, 2 from 6 letters), closest first.
    var close = function (list, q) {
      var n = norm(q), best = 9, who = [];
      if (n.length < 4) return [];
      list.forEach(function (x) {
        var d = Math.min.apply(null, x.keys.concat([base(x)], base(x).split(' ')).map(norm)
          .filter(function (k) { return k.length >= 3; }).map(function (k) { return dist(n, k); }).concat([9]));
        if (d < best) { best = d; who = [x]; } else if (d === best && who.indexOf(x) < 0) who.push(x);
      });
      return best <= (n.length < 6 ? 1 : 2) ? who : [];
    };
    var guessed = []; // typos read as someone, shown in the answer so a wrong guess is seen
    var mySpec = 'ortho'; // set once the copied block and this phone's choice are read (below)
    var inSpec = function (x) { return !x.specs || x.specs.indexOf(mySpec) >= 0; };
    var mine = function (list) { return list.filter(inSpec); };
    var exact = function (list, q) {
      var one = function (f) { return list.filter(f)[0]; };
      return one(function (x) { return x.keys.indexOf(q) >= 0; }) ||
        one(function (x) { return low(x.name) === q || low(base(x)) === q; }) ||
        one(function (x) { return x.keys.concat([base(x)]).some(function (k) { return norm(k) === norm(q); }); }) ||
        (q.length >= 3 ? one(function (x) { return low(x.name).indexOf(q) >= 0; }) : null);
    };
    // Someone from another specialty is used only when no one in mine fits, and the answer says so.
    var note = function (g) { if (guessed.indexOf(g) < 0) guessed.push(g); };
    var other = function (x, q) { if (x && !inSpec(x)) note('"' + q + '" read as ' + base(x) + ' (' + x.specs.map(specName).join(', ') + ')'); return x; };
    var find = function (list, q) {
      q = low(q);
      if (!q) return null;
      var hit = exact(mine(list), q) || other(exact(list, q), q);
      if (hit) return hit;
      var near = close(mine(list), q);
      if (!near.length) near = close(list, q);
      if (near.length !== 1) return null;
      if (inSpec(near[0])) note('"' + q + '" read as ' + base(near[0])); else other(near[0], q);
      return near[0];
    };

    // Names typed in the ❓ popup on this phone: used at once and kept for 14 days (the Sheet has
    // them within minutes). A new person joins the list; a typo of someone becomes another name for them.
    var learned = [];
    try { learned = JSON.parse(ls('consentFillerLearned') || '[]').filter(function (e) { return Date.now() - e.ts < 14 * 864e5; }); } catch (e) {}
    var remember = function (e) {
      var list = staff[e.role], x = list.filter(function (y) { return (e.id && low(y.id) === low(e.id)) || low(base(y)) === low(e.name); })[0];
      if (!x) list.push(x = { key: e.key, keys: [], id: e.id || '', name: e.name, specs: [e.spec || 'ortho'] });
      if (x.keys.indexOf(e.key) < 0) x.keys.push(e.key);
    };
    learned.forEach(remember);

    // ---------- CONSENT block from Claude (on the clipboard)
    // Copying from the Claude app can put formatted text on the clipboard: turn HTML or RTF into plain text.
    var clipKind = 'plain';
    if (/^\s*\{\\rtf/.test(clipTxt)) {
      clipKind = 'RTF';
      clipTxt = clipTxt
        .replace(/\\\r?\n/g, '\n')
        .replace(/\\u(-?\d+) ?\??/g, function (m, n) { n = +n; return String.fromCharCode(n < 0 ? n + 65536 : n); })
        .replace(/\\'([0-9a-f]{2})/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
        .replace(/\\(par|line)\b ?/g, '\n')
        .replace(/\{\\\*[^{}]*\}|\{\\(fonttbl|colortbl|stylesheet|info)[\s\S]*?\}\}?/g, '')
        .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
    } else if (/<(br|div|p|pre|span|code|meta|html)\b/i.test(clipTxt)) {
      clipKind = 'HTML';
      var tmp = document.createElement('div');
      tmp.innerHTML = clipTxt.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|pre|tr|h\d)>/gi, '\n');
      clipTxt = tmp.textContent || '';
    }
    // Any kind of line break (the iPhone clipboard may use \r, \u2028 or non-breaking spaces).
    clipTxt = clipTxt.replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/[\u00a0\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, function (ch) { return ch === '\u00a0' ? ' ' : ''; });
    var block = null;
    var at = clipTxt.search(/^\s*CONSENT\s*$/m);
    if (at >= 0) {
      block = {};
      clipTxt.slice(at).split('\n').forEach(function (line) {
        var m = line.match(/^\s*([a-z ]+?)\s*:\s*(.*)$/i);
        if (m) block[low(m[1])] = m[2].trim();
      });
    }

    // ---------- memory shared by the two tabs (same site → same localStorage)
    var KEY = 'consentFiller';
    var mem = null;
    try { mem = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (mem && Date.now() - mem.ts > 6 * 3600 * 1000) mem = null;
    var save = function (m) { m.ts = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) {} };

    // A block that differs in any way from the remembered one starts a new patient's memory.
    if (block && !(mem && mem.block && JSON.stringify(mem.block) === JSON.stringify(block))) {
      mem = { mrn: mrnOf(block.mrn), block: block };
    }
    var c = (mem && mem.block) || block;
    var blockMrn = block ? mrnOf(block.mrn) : '';
    // An MRN typed in the popup for someone else starts a new patient with the same block.
    if (askedMrn && c && !(mem && mem.mrn === askedMrn)) mem = { mrn: askedMrn, block: c };

    var news = [];
    // ---------- specialty: the block's "specialty:" (this patient only), else this phone's pick from
    // the 📋 list (localStorage, kept until picked again), else "my specialty:", else ortho.
    var allSpecs = ['ortho'];
    ['dr', 'consultant', 'resident', 'nurse'].forEach(function (r) { staff[r].forEach(function (x) { x.specs.forEach(function (k) { if (allSpecs.indexOf(k) < 0) allSpecs.push(k); }); }); });
    // A typed specialty is matched to the known ones: a prefix ("uro", "plast") or a small typo ("urolgy", "euro").
    var specOf = function (s) {
      var k = specKey(s);
      if (!k) return '';
      if (allSpecs.indexOf(k) >= 0) return k;
      var hit = allSpecs.filter(function (a) { return a.indexOf(k) === 0 || k.indexOf(a) === 0 || specKey(specName(a)) === k; })[0];
      if (hit) return hit;
      var near = allSpecs.filter(function (a) { return dist(k, a) <= (k.length < 6 ? 1 : 2) || dist(k, a.slice(0, k.length)) <= 1; });
      return near.length === 1 ? near[0] : '';
    };
    // ---------- this phone's defaults, chosen from 📋 lists (version 2 Shortcut, 2026-12-17): rotation,
    // registrar (kk ID) and second witness (full name), kept in localStorage until changed. "-" = none
    // chosen (the first one on the list). Fill on any non-form eConsent page offers to change them.
    var pend = null;
    try { pend = JSON.parse(ls('consentFillerAsk') || 'null'); } catch (e) {}
    if (pend && !(answer && Date.now() - pend.ts < 15 * 60 * 1000)) pend = null;
    var NOTLISTED = 'Not on the list…', SKIP = 'Skip', saved = false, askSpec = false, typeNew = '';
    var keep = function (k, v) { ls(k, v); saved = true; };
    // A pick that matches none of the choices means this phone's Shortcut didn't show the list (it
    // passed back the whole text, 2026-12-17): from then on the same questions are asked as ❓ typing.
    var typedLists = ls('consentFillerTypedLists') === '1';
    var listFailed = function () { if (!typedLists) { ls('consentFillerTypedLists', '1'); typedLists = true; } };
    if (pend && pend.role === 'specialty') {
      ls('consentFillerAsk', ''); pend = null;
      var picked = specOf(answer);
      if (picked) {
        // A new rotation has its own registrar and resident: asked again.
        if (picked !== specOf(ls('consentFillerSpecialty') || '')) { ls('consentFillerRegistrar', ''); ls('consentFillerResident', ''); }
        keep('consentFillerSpecialty', picked); news.push('🩺 Rotation: ' + specName(picked) + '.');
      } else listFailed();
    } else if (pend && pend.role === 'menu') {
      ls('consentFillerAsk', ''); pend = null;
      if (/^rot/i.test(answer)) askSpec = true;
      else if (/^reg/i.test(answer)) ls('consentFillerRegistrar', '');
      else if (/^(res|wit)/i.test(answer)) ls('consentFillerResident', '');
      else listFailed();
    }
    var phoneSpec = specOf(ls('consentFillerSpecialty') || '');
    var typedSpec = specOf((c && c.specialty) || '') || phoneSpec || specOf(me.specialty || '');
    mySpec = typedSpec || 'ortho';
    var canPick = canAsk && me.version >= 2;
    var pick = function (role, title, items) {
      ls('consentFillerAsk', JSON.stringify({ role: role, ts: Date.now() }));
      if (!typedLists) return done('📋 ' + title + '\n' + items.join('\n'));
      var people = role === 'pickdr' || role === 'pickres', names = items.filter(function (x) { return x !== NOTLISTED && x !== SKIP; });
      return done('❓ ' + title + ': type ' + (names.length ? 'one of: ' + names.join(', ') : 'a name') +
        (people ? '.\nSomeone else: type their first and last name' + (role === 'pickdr' ? ' and kk number' : '') + '. Type - to skip.' : '.'));
    };
    // How a registrar or resident shows in a list: "Gouda (trauma)", "Hayfa Alshalaan".
    var label = function (x) { var n = String(x.name || '').split(' — '); return n[0] + (n[1] ? ' (' + n[1] + ')' : ''); };

    // ---------- the answer to the last ❓ question (who it was about is kept in localStorage)
    var ROLE = { dr: 'registrar', consultant: 'consultant', resident: 'resident', nurse: 'nurse' };
    var skip = (mem && mem.skip) || {}, retry = '';
    var post = function (d) {
      // Sent even if the page reloads straight after (keepalive); the Sheet's answer can't be read here.
      if (ADD_URL) try { fetch(ADD_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify(d) }); } catch (e) {}
    };
    var kkResidents = function () { return staff.resident.filter(function (x) { return /^kk\d+$/i.test(x.id || ''); }); };
    // "-", "none", "skip", or the popup's own words typed back ("to leave no nurse", "leave it empty").
    var NOPE = /^\s*(-|none|no|nobody|skip|n\/a|(to\s+)?(leave|use)\b.*|no\s+(nurse|one|resident|consultant|registrar)\b.*)\s*$/i;
    var learn = function (role, q, a) {
      if (NOPE.test(a)) { skip[role] = low(q); if (mem) mem.skip = skip; return null; }
      var list = staff[role], qk = /^[a-z][a-z'-]{1,20}$/.test(low(q)) ? low(q) : '';
      var id = role === 'dr' ? (a.match(/\bkk\s*\d{4,8}\b/i) || [''])[0].replace(/\s/g, '').toLowerCase() : '';
      var nm = titled(a.replace(/\bkk\s*\d+\b/ig, ' ').replace(/\s+/g, ' '));
      var x = id ? list.filter(function (y) { return low(y.id) === id; })[0] : find(list, nm);
      var who = function (y) { return y ? { id: y.id || '', name: base(y) } : null; };
      var e = { role: role, ts: Date.now() };
      // Registrar answered with a resident who has a kk ID: they are that resident (another name for them, not a new registrar).
      if (!x && role === 'dr') { x = id ? kkResidents().filter(function (y) { return low(y.id) === id; })[0] : find(kkResidents(), nm); if (x) { e.role = 'resident'; list = staff.resident; } }
      if (x) {
        // Someone already on the list: what was typed becomes another name for them.
        if (!qk || x.keys.indexOf(qk) >= 0) return who(x);
        e.key = qk; e.name = base(x); e.id = x.id || '';
        post({ role: ROLE[e.role], alias: qk, name: e.name, id: e.id });
        news.push('🔗 "' + qk + '" now also finds ' + e.name + '.');
      } else {
        var w = low(nm).split(' ');
        if (role === 'dr' && !id) { retry = 'The kk number is needed (it is the registrar\'s user on the form).'; return null; }
        if (w.length < 2 || !/^[A-Za-z' -]{3,60}$/.test(nm)) { retry = 'Please type the first and last name in English.'; return null; }
        var taken = function (k) { return mine(list).some(function (y) { return y.keys.indexOf(k) >= 0; }); };
        var last = w[w.length - 1];
        e.key = [qk].concat(role === 'consultant' ? [last, last + w[0].charAt(0)] : [w[0], w[0] + w[1].charAt(0)])
          .filter(function (k) { return /^[a-z][a-z'-]+$/.test(k) && !taken(k); })[0];
        if (!e.key) { retry = 'That name is already used: add a second name.'; return null; }
        e.name = nm; e.id = id; e.spec = mySpec;
        post({ role: ROLE[role], key: e.key, name: nm, id: id, specialty: mySpec });
        news.push(ADD_URL ? '➕ ' + nm + ' added to the staff list for everyone.' : '⚠️ ' + nm + ' is not on the staff list: add them to the Sheet.');
      }
      remember(e); learned.push(e);
      ls('consentFillerLearned', JSON.stringify(learned));
      return x ? who(x) : { id: e.id || '', name: e.name };
    };
    var DEF = { dr: 'consentFillerRegistrar', resident: 'consentFillerResident' };
    var setDefault = function (role, x) {
      keep(DEF[role], x ? (role === 'dr' ? x.id : x.name) : '-');
      news.push((role === 'dr' ? 'Registrar' : 'Witness 2') + ': ' + (x ? x.name : 'none chosen (the first on the list)') + ' (your default).');
    };
    if (pend && (pend.role === 'pickdr' || pend.role === 'pickres')) {
      // A pick from the registrar or resident list, or "Not on the list…" → type them (next ❓).
      ls('consentFillerAsk', '');
      var pr = pend.role === 'pickdr' ? 'dr' : 'resident';
      if (answer === NOTLISTED || /^not on the list/i.test(answer)) typeNew = pr;
      else if (answer === SKIP) setDefault(pr, null);
      else {
        var hit = mine(staff[pr]).filter(function (x) { return label(x) === answer; })[0] || find(staff[pr], answer.replace(/\s*\(.*\)\s*$/, ''));
        if (hit) setDefault(pr, { id: hit.id || '', name: base(hit) });
        else if (NOPE.test(answer)) setDefault(pr, null);
        else if (typedLists && /\s/.test(answer.trim())) { var gotp = learn(pr, '', answer); if (gotp) setDefault(pr, gotp); else typeNew = pr; }
        else listFailed();
      }
    } else if (pend && pend.setup && DEF[pend.role]) {
      // Their own registrar or resident, typed: added for everyone, then their default.
      ls('consentFillerAsk', '');
      if (NOPE.test(answer)) setDefault(pend.role, null);
      else { var got = learn(pend.role, '', answer); if (got) setDefault(pend.role, got); else typeNew = pend.role; }
    } else if (pend && staff[pend.role]) { ls('consentFillerAsk', ''); news = pend.news || []; learn(pend.role, pend.q, answer); }

    var diag = '\n(Clipboard: ' + clipKind + ', ' + clipTxt.length + ' characters, starts "' + clipTxt.slice(0, 12).replace(/\d/g, '#') + '", ' + (block ? 'block found with ' + Object.keys(block).join(', ') : 'no CONSENT line') +
      '; staff list (' + specName(mySpec) + '): ' + mine(staff.dr).length + ' Dr user, ' + mine(staff.consultant).length + ' consultants, ' + mine(staff.nurse).length + ' nurses.)';
    var form = /AD-CON-01/i.test(location.pathname) ? 'surgical' : /AD-CON-03/i.test(location.pathname) ? 'blood' : null;
    var phoneReg = ls('consentFillerRegistrar') || '', phoneRes = ls('consentFillerResident') || '';
    if (canPick) {
      // Setup on the first fill (any page), one list at a time: rotation, registrar, second witness.
      var listOf = function (r) { return mine(staff[r]).slice().sort(function (a, b) { return label(a).localeCompare(label(b)); }).map(label); };
      if (typeNew) {
        ls('consentFillerAsk', JSON.stringify({ role: typeNew, q: '', setup: true, ts: Date.now() }));
        return done('❓ ' + (retry ? retry + '\n' : '') + (typeNew === 'dr'
          ? 'Your usual registrar: type their full name and kk number (e.g. Ahmed Ali kk123456)'
          : 'Your usual second witness (resident): type the full name, first and last, in English') +
          '. They are added to the ' + specName(mySpec) + ' list for everyone. Type - to skip.');
      }
      if (askSpec || (!typedSpec && allSpecs.length > 1))
        return pick('specialty', 'Your rotation' + (askSpec ? '' : ' (asked once: change it later with Share → Fill consent on the eConsent home page)'),
          allSpecs.map(function (k) { return specName(k) + (k === phoneSpec ? ' (now)' : ''); }));
      if (!me.registrar && !phoneReg) return pick('pickdr', 'Your usual registrar (' + specName(mySpec) + ')', listOf('dr').concat([NOTLISTED, SKIP]));
      if (!me.resident && !phoneRes) return pick('pickres', 'Your usual second witness (' + specName(mySpec) + ' resident)', listOf('resident').concat([NOTLISTED, SKIP]));
      var drNow = phoneReg && phoneReg !== '-' ? (staff.dr.concat(staff.resident).filter(function (x) { return low(x.id) === low(phoneReg); })[0] || { name: phoneReg }) : null;
      var now = ['Rotation: ' + specName(mySpec), 'Registrar: ' + (drNow ? base(drNow) : me.registrar || 'first on the list'),
        'Resident: ' + (phoneRes && phoneRes !== '-' ? phoneRes : me.resident || 'first on the list')];
      if (!form && saved) return done('✅ Saved on this phone: ' + now.join(' · ') + (news.length ? '\n' + news.join('\n') : '') + '\nNext: open the surgical consent and Fill as usual.');
      if (!form) return pick('menu', 'Change your defaults', now);
    }
    if (!form) return done('⚠️ Open the surgical (AD-CON-01) or blood (AD-CON-03) consent first.');

    // The bookmark never starts a patient: that needs Claude's block, read by Share → Fill consent.
    if (!viaShortcut && !(form === 'surgical' ? val('surNameEn') : val('bloodProduct'))) {
      if (form === 'surgical') return done('⚠️ Start each patient with Share → Fill consent on the surgical form (it reads the copied block). The Fill bookmark is for after that.');
      if (!(mem && mem.filled && mem.filled.surgical)) return done('⚠️ Fill the surgical consent first (Share → Fill consent), then use the Fill bookmark here.');
    }

    // ---------- signature ink: if any box has been signed, this run must not reload the page
    var inked = Array.prototype.some.call(document.querySelectorAll('canvas'), function (cv) {
      try {
        // Blank = every pixel the same colour as the first (works for clear or white backgrounds).
        var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (var i = 0; i < d.length; i += 16)
          if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2] || d[i + 3] !== d[3]) return true;
      } catch (e) {}
      return false;
    });
    // Start one of the site's own reloads ~0.4 s AFTER answering the Shortcut, so the answer gets
    // back before the page goes away. The trigger runs in the page itself (an injected script)
    // so it survives this script ending; if the page blocks that, a timer here does it.
    // The Shortcut loses the page when it reloads, so a reload is always the LAST thing a run does.
    var startReload = function (trigger) {
      var code = 'setTimeout(function(){' + trigger + '},400);';
      try {
        var sc = document.createElement('script');
        sc.textContent = "document.documentElement.setAttribute('data-cf','1');" + code;
        (document.head || document.documentElement).appendChild(sc);
        sc.remove();
      } catch (e) {}
      if (document.documentElement.getAttribute('data-cf') !== '1') setTimeout(new Function(trigger), 400);
      document.documentElement.removeAttribute('data-cf');
    };
    var reload = function (prep, trigger, msg) {
      if (inked) return done('⚠️ A signature is already on this page, so I won\'t reload it. ' + msg);
      prep(); startReload(trigger);
      return done('🔄 ' + msg + '\nNext: when the page has reloaded, Fill again.');
    };
    var fire = function (id) { return "document.getElementById('" + id + "').dispatchEvent(new Event('change',{bubbles:true}));"; }; // the site's own onchange reloads

    // Registrar (Dr's user): the block's "registrar:" if given (a name, subspecialty or ID), else the first line.
    var drDefault = mine(staff.dr)[0] || null;
    var dr = drDefault, drNote = '', askDr = '', wantDr = String((c && c.registrar) || me.registrar || (phoneReg !== '-' ? phoneReg : '') || '').trim();
    if (!dr && !wantDr) return done('⚠️ No ' + specName(mySpec) + ' registrar on the staff list. Write your registrar after "my registrar:" in the Shortcut, or ask for one to be added to the Sheet.');
    if (wantDr) {
      dr = staff.dr.filter(function (x) { return low(x.id) === low(wantDr); })[0] || find(staff.dr, wantDr) || null;
      // A resident with a kk ID on the staff list can be the Dr's user too (on-call closed reductions).
      if (!dr) dr = kkResidents().filter(function (x) { return low(x.id) === low(wantDr); })[0] || find(kkResidents(), wantDr) || null;
      if (!dr && /^kk\d+$/i.test(wantDr)) dr = { id: wantDr, name: wantDr };
      if (!dr && skip.dr !== low(wantDr)) askDr = wantDr;
      if (!dr && drDefault) { dr = drDefault; drNote = ' — "' + wantDr + '" is not on the staff list, so the default was used'; }
      // No default in this specialty: the ❓ popup asks for them (dr stays empty until it's answered).
      if (!dr && !(askDr && canAsk)) return done('⚠️ Registrar "' + wantDr + '" is not on the staff list and there is no ' + specName(mySpec) + ' default.');
      if (!dr) dr = { id: '', name: '' };
    }

    // Hospital dropdown: choose it if empty (staff list "hospital:" line, else KKUH).
    var hosp = $('hospital');
    if (hosp && !hosp.value && !inked) {
      var want = low(me.hospital || staff.hospital || 'KKUH');
      Array.prototype.some.call(hosp.options, function (o) {
        if (low(o.text) === want || low(o.value) === want) { hosp.value = o.value; o.selected = true; return true; }
        return false;
      });
    }

    var people = function () {
      // Single names not on the list are asked in the ❓ popup (shared Shortcut); "-" skips one.
      var unknown = [], skipped = function (role, q) { return skip[role] === low(q); };
      // Resident (witness 2): the block's "resident:" if given; a full name not on the list is used as written.
      var resident = null, residentNote = '', rq = String(c.resident || me.resident || (phoneRes !== '-' ? phoneRes : '') || '').trim();
      if (rq && !skipped('resident', rq)) {
        resident = find(staff.resident, rq);
        if (!resident && /\s/.test(rq)) { resident = { id: '', name: titled(rq) }; residentNote = ' (not on the staff list)'; }
        if (!resident) { residentNote = ' — "' + rq + '" is not on the staff list: type the full name'; unknown.push({ role: 'resident', q: rq }); }
      } else if (!rq) resident = mine(staff.resident)[0] || null;
      // Several consultants on the list → never guess; one → it's the default. A surname not on
      // the list is used as written and flagged.
      var cq = String(c.consultant || '').trim(), consultant = find(staff.consultant, cq), consultantNote = '';
      if (!consultant && cq && !skipped('consultant', cq)) {
        consultant = { name: titled(cq) }; consultantNote = ' (not on the staff list — check the spelling)';
        if (!/\s/.test(cq)) unknown.push({ role: 'consultant', q: cq });
      }
      if (!consultant && !cq && mine(staff.consultant).length === 1) consultant = mine(staff.consultant)[0];
      if (!consultant) consultantNote = 'not given — type it in';
      var nurse = null, q = String((mem && mem.nurse) || c.nurse || '').trim();
      if (q && !/^(none|no|-)$/i.test(q) && !skipped('nurse', q)) {
        var inline = q.split('|').map(function (x) { return x.trim(); });
        if (inline.length >= 3) nurse = { id: inline[1], name: inline[2] };
        else {
          nurse = find(staff.nurse, q);
          // Not on the list: a full name is used as written; a single first name can't be.
          if (!nurse && /\s/.test(q)) nurse = { id: '', name: titled(q), unlisted: true };
          if (!nurse) unknown.push({ role: 'nurse', q: q });
        }
      }
      return { resident: resident, residentNote: residentNote, consultant: consultant, consultantNote: consultantNote, nurse: nurse, unknown: unknown };
    };
    // The next ❓ question for the shared Shortcut (registrar first: it goes in before the patient loads).
    var question = function (p) {
      var u = (askDr ? [{ role: 'dr', q: askDr }] : []).concat(p.unknown)[0];
      if (!canAsk || !u) return '';
      ls('consentFillerAsk', JSON.stringify({ role: u.role, q: u.q, ts: Date.now(), news: news })); // news: shown when the form is filled
      var maybe = close(staff[u.role], u.q).map(base);
      return done('❓ ' + (retry ? retry + '\n' : '') +
        { dr: 'Registrar', consultant: 'Consultant', resident: 'Witness 2', nurse: 'Nurse' }[u.role] + ' "' + u.q + '" ' +
        (maybe.length ? 'could be ' + maybe.join(' or ') + '.' : 'isn\'t on the staff list.') + '\n' +
        (u.role === 'dr' ? 'Type their full name and kk number (e.g. Ahmed Ali kk123456)' : 'Type the full name (first and last, in English)') +
        ': ' + (maybe.length ? 'a new name is ' : 'it will be ') + 'added for everyone. Type - to ' +
        (u.role === 'dr' ? 'use your default registrar.' : u.role === 'nurse' ? 'leave no nurse.' : 'leave it empty.'));
    };
    var p = c ? people() : null;

    // ---------- 1. patient not loaded yet → fill everything now, type the MRN LAST and let its reload
    // load the patient (the site keeps fields filled before a reload). One tap. (2026-10-11)
    var targetMrn = mrnOf(c && mem ? mem.mrn : '');
    // A block without an MRN (colleagues type it in the popup) never brings back a remembered
    // one, except on the blood tab once, right after its surgical form: the same block may be
    // reused for the next patient.
    if (c && !blockMrn && !askedMrn && !(form === 'blood' && mem && mem.filled && mem.filled.surgical && !mem.filled.blood)) targetMrn = '';
    var after = ''; // the reload to start once everything is filled
    if (!val('MRN') || !val('ptName')) {
      if (!c) return done('⚠️ No consent block copied. Copy the block from your AI first.' + diag);
      if (!targetMrn && viaShortcut) return done('🔢 MRN needed');
      if (!targetMrn) return done('⚠️ No MRN. Use Share → Fill consent, or type the MRN in the form.' + diag);
      if (inked) return done('⚠️ A signature is already on this page and the patient isn\'t loaded. Open a fresh form.');
      if (question(p)) return;
      if (low(val('drNo')) !== low(dr.id)) $('drNo').value = dr.id;
      $('MRN').value = targetMrn;
      after = fire('MRN');
    } else {
      if (targetMrn && mrnOf(val('MRN')) !== targetMrn)
        return done('⚠️ This tab has a different patient (' + val('ptName') + ') from the copied consent. Nothing changed.');
      var blank = !(form === 'surgical' ? val('surNameEn') : val('bloodProduct'));
      // A form about to be filled gets the block's registrar even if another Dr's user is already in.
      if (dr.id && ((blank && low(val('drNo')) !== low(dr.id)) || (!val('doctorNoEn') && !val('doctorName')))) {
        if (inked) return done('⚠️ A signature is already on this page, so I won\'t change Dr\'s user.');
        $('drNo').value = dr.id; after = fire('drNo');
      }
    }
    var patient = val('ptName') || 'Patient loading';

    var setv = function (id, v) {
      var e = $(id); if (!e) return;
      e.value = v == null ? '' : v;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    };
    var setBoth = function (id, v) { setv(id, v); setv(id + 'Ar', v); };
    var tick = function (id, on) { var e = $(id); if (e) e.checked = !!on; };

    // Nurse buttons under the witness box. Inline onclick so they keep working after this script ends.
    var nurseButtons = function () {
      var w = $('WitnessName'), nurses = mine(staff.nurse); if (!w || $('cfNurses') || !nurses.length) return;
      var box = document.createElement('div');
      box.id = 'cfNurses';
      box.style.cssText = 'margin:8px 0;padding:8px;border:2px solid #e8a400;border-radius:8px;font:14px -apple-system,sans-serif';
      box.innerHTML = '<div style="margin-bottom:6px">Witness nurse:</div>' + nurses.map(function (n) {
        var js = "var s=function(i,v){var e=document.getElementById(i);if(e)e.value=v;};" +
          "s('WitnessId'," + JSON.stringify(n.id) + ");s('WitnessIdAr'," + JSON.stringify(n.id) + ");" +
          "s('WitnessName'," + JSON.stringify(n.name) + ");s('WitnessNameAr'," + JSON.stringify(n.name) + ");" +
          "try{var k='" + KEY + "',m=JSON.parse(localStorage.getItem(k)||'{}');m.nurse=" + JSON.stringify(n.key) + ";localStorage.setItem(k,JSON.stringify(m));}catch(x){}" +
          "Array.prototype.forEach.call(this.parentNode.querySelectorAll('button'),function(b){b.style.background='#fff'});this.style.background='#ffe08a';return false;";
        return '<button type="button" onclick="' + js.replace(/"/g, '&quot;') + '" style="margin:3px;padding:8px 12px;border:1px solid #999;border-radius:6px;background:#fff;font-size:15px">' +
          n.name.split(' ')[0] + '</button>';
      }).join('');
      w.parentNode.insertBefore(box, w.nextSibling);
    };

    var filled = form === 'surgical' ? !!val('surNameEn') : !!val('bloodProduct');

    // ---------- 2. loaded but empty → fill everything (no reload)
    if (!filled) {
      if (!c) return done('⚠️ ' + patient + ': no consent block copied. Copy the block from your AI first.' + diag);
      if (form === 'surgical' && !(c.procedure && c.complications && c['procedure ar'] && c['complications ar']))
        return done('⚠️ The copied block has no procedure or complications. For a surgical consent, copy the whole block.');
      if (question(p)) return;
      if (form === 'surgical') {
        setBoth('doctorFollow', p.consultant ? p.consultant.name : '');
        setv('surNameEn', c.procedure); setv('procedure', c.complications);
        setv('surNameAr', c['procedure ar']); setv('procedureAr', c['complications ar']);
        tick('General', true); tick('GeneralAr', true);
      } else {
        setv('bloodProduct', 'PRBCs and blood products'); setv('purpose', 'If needed'); setv('complications', 'Allergy');
        setv('bloodProductAr', 'كريات الدم الحمراء ومشتقات الدم'); setv('purposeAr', 'عند الحاجة'); setv('complicationsAr', 'حساسية');
      }
      var high = /^(yes|y|true)$/i.test(String(c['high risk'] || ''));
      tick(form === 'surgical' ? 'termcheck' : 'isHigh', high);
      tick(form === 'surgical' ? 'termcheckAr' : 'isHightAr', high);
      setBoth('WitnessId', p.nurse ? p.nurse.id : ''); setBoth('WitnessName', p.nurse ? p.nurse.name : '');
      setBoth('TranslatorId', p.resident ? p.resident.id : ''); setBoth('TranslatorName', p.resident ? p.resident.name : '');
      // The patient on the page is the one remembered (a reused block may carry an older one).
      if (!mem || (mrnOf(val('MRN')) && mem.mrn !== mrnOf(val('MRN')))) mem = { mrn: mrnOf(val('MRN')), block: c };
      mem.filled = mem.filled || {}; mem.filled[form] = true;
      mem.skip = skip;
      save(mem);
      nurseButtons();
      // "blood: no" in the block (closed reductions in the ED): no blood consent for this patient.
      var openBlood = form === 'surgical' && !/^(no|n|none|false)$/i.test(String(c.blood || ''));
      if (after) startReload(after);
      var notes = [p.consultantNote && p.consultantNote !== 'not given — type it in' ? 'Consultant ' + (p.consultant ? p.consultant.name : '') + p.consultantNote : '',
        form === 'surgical' && !p.consultant ? 'No consultant: type it in.' : '',
        p.nurse && p.nurse.unlisted ? 'Nurse ' + p.nurse.name + ' is not on the staff list.' : '',
        p.unknown.some(function (u) { return u.role === 'nurse'; }) ? 'Nurse "' + (mem.nurse || c.nurse) + '" is not on the staff list: type the full name.' : '',
        drNote ? 'Registrar' + drNote + '.' : '', p.residentNote ? 'Witness 2' + p.residentNote + '.' : ''].filter(Boolean);
      return done('✅ ' + (after ? cap(form) : patient + ' — ' + form) + ' consent filled.\n' +
        [form === 'surgical' && p.consultant ? p.consultant.name : '', p.nurse ? 'nurse ' + p.nurse.name.split(' ')[0] : 'no nurse',
          'registrar ' + (dr.name || dr.id).split(' — ')[0].split(' ')[0], p.resident ? 'witness ' + p.resident.name.split(' ')[0] : '', high ? 'HIGH RISK' : '', mySpec !== 'ortho' ? specName(mySpec) : ''].filter(Boolean).join(' · ') +
        (news.length ? '\n' + news.join('\n') : '') + (guessed.length ? '\n🔎 ' + guessed.join('; ') + '.' : '') +
        (notes.length ? '\n⚠️ ' + notes.join('\n⚠️ ') : '') +
        '\nNext: ' + (after ? 'check the patient\'s name when the page reloads. ' : '') +
        (openBlood ? 'Opening the blood consent: there, Share → Fill consent.' : (after ? 'Then at' : 'At') + ' the bedside, tap who signs on ' + (form === 'surgical' ? 'the form (no blood consent).' : 'each form.')));
    }

    // ---------- 3. already filled → hand the signer between the tabs; offer the nurse buttons
    if (after) return reload(function () {}, after, 'Loading the patient.');
    nurseButtons();
    var radios = { patient: 'patientSign', guardian: 'GuardianSign', relative: 'RelativeSign' };
    var pageSigner = null;
    Object.keys(radios).forEach(function (k) { if ($(radios[k]) && $(radios[k]).checked) pageSigner = k; });
    var signer = mem && mem.signer && mrnOf(mem.signer.mrn) === mrnOf(val('MRN')) ? mem.signer : null;
    var describe = function (s) { return cap(s.type) + (s.type !== 'patient' && s.name ? ' — ' + s.name : '') + (s.relation ? ' (' + s.relation + ')' : ''); };

    if (!pageSigner) {
      if (signer && signer.form !== form) {
        // The site clears the signer's name when a signer radio is tapped, so the user taps it here
        // first, then Fill puts the name and relation in (branch below).
        return done('👉 ' + patient + '\nNext: tap ' + cap(signer.type) + ' on this form' +
          (signer.type === 'patient' ? ' (the name fills itself).' : ', then Fill again to add ' + describe(signer).replace(/^\w+ — /, '') + '.'));
      }
      return done('✅ ' + patient + ' — already filled.\nNext: tap who signs.' +
        (mine(staff.nurse).length ? ' Different nurse? Tap her name in the yellow box.' : ''));
    }
    var pageRel = pageSigner === 'relative' ? val('RelativeRelation') : '';
    if (signer && signer.form !== form && signer.type === pageSigner) {
      if (pageSigner === 'relative' && signer.relation) setv('RelativeRelation', signer.relation);
      if (pageSigner !== 'patient' && signer.name) setv('nameofSing', signer.name);
      return done('✅ ' + patient + ' — signer copied: ' + describe(signer) + '.\nNext: the signature.');
    }
    mem = mem || { mrn: mrnOf(val('MRN')) };
    mem.signer = { form: form, mrn: mrnOf(val('MRN')), type: pageSigner, name: val('nameofSing'), relation: pageRel };
    save(mem);
    var other = form === 'surgical' ? 'blood' : 'surgical';
    return done('✅ ' + patient + ' — signer saved: ' + describe(mem.signer) + '.\nNext: on the ' + other + ' tab, tap ' + cap(pageSigner) + (pageSigner === 'patient' ? ' (nothing else needed).' : ', then Fill there to add the name' + (pageSigner === 'relative' ? ' and relation.' : '.')) +
      (mine(staff.nurse).length ? '\nDifferent nurse? Tap her name in the yellow box.' : ''));
  } catch (err) {
    return done('⚠️ Filler crashed: ' + (err && err.message));
  }
})();
