'use strict';
'require view';
'require rpc';
'require ui';

var callGet = rpc.declare({ object: 'wrtmax', method: 'get' });
var callSave = rpc.declare({ object: 'wrtmax', method: 'save', params: ['cfg'] });
var callApply = rpc.declare({ object: 'wrtmax', method: 'apply', params: ['cfg'] });

var MODES = {
	pppoe: { t: 'PPPoE Dial-up', ic: '🌐', d: 'Router mode: dial your ISP over PPPoE and share the connection.', go: 'WAN Settings', tab: 'wan' },
	ap:    { t: 'Access Point', ic: '📡', d: 'Dumb AP / bridge: all 5 ports act as LAN. Ideal behind a MikroTik Hotspot.', go: 'Wireless Settings', tab: 'wifi' },
	wds:   { t: 'WDS Bridge', ic: '🔗', d: 'Wireless bridge between two WrtMax units (Sender / Receiver).', go: 'Wireless Settings', tab: 'wifi' },
	mesh:  { t: 'MESH System', ic: '🕸️', d: '802.11s mesh backhaul on 5 GHz with AP on both bands.', go: 'Wireless Settings', tab: 'wifi' }
};

function chans5() {
	var l = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 149, 153, 157, 161, 165], o = [];
	l.forEach(function (c) { o.push([c, c + ' (' + (5000 + 5 * c) + ' MHz)' + ((c >= 52 && c <= 144) ? ' DFS' : '')]); });
	return o;
}
var CH2 = []; for (var i = 1; i <= 13; i++) CH2.push([i, String(i)]);
var GUESTS = [[0, 'None - 0'], [1, '1'], [2, '2'], [3, '3'], [4, '4']];

function wifiFields(mode) {
	var f = [];
	if (mode !== 'pppoe') {
		f.push({ k: 'ip', l: 'IPv4 address', t: 'text' }, { k: 'mask', l: 'IPv4 netmask', t: 'text' });
	}
	f.push({ k: 'ssid', l: 'SSID', t: 'text', h: '_2G / _5G suffix is added automatically' },
		{ k: 'ch2', l: 'Channel-2GHz', t: 'select', o: CH2 },
		{ k: 'ch5', l: 'Channel-5GHz', t: 'select', o: chans5() },
		{ k: 'txpower2', l: '2.4GHz Maximum TX Power (dBm)', t: 'number', min: 1, max: 35, h: 'Requested ceiling; the radio hardware and Panama regulatory rules may clamp actual output' },
		{ k: 'txpower5', l: '5GHz Maximum TX Power (dBm)', t: 'number', min: 1, max: 23, h: 'Requested ceiling; the radio hardware and Panama regulatory rules may clamp actual output' },
		{ k: 'guests', l: 'MORE GUEST.SSID', t: 'select', o: GUESTS, h: 'Extra SSIDs per band (client-isolated)' });
	if (mode !== 'pppoe') f.push({ k: 'vlan', l: 'Add VLAN (0 = disabled)', t: 'number', min: 0, max: 4094, h: 'Enter a VLAN ID from 1 to 4094, or 0 to disable' });
	if (mode === 'wds') f.push({ k: 'wds_type', l: 'WDS Type', t: 'select', o: [['sender', 'Sender'], ['receiver', 'Receiver']] },
		{ k: 'wds_id', l: 'WDS ID (Sender)', t: 'text', h: 'Receiver: SSID of the Sender' },
		{ k: 'enc', l: 'Encryption', t: 'select', o: [['none', 'None'], ['psk2', 'WPA2-PSK']] });
	if (mode === 'mesh') f.push({ k: 'mesh_id', l: 'Mesh ID', t: 'text' },
		{ k: 'enc', l: 'Encryption', t: 'select', o: [['none', 'None'], ['psk2', 'WPA2'], ['sae', 'SAE (WPA3)']], h: 'Mesh link uses SAE when encrypted' });
	f.push({ k: 'wifipw', l: 'Wifi-Password Protection', t: 'check', h: 'Unchecked = open Wi-Fi (MikroTik Hotspot)' },
		{ k: 'wifipass', l: 'Wi-Fi Password', t: 'password', s: function (c) { return c.wifipw === '1'; }, h: '8+ characters' });
	return f;
}

function wanFields() {
	var p = [['auto', 'unspecified (default WAN port)']]; for (var i = 0; i < 5; i++) p.push([String(i), 'Switch port ' + i]);
	return [
		{ k: 'wan_if', l: 'WAN Interface', t: 'select', o: p },
		{ k: 'pppoe_user', l: 'PPPoE Username', t: 'text' },
		{ k: 'pppoe_pass', l: 'PPPoE Password', t: 'password' },
		{ k: 'dns', l: 'Custom DNS Servers', t: 'select', o: [['auto', 'Automatic (ISP)'], ['google', 'Google 8.8.8.8'], ['cloudflare', 'Cloudflare 1.1.1.1'], ['quad9', 'Quad9 9.9.9.9']] },
		{ k: 'ipv6', l: 'Enable IPv6', t: 'check', dis: true, h: 'IPv6 is compiled out of this firmware to save flash/RAM' },
		{ k: 'no_dhcp', l: 'Disable DHCP Server', t: 'check', h: 'Check to disable DHCP server on LAN' }
	];
}

return view.extend({
	load: function () { return callGet(); },
	handleSave: null, handleSaveApply: null, handleReset: null,

	render: function (cfg) {
		this.cfg = cfg || {}; if (!this.cfg.mode) this.cfg.mode = 'ap';
		this.tab = 'current'; this.root = E('div', { 'class': 'wm-wrap' });
		this.draw(); return this.root;
	},

	draw: function () {
		var self = this, c = this.cfg, m = MODES[c.mode], root = this.root;
		while (root.firstChild) root.removeChild(root.firstChild);
		root.appendChild(E('h2', {}, _('Quick Setup')));
		root.appendChild(E('h3', {}, _('Select Operation Mode')));
		var grid = E('div', { 'class': 'wm-cards', id: 'wm-grid' });
		Object.keys(MODES).forEach(function (k) {
			grid.appendChild(E('div', { 'class': 'wm-card ' + k + (c.mode === k ? ' sel' : ''), click: function () { c.mode = k; self.tab = 'current'; self.draw(); } },
				[E('span', { 'class': 'ic' }, MODES[k].ic), E('b', {}, MODES[k].t), E('small', {}, MODES[k].d)]));
		});
		root.appendChild(grid);

		var tabs = E('div', { 'class': 'wm-tabs' });
		[['current', 'Current Mode'], ['wan', 'WAN Settings'], ['wifi', 'Wireless Settings'], ['more', 'More Settings']].forEach(function (t) {
			if (t[0] === 'wan' && c.mode !== 'pppoe') return;
			tabs.appendChild(E('a', { 'class': self.tab === t[0] ? 'on' : '', click: function () { self.tab = t[0]; self.draw(); } }, _(t[1])));
		});
		root.appendChild(tabs);

		var panel = E('div', { 'class': 'wm-panel' });
		if (this.tab === 'current') {
			panel.appendChild(E('div', { 'class': 'wm-modehead' }, [E('span', { 'class': 'ic' }, m.ic), E('div', {}, [E('h3', {}, m.t), E('p', {}, m.d)])]));
			panel.appendChild(E('div', { 'class': 'wm-foot' }, [
				E('button', { 'class': 'cbi-button cbi-button-action important', click: function () { self.tab = m.tab; self.draw(); } }, _('Go to ' + m.go)),
				E('button', { 'class': 'cbi-button', click: function () { document.getElementById('wm-grid').scrollIntoView(); } }, _('Change Mode'))]));
		} else if (this.tab === 'wan') this.form(panel, wanFields());
		else if (this.tab === 'wifi') this.form(panel, wifiFields(c.mode));
		else this.more(panel);
		root.appendChild(panel);
	},

	field: function (f, c, again) {
		var el, self = this;
		if (f.t === 'number') {
			el = E('input', { type: 'number', min: f.min, max: f.max, step: 1, value: c[f.k] == null ? '' : c[f.k], input: function (ev) { c[f.k] = ev.target.value; } });
		} else if (f.t === 'select') {
			el = E('select', { change: function (ev) { c[f.k] = ev.target.value; if (f.k === 'enc') again(); } },
				f.o.map(function (o) { return E('option', { value: String(o[0]), selected: String(c[f.k]) === String(o[0]) }, o[1]); }));
		} else if (f.t === 'check') {
			el = E('input', { type: 'checkbox', checked: c[f.k] === '1', disabled: !!f.dis, change: function (ev) { c[f.k] = ev.target.checked ? '1' : '0'; again(); } });
		} else if (f.t === 'password') {
			var inp = E('input', { type: 'password', value: c[f.k] || '', input: function (ev) { c[f.k] = ev.target.value; } });
			el = E('span', {}, [inp, E('button', { 'class': 'cbi-button', type: 'button', click: function () { inp.type = inp.type === 'password' ? 'text' : 'password'; } }, '👁')]);
		} else el = E('input', { type: 'text', value: c[f.k] || '', input: function (ev) { c[f.k] = ev.target.value; } });
		return el;
	},

	form: function (panel, fields) {
		var self = this, c = this.cfg, box = E('div');
		var paint = function () {
			while (box.firstChild) box.removeChild(box.firstChild);
			fields.forEach(function (f) {
				if (f.s && !f.s(c)) return;
				box.appendChild(E('div', { 'class': 'wm-row' }, [E('label', {}, f.l), E('div', {}, [self.field(f, c, paint), f.h ? E('div', { 'class': 'wm-hint' }, f.h) : ''])]));
			});
		};
		paint(); panel.appendChild(box); panel.appendChild(this.foot());
		if (c.mode === 'mesh' && fields.some(function (f) { return f.k === 'mesh_id'; }))
			panel.insertBefore(E('div', { 'class': 'wm-foot' }, E('button', { 'class': 'cbi-button cbi-button-action important', click: function () { self.run(true); } }, _('Activate Go'))), panel.lastChild);
	},

	more: function (panel) {
		var c = this.cfg, self = this;
		var rows = [
			{ k: 'reset_lock', l: 'Enable/Disable Physical Reset Button', t: 'check', h: 'Checked = LOCKED: the physical reset button is ignored (no unauthorized factory reset).' },
			{ k: 'https_redirect', l: 'Redirect HTTP → HTTPS', t: 'check' },
			{ k: 'smart_rf', l: 'Smart idle RF optimizer', t: 'check', h: 'Eco power after 4 h idle; channel scan after 6 h idle' }
		];
		rows.forEach(function (f) { panel.appendChild(E('div', { 'class': 'wm-row' }, [E('label', {}, f.l), E('div', {}, [self.field(f, c, function () { }), E('div', { 'class': 'wm-hint' }, f.h || '')])])); });
		panel.appendChild(this.foot());
	},

	foot: function () {
		var self = this;
		return E('div', { 'class': 'wm-foot' }, [
			E('button', { 'class': 'cbi-button cbi-button-apply', click: function () { self.run(true); } }, _('Save & Apply')),
			E('button', { 'class': 'cbi-button cbi-button-save', click: function () { self.run(false); } }, _('Save')),
			E('button', { 'class': 'cbi-button cbi-button-reset', click: function () { callGet().then(function (r) { self.cfg = r; self.draw(); }); } }, _('Reset'))]);
	},

	run: function (apply) {
		var c = this.cfg;
		if (c.vlan !== undefined && c.vlan !== '' && (Number(c.vlan) < 0 || Number(c.vlan) > 4094 || !Number.isInteger(Number(c.vlan)))) { ui.addNotification(null, E('p', _('VLAN must be an integer from 0 to 4094.')), 'danger'); return; }
		if (Number(c.txpower2 || 35) < 1 || Number(c.txpower2 || 35) > 35 || Number(c.txpower5 || 23) < 1 || Number(c.txpower5 || 23) > 23) { ui.addNotification(null, E('p', _('TX power must be 1–35 dBm on 2.4 GHz and 1–23 dBm on 5 GHz. Actual output remains limited by hardware and local regulations.')), 'danger'); return; }
		if (c.wifipw === '1' && (c.wifipass || '').length < 8) { ui.addNotification(null, E('p', _('Wi-Fi password must be at least 8 characters.')), 'danger'); return; }
		if (apply && !confirm(_('Apply now? Network and Wi-Fi will restart and this page may disconnect. If you changed the IP, reconnect at the new address.'))) return;
		return (apply ? callApply : callSave)(c).then(function () {
			ui.addNotification(null, E('p', apply ? _('Applying… reconnect in ~30 s (new IP: ') + (c.mode === 'pppoe' ? '192.168.1.1' : c.ip) + ')' : _('Saved (not applied).')), 'info');
		});
	}
});
