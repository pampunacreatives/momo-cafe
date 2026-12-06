/*!
 * Momo Café — tiny template runtime.
 * Renders the page template ({{path}} holes, <sc-if>, <sc-for>, onClick / onChange)
 * from a component's renderVals() and patches the live DOM with a keyed diff,
 * so open menus, form fields and running animations keep their state.
 */
(function () {
  'use strict';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;

  // ---------- compile the template once ----------
  function parseParts(str) {
    var parts = [], last = 0, m;
    HOLE.lastIndex = 0;
    while ((m = HOLE.exec(str))) {
      if (m.index > last) parts.push(str.slice(last, m.index));
      parts.push({ path: m[1] });
      last = HOLE.lastIndex;
    }
    if (last < str.length) parts.push(str.slice(last));
    return parts;
  }
  function compileChildren(node) {
    var out = [];
    for (var c = node.firstChild; c; c = c.nextSibling) {
      var d = compile(c);
      if (d) out.push(d);
    }
    return out;
  }
  function compile(node) {
    if (node.nodeType === 3) {
      if (!node.nodeValue) return null;
      return { t: 'text', parts: parseParts(node.nodeValue) };
    }
    if (node.nodeType !== 1) return null;
    var tag = node.localName;
    if (tag === 'sc-if') {
      return { t: 'if', path: parseParts(node.getAttribute('value') || '')[0].path, kids: compileChildren(node) };
    }
    if (tag === 'sc-for') {
      return { t: 'for', path: parseParts(node.getAttribute('list') || '')[0].path, as: node.getAttribute('as'), kids: compileChildren(node) };
    }
    var d = { t: 'el', tag: node.tagName, ns: node.namespaceURI, attrs: [], ev: {}, kids: [] };
    for (var i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i], n = a.name;
      if (n.indexOf('hint-') === 0) continue;
      if (/^on[a-z]+$/i.test(n)) { d.ev[n.slice(2).toLowerCase()] = parseParts(a.value)[0].path; continue; }
      d.attrs.push({ name: n, parts: parseParts(a.value) });
    }
    var src = tag === 'template' ? node.content : node;
    d.kids = compileChildren(src);
    return d;
  }

  // ---------- evaluate against values ----------
  function lookup(path, scope) {
    var segs = path.split('.'), v = scope;
    for (var i = 0; i < segs.length; i++) {
      if (v == null) return undefined;
      v = v[segs[i]];
    }
    return v;
  }
  function evalParts(parts, scope) {
    if (parts.length === 1 && typeof parts[0] === 'object') return lookup(parts[0].path, scope);
    var s = '';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (typeof p === 'string') s += p;
      else { var v = lookup(p.path, scope); if (v != null && v !== false) s += v; }
    }
    return s;
  }
  function child(scope, name, value) { var o = Object.create(scope); o[name] = value; return o; }

  function build(descs, scope, prefix, out) {
    for (var i = 0; i < descs.length; i++) {
      var d = descs[i], key = prefix + i;
      if (d.t === 'text') out.push({ text: true, key: key, value: String(evalParts(d.parts, scope) == null ? '' : evalParts(d.parts, scope)) });
      else if (d.t === 'if') { if (lookup(d.path, scope)) build(d.kids, scope, key + '?', out); }
      else if (d.t === 'for') {
        var list = lookup(d.path, scope) || [];
        for (var j = 0; j < list.length; j++) build(d.kids, child(scope, d.as, list[j]), key + '[' + j + ']', out);
      } else {
        var attrs = {};
        for (var k = 0; k < d.attrs.length; k++) attrs[d.attrs[k].name] = evalParts(d.attrs[k].parts, scope);
        var ev = {};
        for (var e in d.ev) ev[e] = lookup(d.ev[e], scope);
        var kids = [];
        build(d.kids, scope, '', kids);
        out.push({ key: key, tag: d.tag, ns: d.ns, attrs: attrs, ev: ev, kids: kids });
      }
    }
    return out;
  }

  // ---------- patch the live DOM ----------
  function create(v) {
    if (v.text) { var t = document.createTextNode(v.value); t.__k = v.key; return t; }
    var el = v.ns === SVG_NS ? document.createElementNS(SVG_NS, v.tag.toLowerCase() === v.tag ? v.tag : v.tag) : document.createElement(v.tag);
    el.__k = v.key;
    patchEl(el, v);
    return el;
  }
  function setAttr(el, name, val) {
    if (name === 'value' && ('value' in el) && el.tagName !== 'BUTTON') {
      var s = val == null || val === false ? '' : String(val);
      if (el.value !== s) el.value = s;
      return;
    }
    if (name === 'checked' && ('checked' in el)) { el.checked = !!val && val !== 'false'; return; }
    if (val == null || val === false) { el.removeAttribute(name); return; }
    var s2 = val === true ? '' : String(val);
    if (el.getAttribute(name) !== s2) el.setAttribute(name, s2);
  }
  function patchEl(el, v) {
    var prev = el.__a || {};
    for (var n in v.attrs) setAttr(el, n, v.attrs[n]);
    for (var p in prev) if (!(p in v.attrs)) el.removeAttribute(p);
    el.__a = v.attrs;
    el.__ev = v.ev;
    patchKids(el, v.kids);
  }
  function patchKids(parent, vkids) {
    var old = {}, c;
    for (c = parent.firstChild; c; c = c.nextSibling) if (c.__k != null) old[c.__k] = c;
    var ref = parent.firstChild;
    var used = {};
    for (var i = 0; i < vkids.length; i++) {
      var v = vkids[i], node = old[v.key];
      if (node && (v.text ? node.nodeType !== 3 : (node.nodeType !== 1 || node.tagName !== v.tag && node.tagName !== v.tag.toUpperCase()))) node = null;
      if (node) {
        if (v.text) { if (node.nodeValue !== v.value) node.nodeValue = v.value; }
        else patchEl(node, v);
      } else node = create(v);
      used[v.key] = true;
      // skip nodes this runtime does not own (none expected) and place in order
      while (ref && ref.__k == null) ref = ref.nextSibling;
      if (node !== ref) parent.insertBefore(node, ref);
      else ref = ref.nextSibling;
    }
    for (var k in old) if (!used[k] && old[k].parentNode === parent) parent.removeChild(old[k]);
  }

  // ---------- events (delegated, React-like bubbling) ----------
  function isTextLike(el) {
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    var t = (el.getAttribute('type') || 'text').toLowerCase();
    return t !== 'radio' && t !== 'checkbox';
  }
  function delegate(root) {
    function run(type, ev) {
      for (var el = ev.target; el && el !== root.parentNode; el = el.parentNode) {
        var h = el.__ev && el.__ev[type];
        if (typeof h === 'function') { h.call(el, ev); if (ev.cancelBubble) break; }
      }
    }
    root.addEventListener('click', function (ev) { run('click', ev); });
    root.addEventListener('input', function (ev) { if (isTextLike(ev.target)) run('change', ev); });
    root.addEventListener('change', function (ev) { if (!isTextLike(ev.target)) run('change', ev); });
  }

  // ---------- component base ----------
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u, cb) {
    var self = this;
    var next = typeof u === 'function' ? u(self.state, self.props) : u;
    if (next) self.state = Object.assign({}, self.state, next);
    if (cb) (self.__cbs = self.__cbs || []).push(cb);
    if (!self.__mounted || self.__queued) return;
    self.__queued = true;
    Promise.resolve().then(function () { self.__queued = false; self.__render(); });
  };
  DCLogic.prototype.forceUpdate = function () { this.setState({}); };
  window.DCLogic = DCLogic;

  window.MomoRuntime = {
    mount: function (Component, templateEl, root, props) {
      var tpl = compileChildren(templateEl.content);
      var inst = new Component(props);
      var prevState = inst.state;
      inst.__render = function () {
        var vals = inst.renderVals ? inst.renderVals() : {};
        patchKids(root, build(tpl, vals, 'r', []));
        if (inst.__mounted && inst.componentDidUpdate) inst.componentDidUpdate(inst.props, prevState);
        prevState = inst.state;
        var cbs = inst.__cbs; inst.__cbs = null;
        if (cbs) cbs.forEach(function (f) { f(); });
      };
      delegate(root);
      inst.__render();
      inst.__mounted = true;
      if (inst.componentDidMount) inst.componentDidMount();
      window.addEventListener('pagehide', function () { if (inst.componentWillUnmount) inst.componentWillUnmount(); });
      return inst;
    }
  };
})();
