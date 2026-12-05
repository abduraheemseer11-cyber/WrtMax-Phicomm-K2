/*
 * WrtMax Firmware Solutions - LuCI branding + bilingual (Arabic / English) layer
 *  - brand logo in the top navigation header and on the login screen
 *  - persistent footer with the technical support number on every page
 *  - one-click language switch that live-translates menus, tabs and page contents
 *    (text nodes + placeholder/title/value attributes) and flips the page to RTL
 * Technical support: 776 538 297
 */
(function () {
	'use strict';
	if (typeof document === 'undefined') return;

	var LS_KEY = 'wrtmax.lang';
	var SUPPORT = '776 538 297';
	var DICT = window.WRTMAX_AR || {};
	var RX = window.WRTMAX_AR_RX || [];
	var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, PRE: 1, CODE: 1, NOSCRIPT: 1 };
	var ATTRS = [ 'placeholder', 'title', 'aria-label' ];
	var lang = 'en';
	var textMap = new WeakMap();
	var attrMap = new WeakMap();
	var queued = false;
	var obs = null;

	try { lang = localStorage.getItem(LS_KEY) || 'en'; } catch (e) { /* private mode */ }
	if (lang !== 'ar') lang = 'en';

	/* ---------------------------------------------------------------- translation core */
	function tr(s) {
		var k = s.replace(/\s+/g, ' ').trim();
		if (!k) return null;
		if (Object.prototype.hasOwnProperty.call(DICT, k)) return DICT[k];
		for (var i = 0; i < RX.length; i++) {
			if (RX[i][0].test(k)) return k.replace(RX[i][0], RX[i][1]);
		}
		return null;
	}

	function inNoLang(el) {
		while (el && el.nodeType === 1) {
			if (SKIP[el.tagName]) return true;
			if (el.classList && el.classList.contains('wm-nolang')) return true;
			el = el.parentNode;
		}
		return false;
	}

	function doText(node) {
		var rec = textMap.get(node), cur = node.nodeValue;
		if (rec && cur === rec.t) {
			if (lang === 'en') { node.nodeValue = rec.o; textMap.delete(node); }
			return;
		}
		if (lang !== 'ar') return;
		var t = tr(cur);
		if (t === null) return;
		var lead = cur.match(/^\s*/)[0], trail = cur.match(/\s*$/)[0];
		var nv = lead + t + trail;
		textMap.set(node, { o: cur, t: nv });
		node.nodeValue = nv;
	}

	function doAttr(el, name) {
		var cur = el.getAttribute(name);
		if (cur == null) return;
		var rec = attrMap.get(el);
		if (!rec) { rec = {}; attrMap.set(el, rec); }
		var r = rec[name];
		if (r && cur === r.t) {
			if (lang === 'en') { el.setAttribute(name, r.o); delete rec[name]; }
			return;
		}
		if (lang !== 'ar') return;
		var t = tr(cur);
		if (t === null) return;
		rec[name] = { o: cur, t: t };
		el.setAttribute(name, t);
	}

	function doValue(el) {
		var type = (el.getAttribute('type') || '').toLowerCase();
		if (el.tagName !== 'INPUT' || (type !== 'button' && type !== 'submit' && type !== 'reset')) return;
		doAttr(el, 'value');
	}

	function walk(root) {
		if (!root) return;
		var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null, false);
		var n, skipUntil = null;
		while ((n = w.nextNode())) {
			if (skipUntil && skipUntil.contains(n)) continue;
			skipUntil = null;
			if (n.nodeType === 1) {
				if (SKIP[n.tagName] || (n.classList && n.classList.contains('wm-nolang'))) { skipUntil = n; continue; }
				for (var i = 0; i < ATTRS.length; i++) doAttr(n, ATTRS[i]);
				doValue(n);
			} else if (n.nodeType === 3) {
				doText(n);
			}
		}
	}

	function process() {
		queued = false;
		if (obs) obs.disconnect();
		walk(document.body);
		observe();
	}

	function schedule() {
		if (queued) return;
		queued = true;
		(window.requestAnimationFrame || window.setTimeout)(process, 30);
	}

	function observe() {
		if (!obs || !document.body) return;
		obs.observe(document.body, { childList: true, subtree: true, characterData: true,
			attributes: true, attributeFilter: [ 'placeholder', 'title', 'aria-label', 'value' ] });
	}

	/* ---------------------------------------------------------------- language switch */
	function applyDir() {
		var h = document.documentElement;
		h.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
		h.setAttribute('lang', lang);
		if (document.body) document.body.classList.toggle('wm-ar', lang === 'ar');
		var btns = document.querySelectorAll('.wm-langbtn');
		for (var i = 0; i < btns.length; i++) btns[i].textContent = lang === 'ar' ? 'English' : 'العربية';
	}

	function setLang(l) {
		lang = l === 'ar' ? 'ar' : 'en';
		try { localStorage.setItem(LS_KEY, lang); } catch (e) { /* ignore */ }
		applyDir();
		process();
	}

	function langButton(extra) {
		var b = document.createElement('button');
		b.type = 'button';
		b.className = 'wm-langbtn wm-nolang ' + (extra || '');
		b.setAttribute('title', 'Language / اللغة');
		b.textContent = lang === 'ar' ? 'English' : 'العربية';
		b.addEventListener('click', function (ev) { ev.preventDefault(); setLang(lang === 'ar' ? 'en' : 'ar'); });
		return b;
	}

	/* ---------------------------------------------------------------- branding chrome */
	function brandHead() {
		var icons = document.querySelectorAll('link[rel~="icon"]');
		if (icons.length) {
			for (var i = 0; i < icons.length; i++) { icons[i].setAttribute('href', '/luci-static/wrtmax/favicon.png'); icons[i].removeAttribute('sizes'); icons[i].setAttribute('type', 'image/png'); }
		} else {
			var l = document.createElement('link');
			l.rel = 'icon'; l.type = 'image/png'; l.href = '/luci-static/wrtmax/favicon.png';
			document.head.appendChild(l);
		}
		var m = document.querySelector('meta[name="theme-color"]');
		if (m) m.setAttribute('content', '#1B0E4A');
	}

	function ensureFooter() {
		if (document.getElementById('wm-footer')) return;
		var f = document.createElement('div');
		f.id = 'wm-footer';
		var a = document.createElement('span');
		a.className = 'wm-nolang';
		a.textContent = 'WrtMax Firmware Solutions';
		var sep = document.createElement('span');
		sep.className = 'wm-sep wm-nolang';
		sep.textContent = '•';
		var t = document.createElement('span');
		t.textContent = 'Technical support';
		var p = document.createElement('a');
		p.className = 'wm-phone wm-nolang';
		p.href = 'tel:776538297';
		p.textContent = '📞 ' + SUPPORT;
		f.appendChild(a); f.appendChild(sep); f.appendChild(t); f.appendChild(document.createTextNode(' ')); f.appendChild(p);
		document.body.appendChild(f);
		document.body.classList.add('wm-has-footer');
	}

	function ensureHeader() {
		if (document.getElementById('wm-hdr') || document.getElementById('wm-float')) return;
		var hc = document.querySelector('header .container') || document.querySelector('header');
		if (hc) {
			var wrap = document.createElement('span');
			wrap.id = 'wm-hdr';
			var img = document.createElement('img');
			img.src = '/luci-static/wrtmax/logo.png';
			img.alt = 'WrtMax';
			img.className = 'wm-hdr-logo wm-nolang';
			wrap.appendChild(img);
			var brand = hc.querySelector('.brand');
			if (brand && brand.parentNode === hc) hc.insertBefore(wrap, brand); else hc.insertBefore(wrap, hc.firstChild);
			hc.appendChild(langButton('wm-hdr-lang'));
		} else {
			var bar = document.createElement('div');
			bar.id = 'wm-float';
			var im = document.createElement('img');
			im.src = '/luci-static/wrtmax/logo.png';
			im.alt = 'WrtMax';
			im.className = 'wm-nolang';
			bar.appendChild(im);
			bar.appendChild(langButton());
			document.body.insertBefore(bar, document.body.firstChild);
			document.body.classList.add('wm-has-float');
		}
	}

	function ensureLoginHero() {
		var pw = document.querySelector('input[name="luci_password"]');
		if (!pw || document.getElementById('wm-login-hero')) return;
		var form = pw.form || pw.closest('form');
		if (!form) return;
		var hero = document.createElement('div');
		hero.id = 'wm-login-hero';
		var img = document.createElement('img');
		img.src = '/luci-static/wrtmax/logo.png';
		img.alt = 'WrtMax Firmware Solutions';
		img.className = 'wm-nolang';
		var h = document.createElement('h2');
		h.className = 'wm-nolang';
		h.textContent = 'WrtMax Firmware Solutions';
		var s = document.createElement('p');
		s.textContent = 'Technical support';
		var ph = document.createElement('a');
		ph.className = 'wm-phone wm-nolang';
		ph.href = 'tel:776538297';
		ph.textContent = '📞 ' + SUPPORT;
		hero.appendChild(img); hero.appendChild(h); hero.appendChild(s); hero.appendChild(ph);
		form.parentNode.insertBefore(hero, form);
		document.body.classList.add('wm-login');
	}

	function chrome() {
		brandHead();
		ensureHeader();
		ensureFooter();
		ensureLoginHero();
	}

	/* ---------------------------------------------------------------- boot */
	function boot() {
		chrome();
		applyDir();
		if (typeof MutationObserver !== 'undefined') {
			obs = new MutationObserver(function () {
				/* the LuCI header is rendered late by menu JS: retry chrome until present */
				if (!document.getElementById('wm-hdr') && !document.getElementById('wm-float')) ensureHeader();
				schedule();
			});
		}
		process();
		/* header is created by LuCI after load; make sure our float bar is a last resort only */
		window.setTimeout(function () { ensureHeader(); applyDir(); schedule(); }, 1200);
	}

	window.WrtMax = { tr: tr, setLang: setLang, getLang: function () { return lang; } };

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
	else boot();
})();
