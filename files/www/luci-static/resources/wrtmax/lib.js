'use strict';
'require baseclass';
'require rpc';
'require ui';
'require uci';

/* WrtMax shared helpers.  T() marks user-visible strings: the Arabic dictionary
 * (/luci-static/wrtmax/wrtmax-i18n-ar.js) translates them live in the browser. */

const KEYS_MODE = [ 'mode', 'lan_proto', 'lan_ip', 'lan_mask', 'gateway', 'dns', 'wan_proto', 'wan_ip',
	'wan_mask', 'wan_gw', 'pppoe_user', 'pppoe_pass', 'uplink_ssid', 'uplink_key', 'uplink_band',
	'bridge_type', 'ssid2', 'key2', 'ssid5', 'key5', 'merge_wan', 'dhcp_start', 'dhcp_limit' ];

function decl(method, params, expect) {
	return rpc.declare({ object: 'wrtmax', method: method, params: params || [], expect: expect || { '': {} } });
}

const api = {
	status: decl('status'),
	sw: decl('switch'),
	clients: decl('clients'),
	rollback: decl('rollback'),
	portsSet: decl('ports_set', [ 'merge' ]),
	qosList: decl('qos_list'),
	qosSet: decl('qos_set', [ 'target', 'name', 'down', 'up' ]),
	qosDel: decl('qos_del', [ 'target' ]),
	blockSet: decl('block_set', [ 'mac', 'name', 'blocked' ]),
	lgStatus: decl('loopguard_status'),
	lgReset: decl('loopguard_reset'),
	shieldStatus: decl('shield_status'),
	cpuStatus: decl('cpugov_status'),
	regInfo: decl('reg_info'),
	ping: decl('ping', [ 'host' ]),
	svcApply: decl('svc_apply', [ 'name' ]),
	wifiCtl: decl('wifi_ctl', [ 'action' ]),
	uciBatch: decl('uci_batch', [ 'ops', 'reload' ]),
	reboot: decl('reboot'),
	factoryReset: decl('factory_reset'),
	applyModeRaw: decl.call(null, 'apply_mode', KEYS_MODE),
	wifiStatus: rpc.declare({ object: 'network.wireless', method: 'status', expect: { '': {} } }),
	scan: rpc.declare({ object: 'iwinfo', method: 'scan', params: [ 'device' ], expect: { results: [] } })
};

return baseclass.extend({
	api: api,

	T: function(s) { return s; },

	applyMode: function(obj) {
		const args = KEYS_MODE.map(function(k) { return obj[k] == null ? '' : String(obj[k]); });
		return api.applyModeRaw.apply(null, args);
	},

	/* ----------------------------------------------------------- validators */
	ipv4ok: function(v) {
		return /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(v || '');
	},
	maskok: function(v) {
		if (!this.ipv4ok(v)) return false;
		const p = v.split('.').map(Number);
		const n = ((p[0] * 16777216) + (p[1] * 65536) + (p[2] * 256) + p[3]) >>> 0;
		if (n === 0) return false;
		const inv = (4294967295 - n) + 1;
		return (inv & (inv - 1)) === 0 || inv === 4294967296;
	},
	macok: function(v) { return /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(v || ''); },

	/* ----------------------------------------------------------- formatting */
	fmtBytes: function(n) {
		n = Number(n) || 0;
		const u = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
		let i = 0;
		while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
		return n.toFixed(i ? 1 : 0) + ' ' + u[i];
	},
	fmtRate: function(bps) {
		bps = (Number(bps) || 0) * 8;
		if (bps >= 1e6) return (bps / 1e6).toFixed(2) + ' Mbit/s';
		if (bps >= 1e3) return (bps / 1e3).toFixed(1) + ' Kbit/s';
		return bps.toFixed(0) + ' bit/s';
	},
	fmtUptime: function(s) {
		s = Number(s) || 0;
		const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
		return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
	},
	fmtLimit: function(kbps) {
		kbps = Number(kbps) || 0;
		if (!kbps) return '∞';
		return kbps >= 1000 ? (kbps / 1000) + ' Mbps' : kbps + ' Kbps';
	},

	/* ----------------------------------------------------------- UI builders */
	card: function(title, body, cls) {
		return E('div', { 'class': 'wm-card ' + (cls || '') }, [
			title ? E('h3', {}, title) : '',
			E('div', { 'class': 'wm-card-body' }, body)
		]);
	},
	kv: function(k, v) {
		return E('div', { 'class': 'wm-kv' }, [ E('span', { 'class': 'wm-k' }, k), E('span', { 'class': 'wm-v' }, v) ]);
	},
	bar: function(pct, text) {
		pct = Math.max(0, Math.min(100, Math.round(pct)));
		const cls = pct > 85 ? 'wm-bar-fill wm-bad' : (pct > 65 ? 'wm-bar-fill wm-warn' : 'wm-bar-fill');
		return E('div', { 'class': 'wm-bar', 'title': text || '' }, [
			E('div', { 'class': cls, 'style': 'width:' + pct + '%' }),
			E('span', { 'class': 'wm-bar-text wm-nolang' }, text || (pct + '%'))
		]);
	},
	banner: function(kind, text) {
		return E('div', { 'class': 'wm-banner wm-' + kind }, text);
	},
	btn: function(label, cls, fn) {
		return E('button', { 'class': 'cbi-button ' + (cls || ''), 'click': fn }, label);
	},
	field: function(label, input, hint) {
		return E('div', { 'class': 'wm-field' }, [
			E('label', {}, label), input, hint ? E('small', {}, hint) : ''
		]);
	},
	toggle: function(on) {
		const c = E('input', { 'type': 'checkbox', 'class': 'wm-switch-input' });
		c.checked = !!on;
		return c;
	},
	select: function(opts, val) {
		const s = E('select', { 'class': 'cbi-input-select' });
		opts.forEach(function(o) {
			const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
			const opt = E('option', { 'value': v }, l);
			if (String(v) === String(val)) opt.selected = true;
			s.appendChild(opt);
		});
		return s;
	},
	notify: function(ok, msg) {
		ui.addNotification(null, E('p', {}, msg), ok ? 'info' : 'danger');
	},
	pageHeader: function(title, subtitle) {
		return E('div', { 'class': 'wm-pagehead' }, [
			E('img', { 'src': '/luci-static/wrtmax/logo.png', 'alt': 'WrtMax', 'class': 'wm-pagelogo wm-nolang' }),
			E('div', {}, [ E('h2', {}, title), subtitle ? E('p', {}, subtitle) : '' ])
		]);
	},

	/* ----------------------------------------------------------- radios */
	bandOf: function(sec) {
		const b = sec.band;
		if (b === '2g' || b === '5g') return b;
		if (/11g|11b/.test(sec.hwmode || '')) return '2g';
		if (/11a/.test(sec.hwmode || '')) return '5g';
		const ch = parseInt(sec.channel, 10);
		return (isNaN(ch) || ch <= 14) ? '2g' : '5g';
	},
	CH_2G: [ '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14' ],
	CH_5G: [ '36', '40', '44', '48', '52', '56', '60', '64', '100', '104', '108', '112', '116', '120', '124',
		'128', '132', '136', '140', '144', '149', '153', '157', '161', '165', '169', '173', '177' ]
});
