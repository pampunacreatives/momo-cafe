/* Momo Café · eigenaarsdashboard (/admin)
 * Same screens as the approved Claude Design prototype, backed by Momo's own Supabase project.
 * Reads go through row-level security (owner only). Every change is a checked database
 * function that rejects stale edits ('version_conflict'), so two devices never overwrite each other.
 * Dates and times use the Amsterdam service day: 00:00–04:59 belongs to the evening before.
 */
(function () {
'use strict';
var CFG = window.MOMO_ADMIN || {};
var ADMIN_URL = CFG.ADMIN_URL || (location.origin + location.pathname);
var DAYS = ['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'], DS = ['zo','ma','di','wo','do','vr','za'];
var MON = ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
var SLOTS = ['17:00','17:30','18:00','18:30','19:00','19:30','20:00','20:30','21:00','21:30','22:00','22:30','23:00','23:30','00:00','00:30'];
var IMG = { 'matcha-original': 'p-m-original', 'matcha-strawberry': 'p-m-strawberry', 'matcha-mango': 'p-m-mango', 'matcha-vanilla': 'p-m-vanilla', 'matcha-white-chocolate': 'p-m-whitechoc', 'matcha-banaan': 'p-m-banaan',
  'cookie-lotus': 'p-c-lotus', 'cookie-birthday': 'p-c-birthday', 'cookie-kinder': 'p-c-kinder', 'cookie-redvelvet': 'p-c-redvelvet', 'cookie-kokos': 'p-c-kokos', 'cookie-oreo': 'p-c-oreo', 'special-chai': 'p-chai', 'special-mojito': 'p-mojito' };

// ---------- Amsterdam service-day helpers (shared by the list, preparation and insights) ----------
var AMS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function amsWall(ts){ var p = {}; AMS.formatToParts(new Date(ts)).forEach(function(x){ p[x.type] = x.value; }); return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute }; }
function pad(n){ return String(n).padStart(2, '0'); }
function svcDay(ts){ var w = amsWall(ts), u = new Date(Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi) - 5 * 3600e3); return u.getUTCFullYear() + '-' + pad(u.getUTCMonth() + 1) + '-' + pad(u.getUTCDate()); }
function svcMin(ts){ var w = amsWall(ts), m = w.h * 60 + w.mi; return w.h < 5 ? m + 1440 : m; }
function P(s){ var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
function I(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function add(s, n){ var d = P(s); d.setDate(d.getDate() + n); return I(d); }
function dd(a, b){ return Math.round((P(b) - P(a)) / 864e5); }
function wd(s){ return P(s).getDay(); }
function monday(s){ return add(s, -((wd(s) + 6) % 7)); }
function sm(t){ var p = t.split(':'), h = +p[0]; return (h < 5 ? h + 24 : h) * 60 + +p[1]; }
function hm(m){ m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
function ck5(o){ return o.created.day + String(o.created.min).padStart(5, '0'); }
function eur(n){ var s = (Math.round(n * 100) / 100).toFixed(2).split('.'); return '€ ' + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1]; }
var TODAY = svcDay(Date.now()), NOWM = svcMin(Date.now());
function tickNow(){ TODAY = svcDay(Date.now()); NOWM = svcMin(Date.now()); }
function dLong(s){ if (s === TODAY) return 'vandaag'; if (s === add(TODAY, 1)) return 'morgen'; if (s === add(TODAY, -1)) return 'gisteren'; var d = P(s); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
function dShort(s){ var d = P(s); return DS[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()].slice(0, 3); }
function cap1(s){ return s.charAt(0).toUpperCase() + s.slice(1); }
function night(t){ return !!t && +t.split(':')[0] < 5; }
function nightOf(s){ var d = wd(s); return 'nacht van ' + DAYS[d] + ' op ' + DAYS[(d + 1) % 7]; }
function lastOfMonth(s){ var d = P(s); return I(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); }
function waLink(phone){ var d = String(phone || '').replace(/\D/g, ''); if (d.indexOf('00') === 0) d = d.slice(2); else if (d.charAt(0) === '0') d = '31' + d.slice(1); return 'https://wa.me/' + d; }

var STL = { nieuw: 'Wacht op WhatsApp', bevestigd: 'Bevestigd', voorbereiding: 'In voorbereiding', klaar: 'Klaar voor afhalen', afgerond: 'Afgehaald', verzonden: 'Verzonden', geweigerd: 'Geweigerd', geannuleerd: 'Geannuleerd', verlopen: 'Verlopen' };
var MAILT = { eigenaar_nieuw: ['Aan jou: Nieuwe bestelaanvraag', 'Zodra een aanvraag is opgeslagen'], klant_bevestigd: ['Aan klant: Bestelling bevestigd', 'Als jij op Bevestigen tikt'], klant_geweigerd: ['Aan klant: Bestelling niet mogelijk', 'Als je een aanvraag weigert'], klant_geannuleerd: ['Aan klant: Bestelling geannuleerd', 'Als je een bevestigde bestelling annuleert'], klant_verplaatst: ['Aan klant: Nieuwe afhaaltijd', 'Als je een bestelling verplaatst'], klant_verzonden: ['Aan klant: Je box is onderweg', 'Als je een box op Verzonden zet'] };
var ERR = {
  version_conflict: 'Deze bestelling is net op een ander apparaat aangepast. Je ziet nu de nieuwste versie.',
  invalid_transition: 'Deze stap kan niet meer vanuit de huidige status.', not_owner: 'Dit account heeft geen toegang tot het Momo-dashboard.',
  not_found: 'Niet gevonden. Misschien is het net verwijderd.', email_disabled: 'E-mail staat uit: er wordt niets verstuurd.', email_not_configured: 'E-mail kan pas aan als er een geverifieerde afzender is.',
  closed_day: 'Op die dag is Momo gesloten.', closed_date: 'Die datum is gesloten.', invalid_time: 'Kies een geldige afhaaltijd.', slot_too_soon: 'Die tijd is al voorbij.', invalid_date: 'Kies een geldige datum.'
};
function errText(e){ var m = (e && (e.message || e.code)) || ''; var k = (m.match(/[a-z_]{5,}/) || [''])[0]; return ERR[k] || ERR[m] || 'Er ging iets mis. Controleer je verbinding en probeer het opnieuw.'; }

class Component extends DCLogic {
  constructor(props){
    super(props);
    this.timers = []; this.loading = false;
    var h = location.hash || '';
    this.authFlow = /type=(recovery|invite)/.test(h) ? 'newpw' : (/error_description=/.test(h) ? 'linkerror' : '');
    var route = h.replace(/^#/, ''); if (/access_token|error_description|type=/.test(route)) route = '';
    var V = { overzicht: 'overzicht', bestellingen: 'orders', voorbereiding: 'prep', meer: 'meer', menu: 'menu', email: 'mail' };
    var openRef = (route.match(/^bestelling\/(M-\d+)$/) || [])[1] || null;
    this.state = { screen: 'boot', view: V[route] || (openRef ? 'orders' : 'overzicht'), ovTab: 'vandaag', range: 'week', metric: 'waarde', sel: -1, topBy: 'units', custom: { from: add(TODAY, -6), to: TODAY },
      orders: [], products: [], settings: null, closures: [], openId: null, openRef: openRef, sheet: null, toast: '', prepTab: 'pickup', showAll: false, fromMeer: false, drafts: {}, msgDraft: null, newDay: '',
      f: { q: '', status: 'open', kind: 'alle', date: 'alle', ids: null, idsLabel: '' }, loadError: '',
      lg: { email: '', pw: '', pw2: '', phase: 'idle', err: '', signedOut: false, info: this.authFlow === 'linkerror' ? 'Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.' : '' } };
  }
  componentDidMount(){
    var self = this;
    if (!window.supabase || !CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY){ this.setState({ screen: 'login', lg: Object.assign({}, this.state.lg, { err: 'Het dashboard kan Supabase niet bereiken. Probeer het later opnieuw.' }) }); return; }
    this.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    this.sb.auth.onAuthStateChange(function(ev){ if (ev === 'PASSWORD_RECOVERY'){ self.authFlow = 'newpw'; self.setState({ screen: 'login', lg: Object.assign({}, self.state.lg, { phase: 'newpw', err: '' }) }); } });
    this.boot();
    this.clock = setInterval(function(){ tickNow(); self.forceUpdate(); }, 60000);
    this.poll = setInterval(function(){ if (self.state.screen === 'app' && !document.hidden) self.reload(true); }, 45000);
    this.onVis = function(){ if (!document.hidden && self.state.screen === 'app') self.reload(true); };
    document.addEventListener('visibilitychange', this.onVis);
  }
  componentWillUnmount(){ this.timers.forEach(clearTimeout); clearTimeout(this.tt); clearInterval(this.clock); clearInterval(this.poll); document.removeEventListener('visibilitychange', this.onVis); if (this.chan) this.sb.removeChannel(this.chan); }
  componentDidUpdate(pp, ps){
    var s = this.state;
    if (ps && (ps.view !== s.view || ps.ovTab !== s.ovTab || ps.prepTab !== s.prepTab)){ var el = document.querySelector('.md .scroll'); if (el) el.scrollTop = 0; }
    if (s.screen === 'app'){
      var o = s.openId && this.byId && this.byId[s.openId];
      var hash = o ? '#bestelling/' + o.ref : '#' + ({ overzicht: 'overzicht', orders: 'bestellingen', prep: 'voorbereiding', meer: 'meer', menu: 'menu', mail: 'email' }[s.view] || 'overzicht');
      if (location.hash !== hash) history.replaceState(null, '', hash);
    }
  }
  async boot(){
    var r = await this.sb.auth.getSession(), session = r.data && r.data.session;
    if (this.authFlow === 'newpw' && session){ this.setState({ screen: 'login', lg: Object.assign({}, this.state.lg, { phase: 'newpw', email: session.user.email || '' }) }); return; }
    if (!session){ this.setState({ screen: 'login' }); return; }
    this.enter(session.user);
  }
  async enter(user){
    var r = await this.sb.rpc('is_owner');
    if (r.error || r.data !== true){
      await this.sb.auth.signOut({ scope: 'local' });
      this.setState({ screen: 'login', lg: Object.assign({}, this.state.lg, { phase: 'idle', pw: '', pw2: '', err: r.error ? errText(r.error) : 'Dit account heeft geen toegang tot het Momo-dashboard.' }) });
      return;
    }
    this.ownerMail = user.email || '';
    this.setState({ screen: 'app', lg: Object.assign({}, this.state.lg, { pw: '', pw2: '', phase: 'idle', err: '' }) });
    await this.reload();
    this.subscribe();
  }
  subscribe(){
    var self = this, t = null;
    if (this.chan) this.sb.removeChannel(this.chan);
    var bump = function(){ clearTimeout(t); t = setTimeout(function(){ self.reload(true); }, 600); };
    this.chan = this.sb.channel('momo-admin');
    ['orders', 'email_jobs', 'order_events', 'products', 'settings', 'closures'].forEach(function(tb){ self.chan.on('postgres_changes', { event: '*', schema: 'public', table: tb }, bump); });
    this.chan.subscribe();
  }
  async all(table, order, asc){
    var out = [], from = 0, size = 1000;
    for (;;){
      var q = this.sb.from(table).select('*');
      if (order) q = q.order(order, { ascending: asc !== false });
      var r = await q.range(from, from + size - 1);
      if (r.error) throw r.error;
      out = out.concat(r.data); if (r.data.length < size) return out; from += size;
    }
  }
  async reload(quiet){
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    try {
      var res = await Promise.all([this.all('orders', 'created_at', false), this.all('order_items', 'id'), this.all('order_events', 'at'), this.all('email_jobs', 'created_at'),
        this.all('products', 'sort'), this.all('extras'), this.sb.from('settings').select('*').single(), this.all('closures', 'day')]);
      if (res[6].error) throw res[6].error;
      var prodName = {}; res[4].forEach(function(p){ prodName[p.code] = p.name; });
      var exName = {}; res[5].forEach(function(e){ exName[e.code] = e.name; });
      var by = function(L, k){ var m = {}; L.forEach(function(x){ (m[x[k]] = m[x[k]] || []).push(x); }); return m; };
      var items = by(res[1], 'order_id'), evs = by(res[2], 'order_id'), jobs = by(res[3], 'order_id');
      var orders = res[0].map(function(r){ return mapOrder(r, items[r.id] || [], evs[r.id] || [], jobs[r.id] || [], prodName, exName); });
      this.setState({ orders: orders, products: res[4], settings: res[6].data, closures: res[7], loadError: '' });
      if (this.state.openRef){ var hit = orders.filter(function(o){ return o.ref === this.state.openRef; }, this)[0]; this.setState({ openRef: null, openId: hit ? hit.id : null, view: 'orders' }); }
    } catch (e) {
      if (!quiet) this.say(errText(e));
      this.setState({ loadError: 'Kon de nieuwste gegevens niet laden. We proberen het zo opnieuw.' });
    } finally { this.loading = false; if (this.again){ this.again = false; this.reload(true); } }
  }
  later(fn, ms){ this.timers.push(setTimeout(fn, ms)); }
  say(msg){ var self = this; clearTimeout(this.tt); this.setState({ toast: msg }); this.tt = setTimeout(function(){ self.setState({ toast: '' }); }, 3200); }
  find(id){ return this.state.orders.filter(function(o){ return o.id === id; })[0]; }
  async call(fn, args, okMsg){
    if (this.busy) return false;
    this.busy = true;
    try {
      var r = await this.sb.rpc(fn, args);
      if (r.error) throw r.error;
      if (okMsg) this.say(okMsg);
      return true;
    } catch (e) { this.say(errText(e)); return false; }
    finally { this.busy = false; await this.reload(true); }
  }
  setStatus(id, to, extra){ var o = this.find(id); if (!o) return; var msg = { bevestigd: o.ref + ' bevestigd', voorbereiding: o.ref + (o.kind === 'verzenden' ? ' · inpakken' : ' · in voorbereiding'), klaar: o.ref + ' · klaar voor afhalen', afgerond: o.ref + ' afgerond', verzonden: o.ref + ' verzonden', geweigerd: o.ref + ' geweigerd', geannuleerd: o.ref + ' geannuleerd' }[to];
    var mailOn = this.emailOn() && ['bevestigd', 'geweigerd', 'geannuleerd', 'verzonden'].indexOf(to) >= 0;
    return this.call('set_order_status', Object.assign({ p_order: id, p_expected_version: o.version, p_to: to }, extra || {}), msg + (mailOn ? ' · mail in wachtrij' : '')); }
  emailOn(){ var s = this.state.settings; return !!(s && s.email_enabled && s.email_from_address); }
  openPreset(p){ var f = { q: '', status: 'open', kind: 'alle', date: 'alle', ids: null, idsLabel: '' };
    if (p === 'nieuw') f.status = 'nieuw'; if (p === 'komend'){ f.status = 'komend'; f.date = 'vandaag'; } if (p === 'klaar') f.status = 'klaar'; if (p === 'pack'){ f.status = 'tepakken'; f.kind = 'verzenden'; } if (p === 'mislukt') f.status = 'mailfout';
    this.setState({ view: 'orders', f: f, openId: null, sheet: null, showAll: false }); }
  openInsightList(range){ var st = Object.assign({}, this.state, { range: range }); var I2 = this.insights(st); this.setState({ range: range, view: 'orders', openId: null, sheet: null, showAll: false, f: { q: '', status: 'alle', kind: 'alle', date: 'alle', ids: I2.doneIds, idsLabel: 'Uit Inzichten: afgeronde bestellingen · ' + I2.periodText } }); }
  ov(o){
    var self = this, pick = o.kind === 'afhalen';
    var sum = o.lines.map(function(l){ return l.qty + '× ' + l.name.replace(' Matcha', '').replace(' cookie', '').replace('Mix & Match Box', 'Box'); }).join(', ');
    return { id: o.id, ref: o.ref, name: o.name, first: o.name.split(' ')[0], kind: o.kind, kindLabel: pick ? 'Afhalen' : 'Verzenden', summary: sum,
      timeTxt: pick ? o.time : 'Post', dayTxt: pick ? dShort(o.date) : dShort(o.created.day), total: eur(o.total), badge: o.status === 'voorbereiding' && !pick ? 'Inpakken' : STL[o.status],
      badgeCls: 'badge b-' + o.status, open: function(){ self.setState({ openId: o.id, sheet: null }); },
      itemsLong: o.lines.map(function(l){ return l.qty + '× ' + l.name + (l.opts ? ' (' + l.opts + ')' : ''); }).join(pick ? '; ' : '\n') };
  }
  doneIn(o, a, b, cutDay, cutMin){ if (!o.done || (o.status !== 'afgerond' && o.status !== 'verzonden')) return false; var d = o.done.day; if (d < a || d > b) return false; if (cutDay && (d > cutDay || (d === cutDay && o.done.min > cutMin))) return false; return true; }
  insights(st){
    var s = st || this.state, self = this, R = s.range, a, b, pa, pb, cut = null, pcut = null, label, cmpName, prevName, buckets = [], off, NT = hm(NOWM);
    var isDone = function(o){ return o.done && (o.status === 'afgerond' || o.status === 'verzonden'); };
    if (R === 'vandaag'){ a = b = TODAY; pa = pb = add(TODAY, -7); cut = [TODAY, NOWM]; pcut = [pa, NOWM]; label = 'Vandaag, ' + DAYS[wd(TODAY)] + ' ' + P(TODAY).getDate() + ' ' + MON[P(TODAY).getMonth()]; cmpName = 'vorige ' + DAYS[wd(TODAY)] + ' tot ' + NT; prevName = 'Vorige ' + DAYS[wd(TODAY)]; off = -7;
      buckets.push({ label: 'Overdag', test: function(o, f){ return o.done.day === add(TODAY, f) && o.done.min < 1020; } });
      for (var h = 17; h <= 24; h++) buckets.push({ label: hm(h * 60).slice(0, 2) + ' uur', test: (function(h){ return function(o, f){ return o.done.day === add(TODAY, f) && o.done.min >= h * 60 && o.done.min < h * 60 + 60; }; })(h) }); }
    else if (R === 'week'){ a = monday(TODAY); b = add(a, 6); pa = add(a, -7); pb = add(b, -7); cut = [TODAY, NOWM]; pcut = [add(TODAY, -7), NOWM]; label = 'Deze week, ' + dShort(a) + ' – ' + dShort(b); cmpName = 'vorige week tot ' + DS[wd(TODAY)] + ' ' + NT; prevName = 'Vorige week'; off = -7;
      for (var i = 0; i < 7; i++) buckets.push({ label: dShort(add(a, i)).split(' ').slice(0, 2).join(' '), test: (function(day){ return function(o, f){ return o.done.day === add(day, f); }; })(add(a, i)) }); }
    else if (R === 'maand'){ a = TODAY.slice(0, 8) + '01'; b = lastOfMonth(a); pa = add(a, -1).slice(0, 8) + '01'; pb = add(a, -1); var dom = +TODAY.slice(8), plen = +pb.slice(8); cut = [TODAY, NOWM]; pcut = [pa.slice(0, 8) + pad(Math.min(dom, plen)), NOWM];
      label = cap1(MON[P(a).getMonth()]) + ' tot nu'; cmpName = MON[P(pa).getMonth()] + ' tot ' + Math.min(dom, plen) + ' ' + MON[P(pa).getMonth()].slice(0, 3) + ' ' + NT; prevName = cap1(MON[P(pa).getMonth()]); off = 1;
      [[1,7],[8,14],[15,21],[22,28],[29,31]].forEach(function(r){ buckets.push({ label: r[0] + '–' + r[1], test: function(o, f){ var d = o.done.day, m = f ? pa.slice(0, 7) : a.slice(0, 7), n = +d.slice(8); return d.slice(0, 7) === m && n >= r[0] && n <= r[1]; } }); }); }
    else { a = s.custom.from <= s.custom.to ? s.custom.from : s.custom.to; b = s.custom.from <= s.custom.to ? s.custom.to : s.custom.from; var len = dd(a, b) + 1; pa = add(a, -len); pb = add(a, -1); if (b >= TODAY){ cut = [TODAY, NOWM]; pcut = [add(TODAY, -len), NOWM]; } label = dShort(a) + ' – ' + dShort(b); cmpName = 'de ' + len + ' dagen ervoor' + (cut ? ', tot hetzelfde moment' : ''); prevName = 'Periode ervoor'; off = 1;
      if (len <= 10) for (var j = 0; j < len; j++) buckets.push({ label: dShort(add(a, j)).split(' ').slice(0, 2).join(' '), test: (function(day, len){ return function(o, f){ return o.done.day === (f ? add(day, -len) : day); }; })(add(a, j), len) });
      else for (var k = 0; k < len; k += 7) buckets.push({ label: dShort(add(a, k)).slice(3) + '+', test: (function(x0, y0, len){ return function(o, f){ var d = o.done.day, x = f ? add(x0, -len) : x0, y = f ? add(y0, -len) : y0; return d >= x && d <= y; }; })(add(a, k), add(a, Math.min(k + 6, len - 1)), len) }); }
    var running = b >= TODAY;
    var cur = s.orders.filter(function(o){ return self.doneIn(o, a, b, cut && cut[0], cut && cut[1]); });
    var prev = s.orders.filter(function(o){ return self.doneIn(o, pa, pb, pcut && pcut[0], pcut && pcut[1]); });
    var sum = function(L){ return L.reduce(function(x, o){ return x + o.total; }, 0); };
    var v = sum(cur), pv = sum(prev), n = cur.length, avg = n ? v / n : 0, fees = cur.reduce(function(x, o){ return x + o.fee; }, 0);
    var change, changeColor = '#6E4E40';
    if (pv === 0 && v === 0) change = 'Geen verschil';
    else if (pv === 0) change = 'Nieuw';
    else { var pct = Math.round((v - pv) / pv * 100); change = (pct > 0 ? '+' : '') + pct + '%'; changeColor = pct >= 0 ? '#3A4A12' : '#A3373C'; }
    var listGo = function(){ self.openInsightList(R); };
    var heads = [
      { v: eur(v), label: 'Afgeronde bestelwaarde', sub: 'waarvan ' + eur(fees) + ' verzendkosten', subColor: '#6E4E40', go: listGo },
      { v: String(n), label: 'Afgeronde bestellingen', sub: prev.length + ' in ' + prevName.toLowerCase(), subColor: '#6E4E40', go: listGo },
      { v: eur(avg), label: 'Gemiddelde bestelwaarde', sub: prev.length ? eur(pv / prev.length) + ' in ' + prevName.toLowerCase() : 'geen vergelijking', subColor: '#6E4E40', go: listGo },
      { v: change, label: 'Verschil in bestelwaarde', sub: pv === 0 ? (v === 0 ? 'beide periodes € 0' : 'vorige periode € 0, dus geen percentage') : 't.o.v. ' + eur(pv) + ', ' + cmpName, subColor: changeColor, go: listGo }
    ];
    var met = s.metric;
    var rowsRaw = buckets.map(function(bk){ var c = cur.filter(function(o){ return bk.test(o, 0); }), p = s.orders.filter(function(o){ return isDone(o) && bk.test(o, off); }); return { label: bk.label, c: c, cv: met === 'waarde' ? sum(c) : c.length, pv: met === 'waarde' ? sum(p) : p.length }; });
    var mx = Math.max(1, Math.max.apply(null, rowsRaw.map(function(r){ return Math.max(r.cv, r.pv); })));
    var fmt = function(x){ return met === 'waarde' ? eur(x) : String(x); };
    var sel = s.sel >= 0 && s.sel < rowsRaw.length ? s.sel : -1;
    var rows = rowsRaw.map(function(r, i){ return { label: r.label, w: Math.round(r.cv / mx * 100) + '%', pw: Math.round(r.pv / mx * 100) + '%', v: fmt(r.cv), cls: 'hb' + (i === sel ? ' sel' : ''), aria: r.label + ': ' + fmt(r.cv) + ', ' + prevName.toLowerCase() + ' ' + fmt(r.pv), pick: function(){ self.setState({ sel: i }); } }; });
    var readout = sel >= 0 ? rowsRaw[sel].label + ': ' + eur(sum(rowsRaw[sel].c)) + ' · ' + rowsRaw[sel].c.length + ' afgeronde bestellingen (' + prevName.toLowerCase() + ': ' + fmt(rowsRaw[sel].pv) + ')' : 'Tik op een rij voor de exacte cijfers.';
    var selIds = sel >= 0 ? rowsRaw[sel].c.map(function(o){ return o.id; }) : [];
    var prod = {}, cats = { matcha: 0, cookie: 0, special: 0, box: 0 }, catTotal = 0;
    cur.forEach(function(o){ o.lines.forEach(function(l){ var key = l.key; prod[key] = prod[key] || { name: l.cat === 'box' ? 'Mix & Match Box · ' + l.size : l.name, u: 0, v: 0 }; prod[key].u += l.qty; prod[key].v += l.qty * l.unit; cats[l.cat] += l.qty * l.unit; catTotal += l.qty * l.unit; }); });
    var plist = Object.keys(prod).map(function(x){ return prod[x]; }).sort(function(x, y){ return s.topBy === 'units' ? y.u - x.u || y.v - x.v : y.v - x.v; }).slice(0, 5);
    var pmax = plist.length ? (s.topBy === 'units' ? plist[0].u : plist[0].v) : 1;
    var top = plist.map(function(p){ var x = s.topBy === 'units' ? p.u : p.v; return { name: p.name, v: s.topBy === 'units' ? p.u + ' st. · ' + eur(p.v) : eur(p.v) + ' · ' + p.u + ' st.', w: Math.round(x / pmax * 100) + '%' }; });
    if (!top.length) top = [{ name: 'Nog niets verkocht in deze periode', v: '', w: '0%' }];
    var CN = { matcha: 'Matcha', cookie: 'Losse cookies', special: 'Specials', box: 'Cookieboxen' };
    var catRows = ['matcha','cookie','special','box'].map(function(x){ return { name: CN[x], v: eur(cats[x]), share: catTotal ? Math.round(cats[x] / catTotal * 100) + '%' : '0%' }; });
    var pk = cur.filter(function(o){ return o.kind === 'afhalen'; }), sh = cur.filter(function(o){ return o.kind === 'verzenden'; }), smax = Math.max(1, sum(pk), sum(sh));
    var listIds = function(L, lab){ var ids = L.map(function(o){ return o.id; }); return function(){ self.setState({ view: 'orders', openId: null, sheet: null, showAll: false, f: { q: '', status: 'alle', kind: 'alle', date: 'alle', ids: ids, idsLabel: lab } }); }; };
    var split = [['Afhalen', pk, '#49291D'], ['Verzenden', sh, '#B8562F']].map(function(x){ return { name: x[0], n: x[1].length + '×', v: eur(sum(x[1])), w: Math.round(sum(x[1]) / smax * 100) + '%', color: x[2], go: listIds(x[1], x[0] + ' · afgerond · ' + label) }; });
    var dayV = { 4: 0, 5: 0, 6: 0, 0: 0 }; pk.forEach(function(o){ var k2 = wd(o.date); if (k2 in dayV) dayV[k2] += o.total; }); var dmax = Math.max(1, dayV[4], dayV[5], dayV[6], dayV[0]);
    var days = [[4,'do'],[5,'vr'],[6,'za'],[0,'zo']].map(function(x){ return { name: x[1], v: eur(dayV[x[0]]), w: Math.round(dayV[x[0]] / dmax * 100) + '%' }; });
    var slotN = {}; pk.forEach(function(o){ slotN[o.time] = (slotN[o.time] || 0) + 1; });
    var sl = Object.keys(slotN).sort(function(x, y){ return slotN[y] - slotN[x] || sm(x) - sm(y); }).slice(0, 5), slmax = sl.length ? slotN[sl[0]] : 1;
    var slots = sl.map(function(t){ return { name: t, v: slotN[t] + '×', w: Math.round(slotN[t] / slmax * 100) + '%' }; });
    if (!slots.length) slots = [{ name: '—', v: '0', w: '0%' }];
    var endF = b < TODAY ? b : TODAY;
    var req = s.orders.filter(function(o){ return o.created.day >= a && o.created.day <= endF; });
    var conf = req.filter(function(o){ return o.confirmed; }), comp = req.filter(isDone);
    var openReq = req.filter(function(o){ return ['nieuw','bevestigd','voorbereiding','klaar'].indexOf(o.status) >= 0; });
    var fmax = Math.max(1, req.length);
    var funnel = [['Aanvragen', req, '#B8562F', ''], ['Bevestigd', conf, '#49291D', req.length ? Math.round(conf.length / req.length * 100) + '%' : ''], ['Afgerond', comp, '#5E7128', conf.length ? Math.round(comp.length / conf.length * 100) + '%' : '']].map(function(x){ return { name: x[0], n: x[1].length, pct: x[3], w: Math.round(x[1].length / fmax * 100) + '%', color: x[2], go: listIds(x[1], x[0] + ' · aangevraagd in ' + label) }; });
    var lost = [['Geweigerd','geweigerd'],['Geannuleerd','geannuleerd'],['Verlopen','verlopen']].map(function(x){ var L = req.filter(function(o){ return o.status === x[1]; }); return { name: x[0], n: L.length, go: listIds(L, x[0] + ' · aangevraagd in ' + label) }; }).concat([{ name: 'Nog open', n: openReq.length, go: listIds(openReq, 'Nog open · aangevraagd in ' + label) }]);
    return { periodText: label, cmpText: 'vergeleken met ' + cmpName, prevName: prevName, heads: heads, rows: rows, readout: readout, hasReadLink: selIds.length > 0,
      readGo: listIds(sel >= 0 ? rowsRaw[sel].c : [], (sel >= 0 ? rowsRaw[sel].label : '') + ' · afgerond'),
      top: top, cats: catRows, fees: eur(fees), split: split, days: days, slots: slots, funnel: funnel, lost: lost,
      funnelNote: running ? 'Periode loopt nog: ' + openReq.length + ' aanvragen zijn nog niet afgerond.' : 'Periode is afgesloten.',
      empty: n === 0, emptyWhy: '', doneIds: cur.map(function(o){ return o.id; }), totals: { value: v, count: n, fees: fees } };
  }
  mailFor(o, type){
    var s = this.state.settings || {}, first = o.name.split(' ')[0], items = o.lines.map(function(l){ return l.qty + '× ' + l.name + (l.opts ? ' (' + l.opts + ')' : '') + ' — ' + eur(l.qty * l.unit); }).join('\n');
    var when = o.kind === 'afhalen' ? cap1(DAYS[wd(o.date)]) + ' ' + P(o.date).getDate() + ' ' + MON[P(o.date).getMonth()] + ' om ' + o.time + (night(o.time) ? ' (' + nightOf(o.date) + ')' : '') : '';
    var totals = 'Producten: ' + eur(o.sub) + (o.fee ? '\nVerzendkosten: ' + eur(o.fee) : '') + '\nTotaal: ' + eur(o.total);
    var foot = '\n\nVragen? Antwoord op deze mail of stuur ons een WhatsAppje: 06 83 52 03 26.\n\nGroetjes,\nMomo Café';
    var M = { from: (s.email_from_name || 'Momo Café') + ' <' + (s.email_from_address || 'nog geen geverifieerde afzender') + '>', replyTo: s.email_reply_to || '', to: o.email };
    if (type === 'eigenaar_nieuw') return Object.assign(M, { replyTo: '(geen)', to: s.owner_alert_email || '', subject: 'Nieuwe bestelaanvraag · wacht op WhatsApp · ' + o.ref, body: 'Er is een nieuwe aanvraag opgeslagen. Het is pas een bestelling als het WhatsApp-bericht met ' + o.ref + ' binnen is.\n\nReferentie: ' + o.ref + '\nSoort: ' + (o.kind === 'afhalen' ? 'Afhalen in Made' : 'Verzenden per post') + (when ? '\nGevraagde afhaaltijd: ' + when : '') + '\n\nOpen de aanvraag (inloggen vereist):\n' + ADMIN_URL + '#bestelling/' + o.ref });
    if (type === 'klant_bevestigd') return Object.assign(M, { subject: 'Je bestelling ' + o.ref + ' is bevestigd', body: 'Hoi ' + first + ',\n\nBedankt voor je bestelling! We hebben ' + o.ref + ' bevestigd.\n\n' + items + '\n\n' + totals + '\n\n' + (o.kind === 'afhalen' ? 'Afhalen: ' + when + '\nHet exacte afhaaladres in Made sturen we je via WhatsApp.\nNoem bij het afhalen je bestelnummer ' + o.ref + '.' : 'We versturen je box naar:\n' + o.addr + '\nZodra hij onderweg is, krijg je een mail met de track & trace.') + (o.notes ? '\n\nJouw opmerking: ' + o.notes : '') + foot });
    if (type === 'klant_geweigerd') return Object.assign(M, { subject: 'Je bestelling ' + o.ref + ' kunnen we helaas niet maken', body: 'Hoi ' + first + ',\n\nHelaas kunnen we je aanvraag ' + o.ref + ' niet aannemen. ' + (o.reason || '') + '\n\nJe hoeft niets te betalen. Wil je iets anders bestellen? Dat kan altijd via de website.' + foot });
    if (type === 'klant_geannuleerd') return Object.assign(M, { subject: 'Je bestelling ' + o.ref + ' is geannuleerd', body: 'Hoi ' + first + ',\n\nJe bestelling ' + o.ref + ' is geannuleerd. ' + (o.reason || '') + '\n\n' + items + foot });
    if (type === 'klant_verplaatst') return Object.assign(M, { subject: 'Nieuwe afhaaltijd voor ' + o.ref, body: 'Hoi ' + first + ',\n\nZoals afgesproken hebben we je afhaaltijd aangepast.\n\nNieuwe afhaaltijd: ' + when + foot });
    return Object.assign(M, { subject: 'Je cookiebox ' + o.ref + ' is onderweg', body: 'Hoi ' + first + ',\n\nJe Mix & Match Box is verzonden naar:\n' + o.addr + (o.tracking ? '\n\nTrack & trace: ' + o.tracking : '') + '\n\n' + items + '\n\n' + totals + foot });
  }
  renderVals(){
    var self = this, s = this.state, f = s.f, O = s.orders, set = s.settings || { slot_capacity: 5 }, cap = set.slot_capacity;
    var byId = {}; O.forEach(function(o){ byId[o.id] = o; }); this.byId = byId;
    var emailOn = this.emailOn();
    var nNew = O.filter(function(o){ return o.status === 'nieuw'; }).length;
    var failed = O.filter(function(o){ return o.mails.some(function(m){ return m.status === 'mislukt'; }); });
    var goV = function(v){ return function(){ self.setState({ view: v, openId: null, sheet: null, fromMeer: false }); }; };
    var NAVD = [['overzicht','Overzicht'],['orders','Bestellingen'],['prep','Voorbereiding'],['menu','Menu en beschikbaarheid'],['mail','E-mail en aanvragen']];
    var nav = NAVD.map(function(n){ var on = s.view === n[0], c = n[0] === 'orders' ? nNew : n[0] === 'mail' ? failed.length : 0; return { label: n[1], cls: 'nav-b' + (on ? ' on' : ''), cur: on ? 'page' : null, go: goV(n[0]), hasCnt: c > 0, cnt: c, cntLabel: n[0] === 'orders' ? c + ' aanvragen wachten op WhatsApp' : c + ' mislukte e-mail' }; });
    var tab = function(id, views, cnt, lab){ var on = views.indexOf(s.view) >= 0; return { cls: on ? 'on' : '', cur: on ? 'page' : null, go: goV(id), hasCnt: cnt > 0, cnt: cnt, cntLabel: lab }; };
    var titles = { overzicht: 'Overzicht', orders: 'Bestellingen', prep: 'Voorbereiding', meer: 'Meer', menu: 'Menu', mail: 'E-mail' };
    var tonight = O.filter(function(o){ return o.kind === 'afhalen' && o.date === TODAY; });
    var active = function(o){ return ['bevestigd','voorbereiding','klaar'].indexOf(o.status) >= 0; };
    var upcoming = tonight.filter(function(o){ return o.status === 'bevestigd' || o.status === 'voorbereiding'; });
    var ready = O.filter(function(o){ return o.status === 'klaar'; });
    var toPack = O.filter(function(o){ return o.kind === 'verzenden' && (o.status === 'bevestigd' || o.status === 'voorbereiding'); });
    var flags = [];
    O.filter(function(o){ return o.status === 'nieuw'; }).forEach(function(o){ var wait = Math.round((Date.now() - o.createdAt) / 60000); if (wait > 60) flags.push({ dot: '#C2414A', title: o.ref + ' wacht al ' + Math.floor(wait / 60) + ' u ' + (wait % 60) + ' min op WhatsApp', text: o.name + ' · ' + (o.kind === 'afhalen' ? 'afhalen ' + dLong(o.date) + ' ' + o.time : 'verzenden'), go: function(){ self.setState({ openId: o.id }); } }); });
    var capN = {}; tonight.filter(function(o){ return ['bevestigd','voorbereiding','klaar','afgerond'].indexOf(o.status) >= 0; }).forEach(function(o){ capN[o.time] = (capN[o.time] || 0) + 1; });
    Object.keys(capN).filter(function(t){ return sm(t) >= NOWM && capN[t] >= cap - 1; }).sort(function(x, y){ return sm(x) - sm(y); }).forEach(function(t){ var full = capN[t] >= cap; flags.push({ dot: '#B8562F', title: t + (full ? ' is vol' : ' is bijna vol') + ' · ' + capN[t] + ' van ' + cap, text: full ? 'Klanten kunnen deze tijd niet meer kiezen' : 'Nog één plek voor nieuwe klanten', go: function(){ self.setState({ view: 'prep', prepTab: 'pickup', openId: null }); } }); });
    upcoming.filter(function(o){ return sm(o.time) - NOWM <= 30; }).forEach(function(o){ var left = sm(o.time) - NOWM; flags.push({ dot: '#B8562F', title: o.ref + (o.status === 'bevestigd' ? ' nog niet gestart' : ' nog in voorbereiding'), text: 'Afhalen om ' + o.time + (left >= 0 ? ', over ' + left + ' min' : ', ' + (-left) + ' min geleden') + ' · ' + o.name, go: function(){ self.setState({ openId: o.id }); } }); });
    failed.forEach(function(o){ flags.push({ dot: '#C2414A', title: 'E-mail mislukt bij ' + o.ref, text: 'Open de bestelling om het opnieuw te proberen', go: function(){ self.setState({ openId: o.id }); } }); });
    var tile = function(n, label, preset, dash){ return { n: n, label: label, cls: 'tile' + (dash ? ' dash' : ''), go: function(){ self.openPreset(preset); } }; };
    var tilesToday = [tile(nNew, 'Nieuwe aanvragen · wachten op WhatsApp', 'nieuw', true), tile(upcoming.length, 'Komende afhaalmomenten vanavond', 'komend'), tile(ready.length, 'Klaar voor afhalen', 'klaar'), tile(toPack.length, 'Cookieboxen te verzenden', 'pack')];
    var nextL = tonight.filter(active).sort(function(x, y){ return sm(x.time) - sm(y.time); }).slice(0, 3).map(function(o){ return self.ov(o); });
    var doneToday = O.filter(function(o){ return self.doneIn(o, TODAY, TODAY); }), running = O.filter(active), pend = O.filter(function(o){ return o.status === 'nieuw'; });
    var sumT = function(L){ return L.reduce(function(x, o){ return x + o.total; }, 0); };
    var idsList = function(L, lab){ return function(){ self.setState({ view: 'orders', openId: null, sheet: null, f: { q: '', status: 'alle', kind: 'alle', date: 'alle', ids: L.map(function(o){ return o.id; }), idsLabel: lab } }); }; };
    var ins = s.view === 'overzicht' && s.ovTab === 'inzichten' ? this.insights() : { heads: [], rows: [], top: [], cats: [], split: [], days: [], slots: [], funnel: [], lost: [] };
    var RG = [['vandaag','Vandaag'],['week','Deze week'],['maand','Deze maand'],['aangepast','Aangepast']];
    var tog = function(key, val){ var on = s[key] === val; return { cls: on ? 'on' : '', on: on ? 'true' : 'false', go: function(){ var p = {}; p[key] = val; self.setState(p); } }; };
    var q = f.q.trim().toLowerCase(), dg = q.replace(/\D/g, ''), wk = monday(TODAY);
    var ST = { open: function(o){ return o.status === 'nieuw' || active(o); }, nieuw: function(o){ return o.status === 'nieuw'; }, bevestigd: function(o){ return o.status === 'bevestigd'; }, voorbereiding: function(o){ return o.status === 'voorbereiding'; }, klaar: function(o){ return o.status === 'klaar'; },
      komend: function(o){ return o.kind === 'afhalen' && (o.status === 'bevestigd' || o.status === 'voorbereiding'); }, tepakken: function(o){ return o.kind === 'verzenden' && (o.status === 'bevestigd' || o.status === 'voorbereiding'); },
      afgerond: function(o){ return o.status === 'afgerond' || o.status === 'verzonden'; }, gestopt: function(o){ return ['geweigerd','geannuleerd','verlopen'].indexOf(o.status) >= 0; }, mailfout: function(o){ return o.mails.some(function(m){ return m.status === 'mislukt'; }); }, alle: function(){ return true; } };
    var dayOf = function(o){ return o.kind === 'afhalen' ? o.date : o.created.day; };
    var filtered = O.filter(function(o){
      if (f.ids && f.ids.indexOf(o.id) < 0) return false;
      if (q && (o.ref + ' ' + o.name + ' ' + o.email).toLowerCase().indexOf(q) < 0 && !(dg.length >= 3 && o.phone.replace(/\D/g, '').indexOf(dg) >= 0)) return false;
      if (!ST[f.status](o)) return false;
      if (f.kind !== 'alle' && o.kind !== f.kind) return false;
      var d = dayOf(o);
      if (f.date === 'vandaag' && d !== TODAY) return false; if (f.date === 'morgen' && d !== add(TODAY, 1)) return false; if (f.date === 'week' && (d < wk || d > add(wk, 6))) return false;
      return true;
    });
    var openish = ['open','komend','nieuw','klaar','tepakken','bevestigd','voorbereiding'].indexOf(f.status) >= 0;
    var key = function(o){ return dayOf(o) + String(o.time ? sm(o.time) : 0).padStart(5, '0'); };
    filtered.sort(function(x, y){ if (openish) return key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0; return ck5(x) < ck5(y) ? 1 : -1; });
    var LIM = s.showAll ? 2000 : 40;
    var setF = function(p){ return function(){ self.setState(function(st){ return { f: Object.assign({}, st.f, p), showAll: false }; }); }; };
    var SOPT = [['open','Open'],['nieuw','Wacht op WhatsApp'],['bevestigd','Bevestigd'],['voorbereiding','In voorbereiding'],['klaar','Klaar voor afhalen'],['tepakken','Te verzenden'],['afgerond','Afgerond'],['gestopt','Gestopt'],['mailfout','Mail mislukt'],['alle','Alles']];
    var nFilt = (f.status !== 'open' ? 1 : 0) + (f.kind !== 'alle' ? 1 : 0) + (f.date !== 'alle' ? 1 : 0);
    var fv = { q: f.q, setQ: function(e){ var val = e.target.value; self.setState(function(st){ return { f: Object.assign({}, st.f, { q: val }) }; }); },
      statuses: SOPT.map(function(x){ var on = f.status === x[0]; return { label: x[1], cls: 'chip' + (on ? ' on' : ''), on: on ? 'true' : 'false', pick: setF({ status: x[0] }) }; }),
      kinds: [['alle','Alles'],['afhalen','Afhalen'],['verzenden','Verzenden']].map(function(x){ var on = f.kind === x[0]; return { label: x[1], cls: on ? 'on' : '', on: on ? 'true' : 'false', pick: setF({ kind: x[0] }) }; }),
      dates: [['alle','Alle data'],['vandaag','Vandaag'],['morgen','Morgen'],['week','Deze week']].map(function(x){ var on = f.date === x[0]; return { label: x[1], cls: on ? 'on' : '', on: on ? 'true' : 'false', pick: setF({ date: x[0] }) }; }),
      countTxt: nFilt ? ' (' + nFilt + ')' : '', resultText: filtered.length === 1 ? '1 bestelling' : filtered.length + ' bestellingen',
      hasIds: !!f.ids, idsLabel: f.idsLabel, clearIds: setF({ ids: null, idsLabel: '' }),
      openSheet: function(){ self.setState({ sheet: { type: 'filters' } }); }, reset: function(){ self.setState({ f: { q: '', status: 'alle', kind: 'alle', date: 'alle', ids: null, idsLabel: '' } }); } };
    var conf = tonight.filter(function(o){ return o.status === 'bevestigd' || o.status === 'voorbereiding'; });
    var agg = { m: {}, c: {}, bc: {}, s: {} };
    conf.forEach(function(o){ o.lines.forEach(function(l){
      if (l.cat === 'matcha'){ var g = agg.m[l.flavor] = agg.m[l.flavor] || { n: 0, milk: {}, ex: {} }; g.n += l.qty; g.milk[l.milk] = (g.milk[l.milk] || 0) + l.qty; l.extras.forEach(function(e){ g.ex[e] = (g.ex[e] || 0) + l.qty; }); }
      if (l.cat === 'cookie') agg.c[l.flavor] = (agg.c[l.flavor] || 0) + l.qty;
      if (l.cat === 'special') agg.s[l.name] = (agg.s[l.name] || 0) + l.qty;
      if (l.cat === 'box') for (var x in l.picks) agg.bc[x] = (agg.bc[x] || 0) + l.picks[x] * l.qty; }); });
    var obj = function(x){ return Object.keys(x).map(function(k2){ return x[k2] + '× ' + k2.toLowerCase(); }).join(', '); };
    var simple = function(x){ return Object.keys(x).sort(function(p1, p2){ return x[p2] - x[p1]; }).map(function(k2){ return { qty: x[k2], name: k2, detail: '' }; }); };
    var groups = [
      { title: 'Matcha', rows: Object.keys(agg.m).sort(function(p1, p2){ return agg.m[p2].n - agg.m[p1].n; }).map(function(k2){ var g = agg.m[k2]; return { qty: g.n, name: k2, detail: obj(g.milk) + (Object.keys(g.ex).length ? ' · ' + obj(g.ex) : '') }; }) },
      { title: 'Losse cookies', rows: simple(agg.c) }, { title: 'Cookies voor boxen (afhalen)', rows: simple(agg.bc) }, { title: 'Specials', rows: simple(agg.s) } ].map(function(g){ g.empty = !g.rows.length; return g; });
    var slotMap = {}; tonight.filter(active).forEach(function(o){ (slotMap[o.time] = slotMap[o.time] || []).push(o); });
    var prepSlots = Object.keys(slotMap).sort(function(p1, p2){ return sm(p1) - sm(p2); }).map(function(t){ var L = slotMap[t]; return { time: t, note: (night(t) ? 'Hoort bij ' + DAYS[wd(TODAY)] + 'avond (' + nightOf(TODAY) + ') · ' : '') + L.length + ' van ' + cap + ' plekken', orders: L.map(function(o){ return self.ov(o); }) }; });
    var incoming = O.filter(function(o){ return o.status === 'nieuw' && o.kind === 'afhalen' && o.date === TODAY; }).map(function(o){ return self.ov(o); });
    var pack = toPack.slice().sort(function(x, y){ return ck5(x) < ck5(y) ? -1 : 1; }).map(function(o){ var v = self.ov(o); return Object.assign(v, { createdTxt: dLong(o.created.day) + ' ' + hm(o.created.min), cityTxt: o.city, hasNotes: !!o.notes, notes: o.notes,
      packLabel: o.status === 'bevestigd' ? 'Start inpakken' : 'Markeer als verzonden', packCls: o.status === 'bevestigd' ? 'btn pri' : 'btn ok',
      packGo: o.status === 'bevestigd' ? function(){ self.setStatus(o.id, 'voorbereiding'); } : function(){ self.setState({ sheet: { type: 'ship', id: o.id, tracking: '' } }); } }); });
    var oo = s.openId && byId[s.openId], od = {};
    if (oo){
      var v = this.ov(oo), pick = oo.kind === 'afhalen', flow = pick ? ['nieuw','bevestigd','voorbereiding','klaar','afgerond'] : ['nieuw','bevestigd','voorbereiding','verzonden'], ci = flow.indexOf(oo.status);
      var LBL = { nieuw: 'Nieuw', bevestigd: 'Bevestigd', voorbereiding: pick ? 'In voorbereiding' : 'Inpakken', klaar: 'Klaar voor afhalen', afgerond: 'Afgehaald', verzonden: 'Verzonden' };
      var prim = null, more = [];
      var sheet = function(p){ return function(){ self.setState({ sheet: p }); }; };
      var st = function(to){ return function(){ self.setState({ sheet: null }); self.setStatus(oo.id, to); }; };
      if (oo.status === 'nieuw'){ prim = ['Bevestigen', 'btn pri', st('bevestigd')]; more.push(['Weigeren', 'btn danger', sheet({ type: 'reason', mode: 'decline', id: oo.id, reason: 'Een product is uitverkocht.' })]); }
      if (oo.status === 'bevestigd') prim = [pick ? 'Start voorbereiding' : 'Start inpakken', 'btn pri', st('voorbereiding')];
      if (oo.status === 'voorbereiding'){ prim = pick ? ['Klaar voor afhalen', 'btn ok', st('klaar')] : ['Markeer als verzonden', 'btn ok', sheet({ type: 'ship', id: oo.id, tracking: '' })]; more.push(['← Terug naar bevestigd', 'btn', st('bevestigd')]); }
      if (oo.status === 'klaar'){ prim = ['Afgehaald · afronden', 'btn ok', st('afgerond')]; more.push(['← Terug naar in voorbereiding', 'btn', st('voorbereiding')]); }
      if (oo.status === 'verlopen') prim = ['Toch bevestigen', 'btn pri', st('bevestigd')];
      if (oo.status === 'geannuleerd') more.push(['Heropenen als bevestigd', 'btn', st('bevestigd')]);
      if (pick && ['bevestigd','voorbereiding','klaar'].indexOf(oo.status) >= 0) more.unshift(['Verplaatsen naar andere tijd', 'btn', sheet({ type: 'move', id: oo.id, day: oo.date, time: oo.time })]);
      if (['bevestigd','voorbereiding','klaar'].indexOf(oo.status) >= 0) more.push(['Bestelling annuleren', 'btn danger', sheet({ type: 'reason', mode: 'cancel', id: oo.id, reason: 'Je hebt de bestelling afgezegd.' })]);
      var wait = Math.max(0, Math.round((Date.now() - oo.createdAt) / 60000));
      var stopT = { geweigerd: 'Je hebt deze aanvraag geweigerd. ' + (oo.reason || ''), geannuleerd: 'Deze bestelling is geannuleerd en telt niet mee in de bestelwaarde. ' + (oo.reason || ''), verlopen: 'Er kwam geen WhatsApp-bericht. Komt het toch nog, dan kun je hem alsnog bevestigen.' };
      var draft = s.drafts[oo.id];
      od = Object.assign(v, {
        createdTxt: 'aangevraagd ' + dLong(oo.created.day) + ' ' + hm(oo.created.min),
        isNew: oo.status === 'nieuw', waitText: 'Opgeslagen ' + (wait >= 60 ? Math.floor(wait / 60) + ' u ' + (wait % 60) + ' min' : wait + ' min') + ' geleden.',
        isStopped: !!stopT[oo.status], stopText: stopT[oo.status] || '', showSteps: ci >= 0,
        steps: flow.map(function(k2, i){ return { n: i < ci ? '✓' : String(i + 1), label: LBL[k2], cls: 'step' + (i < ci ? ' done' : i === ci ? ' cur' : '') }; }),
        kindTitle: pick ? 'Afhalen in Made' : 'Verzenden per post',
        whereText: pick ? cap1(dLong(oo.date)) + ' om ' + oo.time : oo.addr,
        hasSub: (pick && night(oo.time)) || !!oo.tracking, whereSub: pick ? 'Hoort bij de afhaalavond van ' + DAYS[wd(oo.date)] + ' (' + nightOf(oo.date) + ')' : 'Track & trace: ' + oo.tracking,
        lines: oo.lines.map(function(l){ return { qty: l.qty, name: l.name, opts: l.opts || 'Geen opties', total: eur(l.qty * l.unit) }; }),
        sub: eur(oo.sub), hasFee: oo.fee > 0, fee: eur(oo.fee), hasNotes: !!oo.notes, notes: oo.notes,
        internal: draft != null ? draft : oo.internal,
        setInternal: function(e){ var val = e.target.value; self.setState(function(st2){ var d2 = Object.assign({}, st2.drafts); d2[oo.id] = val; return { drafts: d2 }; }); },
        saveInternal: async function(){ var val = self.state.drafts[oo.id]; if (val == null) return; var ok = await self.call('set_internal_note', { p_order: oo.id, p_expected_version: oo.version, p_note: val }, 'Notitie opgeslagen'); if (ok) self.setState(function(st2){ var d2 = Object.assign({}, st2.drafts); delete d2[oo.id]; return { drafts: d2 }; }); },
        phone: oo.phone, tel: 'tel:' + oo.phone.replace(/[^\d+]/g, ''), mailto: 'mailto:' + oo.email, email: oo.email, wa: waLink(oo.phone),
        mails: oo.mails.map(function(m){ var lab = { uitgeschakeld: 'Niet verstuurd', wachtrij: 'In wachtrij', bezig: 'In wachtrij', verzonden: 'Verzonden', afgeleverd: 'Verzonden', mislukt: 'Mislukt' }[m.status];
          var canSend = emailOn && (m.status === 'mislukt' || m.status === 'uitgeschakeld');
          return { label: MAILT[m.type][0], to: m.to, at: m.at, extra: m.status === 'mislukt' ? ' · ' + (m.err || 'onbekende fout') : m.status === 'uitgeschakeld' ? ' · e-mail stond uit' : m.status === 'afgeleverd' ? ' · afgeleverd' : '', status: lab, cls: 'badge m-' + ({ uitgeschakeld: 'uit', bezig: 'wachtrij', afgeleverd: 'verzonden' }[m.status] || m.status), failed: canSend, retryLabel: m.status === 'mislukt' ? 'Opnieuw proberen' : 'Toch versturen',
            view: function(){ self.setState({ sheet: { type: 'mail', id: oo.id, mail: m.type } }); }, retry: function(){ self.call('retry_email', { p_job: m.id }, 'Mail staat in de wachtrij'); } }; }),
        noMails: !oo.mails.length, mailNote: emailOn ? 'E-mailstatus staat los van de bestelling: een mislukte mail verandert niets aan de status.' : 'E-mail staat uit: er worden nog geen mails verstuurd. De bestelling werkt gewoon.',
        history: oo.history.map(function(h){ return { t: h[0], text: h[1] }; }),
        hasActions: !!prim || more.length > 0, hasPrimary: !!prim, primaryLabel: prim ? prim[0] : '', primaryCls: prim ? prim[1] : '', primaryGo: prim ? prim[2] : null,
        hasMore: more.length > 0, openMore: function(){ self.setState({ sheet: { type: 'more', id: oo.id } }); }, moreActions: more
      });
    }
    var S = s.sheet, sh = { title: '' }, mail = {};
    if (S){
      var so = S.id && byId[S.id];
      if (S.type === 'filters') sh = { title: 'Filters', isFilters: true };
      if (S.type === 'more' && od.moreActions) sh = { title: 'Meer acties · ' + so.ref, isMore: true, actions: od.moreActions.map(function(x){ return { label: x[0], cls: x[1], go: x[2] }; }) };
      if (S.type === 'reason' && so){ var dec = S.mode === 'decline'; sh = { title: (dec ? 'Aanvraag weigeren · ' : 'Annuleren · ') + so.ref, isReason: true, text: (dec ? 'De aanvraag gaat naar Geweigerd. Laat het de klant ook via WhatsApp weten.' : 'De bestelling telt daarna niet meer mee. Laat het de klant ook via WhatsApp weten.') + (emailOn ? ' De klant krijgt een mail.' : ''), reason: S.reason, reasons: dec ? ['Een product is uitverkocht.', 'Deze afhaaltijd is vol.', 'We zijn op die dag gesloten.'] : ['Je hebt de bestelling afgezegd.', 'Een product is uitverkocht.', 'De bestelling is niet opgehaald.'],
        confirmLabel: dec ? 'Weigeren' : 'Annuleren', setReason: function(e){ var val = e.target.value; self.setState({ sheet: Object.assign({}, S, { reason: val }) }); },
        confirm: function(){ self.setState({ sheet: null }); self.setStatus(so.id, dec ? 'geweigerd' : 'geannuleerd', { p_reason: S.reason }); } }; }
      if (S.type === 'move' && so){ var dOpts = []; for (var dI = 0, dX = TODAY; dOpts.length < 8 && dI < 21; dI++, dX = add(dX, 1)){ if ([4,5,6,0].indexOf(wd(dX)) >= 0 && !s.closures.some(function(c){ return c.day === dX; })) dOpts.push(dX); }
        if (dOpts.indexOf(S.day) < 0) dOpts.unshift(S.day);
        sh = { title: 'Verplaatsen · ' + so.ref, isMove: true, day: S.day, time: S.time, days: dOpts.map(function(d){ return { v: d, label: cap1(dLong(d)) }; }),
          times: SLOTS.filter(function(t){ return S.day !== TODAY || sm(t) >= NOWM || t === S.time; }).map(function(t){ var used = O.filter(function(o){ return o.kind === 'afhalen' && o.date === S.day && o.time === t && active(o); }).length; return { v: t, label: t + (used >= cap ? ' (vol)' : ' · ' + used + '/' + cap) }; }),
          setDay: function(e){ var val = e.target.value; self.setState({ sheet: Object.assign({}, S, { day: val }) }); }, setTime: function(e){ var val = e.target.value; self.setState({ sheet: Object.assign({}, S, { time: val }) }); },
          confirm: function(){ self.setState({ sheet: null }); self.call('reschedule_order', { p_order: so.id, p_expected_version: so.version, p_date: S.day, p_time: S.time }, so.ref + ' verplaatst naar ' + dLong(S.day) + ' ' + S.time); } }; }
      if (S.type === 'ship' && so) sh = { title: 'Verzonden · ' + so.ref, isShip: true, tracking: S.tracking, setTracking: function(e){ var val = e.target.value; self.setState({ sheet: Object.assign({}, S, { tracking: val }) }); }, confirm: function(){ self.setState({ sheet: null }); self.setStatus(so.id, 'verzonden', { p_tracking: S.tracking }); } };
      if (S.type === 'mail' && so){ sh = { title: MAILT[S.mail][0], isMail: true }; mail = this.mailFor(so, S.mail); }
    }
    var saveSet = function(p, msg){ return self.call('save_settings', { p_expected_version: set.version, p_data: p }, msg); };
    var sv = { pause: !!set.ordering_paused, msg: s.msgDraft != null ? s.msgDraft : (set.pause_message || ''), box: !!set.boxes_enabled, ship: !!set.shipping_enabled, cap: cap, newDay: s.newDay || add(TODAY, 1),
      togglePause: function(){ saveSet({ ordering_paused: !set.ordering_paused }, set.ordering_paused ? 'Bestellen staat weer open' : 'Bestellen gepauzeerd'); },
      setMsg: function(e){ self.setState({ msgDraft: e.target.value }); },
      saveMsg: async function(){ if (s.msgDraft == null) return; var ok = await saveSet({ pause_message: s.msgDraft }, 'Bericht opgeslagen'); if (ok) self.setState({ msgDraft: null }); },
      toggleBox: function(){ saveSet({ boxes_enabled: !set.boxes_enabled }, set.boxes_enabled ? 'Cookieboxen tijdelijk uit' : 'Cookieboxen weer aan'); },
      toggleShip: function(){ saveSet({ shipping_enabled: !set.shipping_enabled }, set.shipping_enabled ? 'Verzenden tijdelijk uit' : 'Verzenden weer aan'); },
      capUp: function(){ saveSet({ slot_capacity: Math.min(50, cap + 1) }, 'Capaciteit: ' + Math.min(50, cap + 1) + ' per half uur'); }, capDown: function(){ saveSet({ slot_capacity: Math.max(1, cap - 1) }, 'Capaciteit: ' + Math.max(1, cap - 1) + ' per half uur'); },
      setNewDay: function(e){ self.setState({ newDay: e.target.value }); },
      addClosure: function(){ var d = s.newDay || add(TODAY, 1); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; self.call('add_closure', { p_day: d, p_note: 'Gesloten' }, cap1(dLong(d)) + ' gesloten voor afhalen'); },
      closures: s.closures.filter(function(c){ return c.day >= TODAY; }).map(function(c){ var n = O.filter(function(o){ return o.kind === 'afhalen' && o.date === c.day && active(o); }).length; return { day: cap1(dLong(c.day)), note: c.note + ' · ' + n + ' bevestigde bestellingen', aria: dLong(c.day) + ' weer openen', remove: function(){ self.call('remove_closure', { p_day: c.day }, cap1(dLong(c.day)) + ' weer open'); } }; }) };
    var eff = { pause: set.ordering_paused ? 'Aan: de website toont je bericht en neemt geen nieuwe aanvragen aan. Open aanvragen en bevestigde bestellingen blijven staan.' : 'Uit: klanten kunnen bestellen.',
      box: set.boxes_enabled ? 'Aan: de Mix & Match Box is te bestellen.' : 'Uit: de website toont "Tijdelijk niet te bestellen" bij de box.',
      ship: set.shipping_enabled ? 'Aan: bij afrekenen kan de klant Per post kiezen (+ € 5,85).' : 'Uit: Per post is niet te kiezen, alleen afhalen.',
      cap: 'Een tijd met ' + cap + ' bevestigde bestellingen is vol: de klant kan hem niet meer kiezen. Aanvragen tellen nog niet mee en bevestigde bestellingen boven de grens blijven staan.' };
    var menuItems = s.products.map(function(p){ var so2 = !!p.sold_out; return { name: p.name + (p.category === 'matcha' ? ' matcha' : p.category === 'cookie' ? ' cookie' : ''), img: 'img/' + (IMG[p.code] || 'p-box') + '.webp', on: !so2, state: so2 ? 'Uitverkocht · niet te kiezen op de website' : 'Beschikbaar', color: so2 ? '#A3373C' : '#4E5E1C', aria: p.name + ' beschikbaar',
      toggle: function(){ self.call('set_product_sold_out', { p_code: p.code, p_sold_out: !so2 }, p.name + (so2 ? ' weer beschikbaar' : ' uitverkocht')); } }; });
    var mailTypes = Object.keys(MAILT).map(function(k2){ return { label: MAILT[k2][0], when: MAILT[k2][1], go: function(){ var ex = O.filter(function(o){ return k2 === 'klant_verzonden' ? o.kind === 'verzenden' : k2 === 'klant_verplaatst' ? o.kind === 'afhalen' : true; })[0]; if (!ex){ self.say('Nog geen bestelling om een voorbeeld van te tonen.'); return; } self.setState({ sheet: { type: 'mail', id: ex.id, mail: k2 } }); } }; });
    var mailCfg = { from: emailOn ? (set.email_from_name + ' <' + set.email_from_address + '>') : 'Nog geen geverifieerde afzender', replyTo: set.email_reply_to || '', alerts: set.owner_alert_email || '', state: emailOn ? 'Aan' : 'Uit', stateCls: 'badge ' + (emailOn ? 'm-verzonden' : 'm-uit'),
      stateText: emailOn ? 'Nieuwe gebeurtenissen worden automatisch gemaild.' : 'Er worden nog geen mails verstuurd. Bestellingen, aanvragen en het dashboard werken gewoon. Gaat e-mail later aan, dan worden alleen nieuwe gebeurtenissen gemaild; oude meldingen verstuur je alleen als je daar zelf voor kiest.' };
    var lg = s.lg, Lp = function(p){ self.setState(function(st2){ return { lg: Object.assign({}, st2.lg, p) }; }); };
    var login = { email: lg.email, pw: lg.pw, pw2: lg.pw2, hasErr: !!lg.err, err: lg.err, hasInfo: !!lg.info, info: lg.info, busy: lg.phase === 'loading', signedOut: lg.signedOut, btn: lg.phase === 'loading' ? 'Bezig met inloggen…' : 'Inloggen',
      showSignIn: lg.phase === 'idle' || lg.phase === 'loading', showReset: lg.phase === 'reset' || lg.phase === 'resetting', showSent: lg.phase === 'sent', showNewPw: lg.phase === 'newpw' || lg.phase === 'saving',
      resetBtn: lg.phase === 'resetting' ? 'Bezig…' : 'Stuur resetlink', newBtn: lg.phase === 'saving' ? 'Bezig…' : 'Wachtwoord opslaan',
      setEmail: function(e){ Lp({ email: e.target.value }); }, setPw: function(e){ Lp({ pw: e.target.value }); }, setPw2: function(e){ Lp({ pw2: e.target.value }); },
      toReset: function(){ Lp({ phase: 'reset', err: '', info: '', signedOut: false }); }, toSignIn: function(){ Lp({ phase: 'idle', err: '' }); },
      sendReset: async function(){ var em = self.state.lg.email.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){ Lp({ err: 'Vul je e-mailadres in.' }); return; } Lp({ phase: 'resetting', err: '' });
        try { await self.sb.auth.resetPasswordForEmail(em, { redirectTo: ADMIN_URL }); } catch (e) {}
        Lp({ phase: 'sent' }); },
      saveNew: async function(){ var a = self.state.lg.pw, b2 = self.state.lg.pw2; if (a.length < 10){ Lp({ err: 'Kies een wachtwoord van minstens 10 tekens.' }); return; } if (a !== b2){ Lp({ err: 'De twee wachtwoorden zijn niet gelijk.' }); return; }
        Lp({ phase: 'saving', err: '' }); var r = await self.sb.auth.updateUser({ password: a });
        if (r.error){ Lp({ phase: 'newpw', err: /session|expired|jwt/i.test(r.error.message) ? 'Deze link is verlopen. Vraag een nieuwe resetlink aan.' : 'Opslaan lukte niet. Probeer een ander wachtwoord.' }); return; }
        self.authFlow = ''; history.replaceState(null, '', location.pathname + '#overzicht'); self.enter(r.data.user); },
      submit: async function(){ var em = self.state.lg.email.trim(), pw = self.state.lg.pw; if (!em || !pw){ Lp({ err: 'Vul je e-mailadres en wachtwoord in.', signedOut: false }); return; } Lp({ phase: 'loading', err: '', info: '', signedOut: false });
        var r;
        try { r = await self.sb.auth.signInWithPassword({ email: em, password: pw }); } catch (e) { r = { error: { status: 0 } }; }
        if (r.error){ Lp({ phase: 'idle', err: r.error.status === 400 ? 'E-mailadres of wachtwoord klopt niet. Probeer het opnieuw of kies een nieuw wachtwoord.' : r.error.status === 429 ? 'Te veel pogingen. Wacht even en probeer het opnieuw.' : 'Inloggen lukte niet. Controleer je verbinding en probeer het opnieuw.' }); return; }
        Lp({ pw: '' }); self.enter(r.data.user); } };
    var now = new Date();
    return {
      hasTour: false, tour: {}, rootH: '100vh', isBoot: s.screen === 'boot',
      isLogin: s.screen === 'login', isApp: s.screen === 'app', login: login, ownerMail: this.ownerMail || '',
      signOut: async function(){ if (self.chan){ self.sb.removeChannel(self.chan); self.chan = null; } await self.sb.auth.signOut({ scope: 'local' }); history.replaceState(null, '', location.pathname); self.setState({ screen: 'login', orders: [], openId: null, sheet: null, lg: Object.assign({}, s.lg, { pw: '', pw2: '', phase: 'idle', err: '', signedOut: true }) }); },
      nav: nav, tabO: tab('overzicht', ['overzicht'], 0, ''), tabB: tab('orders', ['orders'], nNew, nNew + ' aanvragen wachten op WhatsApp'), tabP: tab('prep', ['prep'], 0, ''), tabM: tab('meer', ['meer','menu','mail'], failed.length, failed.length + ' mislukte e-mail'),
      title: titles[s.view], nowText: cap1(DAYS[wd(TODAY)]) + ' ' + P(TODAY).getDate() + ' ' + MON[P(TODAY).getMonth()] + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes()), nowShort: hm(NOWM), nowDayShort: DS[wd(TODAY)],
      emailOff: !emailOn, hasLoadError: !!s.loadError, loadError: s.loadError,
      isOverzicht: s.view === 'overzicht', isVandaag: s.ovTab === 'vandaag', isInzichten: s.ovTab === 'inzichten',
      ovTabs: [['vandaag','Vandaag'],['inzichten','Inzichten']].map(function(x){ var on = s.ovTab === x[0]; return { label: x[1], cls: on ? 'on' : '', on: on ? 'true' : 'false', go: function(){ self.setState({ ovTab: x[0] }); } }; }),
      hasFlags: flags.length > 0, flags: flags.slice(0, 5), tilesToday: tilesToday, upNext: nextL, hasUpNext: nextL.length > 0, noUpNext: !nextL.length, toTonight: function(){ self.openPreset('komend'); },
      valDone: { v: eur(sumT(doneToday)), n: doneToday.length + ' bestellingen', go: idsList(doneToday, 'Afgerond vandaag') }, valRun: { v: eur(sumT(running)), n: running.length + ' bestellingen', go: idsList(running, 'In uitvoering') },
      pendingText: pend.length + (pend.length === 1 ? ' aanvraag, ' : ' aanvragen, ') + eur(sumT(pend)),
      ranges: RG.map(function(r){ var on = s.range === r[0]; return { label: r[1], cls: on ? 'on' : '', on: on ? 'true' : 'false', go: function(){ self.setState({ range: r[0], sel: -1 }); } }; }),
      isCustom: s.range === 'aangepast', custom: { from: s.custom.from, to: s.custom.to, setFrom: function(e){ var val = e.target.value; if (!val) return; self.setState(function(st2){ return { custom: Object.assign({}, st2.custom, { from: val }), sel: -1 }; }); }, setTo: function(e){ var val = e.target.value; if (!val) return; self.setState(function(st2){ return { custom: Object.assign({}, st2.custom, { to: val }), sel: -1 }; }); } },
      ins: ins, metricVal: tog('metric', 'waarde'), metricCnt: tog('metric', 'aantal'), byUnits: tog('topBy', 'units'), byValue: tog('topBy', 'value'),
      isOrders: s.view === 'orders', f: fv, list: filtered.slice(0, LIM).map(function(o){ return self.ov(o); }), noResults: !filtered.length, hasMore: filtered.length > LIM, listTotal: filtered.length, showMore: function(){ self.setState({ showAll: true }); },
      isPrep: s.view === 'prep', isPrepPickup: s.prepTab === 'pickup', isPrepShip: s.prepTab === 'ship',
      prepTabs: [['pickup','Afhalen vanavond'],['ship','Inpakken · ' + toPack.length]].map(function(x){ var on = s.prepTab === x[0]; return { label: x[1], cls: on ? 'on' : '', on: on ? 'true' : 'false', go: function(){ self.setState({ prepTab: x[0] }); } }; }),
      prep: { basis: conf.length + ' bevestigde bestellingen', groups: groups, slots: prepSlots, incoming: incoming, noIncoming: !incoming.length }, pack: pack, noPack: !pack.length,
      isMeer: s.view === 'meer', meerLinks: [['menu','Menu en beschikbaarheid','Uitverkocht, pauzeren, sluitingsdagen, capaciteit'],['mail','E-mail en aanvragen','Afzender, e-mails en verloopregels']].map(function(m){ return { label: m[1], text: m[2], go: function(){ self.setState({ view: m[0], fromMeer: true }); } }; }).concat(failed.length ? [{ label: 'Mislukte e-mails · ' + failed.length, text: 'Opnieuw proberen vanuit de bestelling', go: function(){ self.openPreset('mislukt'); } }] : []),
      isMenu: s.view === 'menu', isMail: s.view === 'mail', showBackMeer: !!s.fromMeer, toMeer: goV('meer'), set: sv, eff: eff, menuItems: menuItems, mailTypes: mailTypes, mailCfg: mailCfg,
      hasOpen: !!oo, o: od, close: function(){ self.setState({ openId: null, sheet: null }); },
      hasSheet: !!S, sh: sh, mail: mail, sheetClose: function(){ self.setState({ sheet: null }); },
      hasToast: !!s.toast, toast: s.toast
    };
  }
}

// ---------- map database rows to the dashboard's order model ----------
function mapOrder(r, items, events, jobs, prodName, exName){
  var created = new Date(r.created_at).getTime();
  var done = r.completed_at && (r.status === 'afgerond' || r.status === 'verzonden') ? { day: svcDay(r.completed_at), min: svcMin(r.completed_at) } : null;
  var lines = items.sort(function(a, b){ return a.position - b.position; }).map(function(it){
    var opt = it.options || {}, unit = it.unit_cents / 100;
    if (it.kind === 'box'){ var picks = {}; Object.keys(opt.picks || {}).forEach(function(c){ picks[prodName[c] || c] = opt.picks[c]; });
      return { cat: 'box', key: 'box:' + opt.size, name: it.name, size: opt.size, picks: picks, qty: it.qty, unit: unit, opts: (it.details || []).join(', ') }; }
    if (it.kind === 'matcha'){ var ex = (opt.extras || []).map(function(c){ return exName[c] || c; });
      return { cat: 'matcha', key: it.product_code, name: it.name, flavor: prodName[it.product_code] || it.name.replace(' Matcha', ''), milk: opt.milk || '', extras: ex, qty: it.qty, unit: unit, opts: [opt.milk].concat(ex).filter(Boolean).join(' · ') }; }
    return { cat: it.kind, key: it.product_code, name: it.kind === 'cookie' ? it.name + ' cookie' : it.name, flavor: prodName[it.product_code] || it.name, qty: it.qty, unit: unit, opts: '' };
  });
  var A = { aanvraag: function(e){ return e.note || 'Aanvraag opgeslagen via de website'; }, status: function(e){ return (STL[e.to_status] || e.to_status) + (e.note ? ' · ' + e.note : ''); }, verplaatst: function(e){ return 'Verplaatst · ' + (e.note || ''); }, notitie: function(e){ return e.note || 'Interne notitie bijgewerkt'; } };
  var hist = events.map(function(e){ var t = new Date(e.at), lbl = svcDay(e.at) === svcDay(Date.now()) ? hm(svcMin(e.at)) : dShort(svcDay(e.at)) + ' ' + hm(svcMin(e.at)); return [lbl, (A[e.action] || function(x){ return x.action; })(e)]; });
  var mails = jobs.map(function(j){ return { id: j.id, type: j.event, status: j.status, to: j.recipient, at: svcDay(j.created_at) === svcDay(Date.now()) ? hm(svcMin(j.created_at)) : dShort(svcDay(j.created_at)) + ' ' + hm(svcMin(j.created_at)), err: j.last_error || '' }; });
  return { id: r.id, ref: r.reference, version: r.version, name: (r.customer_first + ' ' + r.customer_last).trim(), phone: r.customer_phone, email: r.customer_email, kind: r.kind,
    date: r.kind === 'afhalen' ? r.pickup_date : svcDay(r.created_at), time: r.pickup_time || '', status: r.status, lines: lines,
    sub: r.subtotal_cents / 100, fee: r.shipping_cents / 100, total: r.total_cents / 100, created: { day: svcDay(r.created_at), min: svcMin(r.created_at) }, createdAt: created, done: done, confirmed: !!r.confirmed,
    notes: r.notes || '', internal: r.internal_note || '', addr: r.kind === 'verzenden' ? (r.street + '\n' + r.postcode + ' ' + r.city) : '', city: r.city || '', tracking: r.tracking || '', reason: r.reason || '', history: hist, mails: mails };
}

window.MomoAdmin = { Component: Component, mapOrder: mapOrder, svcDay: svcDay, svcMin: svcMin, setNow: function(ts){ TODAY = svcDay(ts); NOWM = svcMin(ts); } };
})();
