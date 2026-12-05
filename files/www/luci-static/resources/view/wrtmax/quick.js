'use strict';
'require view';
'require uci';
'require ui';
'require wrtmax.lib as W';

const T = W.T;

const MODES = [
	[ 'ap', 'Access Point', 'Bridge all ports and Wi-Fi to an existing network. No DHCP, no NAT.' ],
	[ 'wisp', 'WISP / Repeater', 'Connect to a distant Wi-Fi as client and share it as your own routed network.' ],
	[ 'router', 'Home Router', 'WAN port to your ISP (DHCP or PPPoE), NAT + DHCP server for the LAN.' ],
	[ 'bridge', 'Wireless Bridge', 'Join an upstream Wi-Fi in the same subnet (Relayd pseudo-bridge or WDS).' ]
];

return view.extend({
	load: function() {
		return Promise.all([ uci.load('network'), uci.load('wrtmax'), uci.load('wireless'), W.api.wifiStatus() ]);
	},

	render: function(data) {
		const self = this;
		const wstat = data[3] || {};
		let mode = uci.get('wrtmax', 'mode', 'name') || 'ap';
		const F = {};
		const dyn = E('div', { 'class': 'wm-dyn' });
		const msg = E('div', {});

		const cards = E('div', { 'class': 'wm-modes' });
		function paintCards() {
			while (cards.firstChild) cards.removeChild(cards.firstChild);
			MODES.forEach(function(m) {
				cards.appendChild(E('button', {
					'class': 'wm-mode' + (m[0] === mode ? ' wm-sel' : ''), 'type': 'button',
					'click': function() { mode = m[0]; paintCards(); paintFields(); }
				}, [ E('b', {}, T(m[1])), E('small', {}, T(m[2])) ]));
			});
		}

		function inp(id, ph, val, type) {
			F[id] = E('input', { 'class': 'cbi-input-text', 'type': type || 'text', 'placeholder': ph || '', 'value': val || '' });
			return F[id];
		}

		function ifaceFor(band) {
			let found = null;
			Object.keys(wstat).forEach(function(r) {
				const ifs = (wstat[r].interfaces || []);
				const freq = uci.get('wireless', r, 'band') || (uci.get('wireless', r, 'channel') > 14 ? '5g' : '2g');
				if (freq === band && ifs.length && !found) found = ifs[0].ifname;
			});
			return found;
		}

		function scanBox() {
			const list = E('div', { 'class': 'wm-scanlist' });
			const run = function() {
				const dev = ifaceFor(F.uplink_band.value);
				if (!dev) { W.notify(false, T('No active Wi-Fi interface on that band. Save a Wi-Fi configuration first.')); return; }
				list.textContent = T('Scanning…');
				W.api.scan(dev).then(function(res) {
					while (list.firstChild) list.removeChild(list.firstChild);
					if (!res.length) { list.textContent = T('No networks found'); return; }
					res.sort(function(a, b) { return (b.signal || -100) - (a.signal || -100); });
					res.forEach(function(n) {
						if (!n.ssid) return;
						const enc = n.encryption && n.encryption.enabled;
						list.appendChild(E('div', { 'class': 'wm-scanrow', 'click': function() {
							F.uplink_ssid.value = n.ssid;
							if (!enc) F.uplink_key.value = '';
						} }, [
							E('b', { 'class': 'wm-nolang' }, n.ssid),
							E('span', { 'class': 'wm-nolang' }, ' ch' + n.channel + '  ' + n.signal + ' dBm  ' + (enc ? '🔒' : '🔓'))
						]));
					});
				}).catch(function() { list.textContent = T('Scan failed'); });
			};
			return E('div', {}, [ W.btn(T('Scan for networks'), 'cbi-button-action', run), list ]);
		}

		function paintFields() {
			while (dyn.firstChild) dyn.removeChild(dyn.firstChild);
			const lanIp = uci.get('network', 'lan', 'ipaddr') || '192.168.1.20';
			const lanMk = uci.get('network', 'lan', 'netmask') || '255.255.255.0';
			const parts = [];

			if (mode === 'ap' || mode === 'bridge') {
				if (mode === 'ap') {
					F.lan_proto = W.select([ [ 'static', T('Static IP') ], [ 'dhcp', T('DHCP client (get address from network)') ] ],
						uci.get('network', 'lan', 'proto') === 'dhcp' ? 'dhcp' : 'static');
					parts.push(W.field(T('Management address'), F.lan_proto));
				}
				parts.push(W.field(T('IPv4 address'), inp('lan_ip', '192.168.1.20', lanIp)));
				parts.push(W.field(T('Subnet mask'), inp('lan_mask', '255.255.255.0', lanMk)));
				parts.push(W.field(T('Gateway'), inp('gateway', '192.168.1.1', uci.get('network', 'lan', 'gateway') || '')));
				parts.push(W.field(T('DNS server'), inp('dns', '192.168.1.1', uci.get('network', 'lan', 'dns') || '')));
			}
			if (mode === 'router' || mode === 'wisp') {
				parts.push(W.field(T('LAN IPv4 address'), inp('lan_ip', '192.168.10.1', lanIp === '192.168.1.20' ? '192.168.10.1' : lanIp)));
				parts.push(W.field(T('Subnet mask'), inp('lan_mask', '255.255.255.0', lanMk)));
				parts.push(W.field(T('DHCP first address (host part)'), inp('dhcp_start', '100', '100', 'number')));
				parts.push(W.field(T('DHCP pool size'), inp('dhcp_limit', '150', '150', 'number')));
			}
			if (mode === 'router') {
				F.wan_proto = W.select([ [ 'dhcp', 'DHCP' ], [ 'pppoe', 'PPPoE' ], [ 'static', T('Static IP') ] ], 'dhcp');
				parts.push(W.field(T('WAN type'), F.wan_proto));
				const sub = E('div', {});
				const draw = function() {
					while (sub.firstChild) sub.removeChild(sub.firstChild);
					if (F.wan_proto.value === 'pppoe') {
						sub.appendChild(W.field(T('PPPoE username'), inp('pppoe_user', '', '')));
						sub.appendChild(W.field(T('PPPoE password'), inp('pppoe_pass', '', '', 'password')));
					} else if (F.wan_proto.value === 'static') {
						sub.appendChild(W.field(T('WAN IPv4 address'), inp('wan_ip', '', '')));
						sub.appendChild(W.field(T('WAN subnet mask'), inp('wan_mask', '255.255.255.0', '255.255.255.0')));
						sub.appendChild(W.field(T('WAN gateway'), inp('wan_gw', '', '')));
						sub.appendChild(W.field(T('DNS server'), inp('dns', '8.8.8.8', '')));
					}
				};
				F.wan_proto.addEventListener('change', draw);
				draw();
				parts.push(sub);
			}
			if (mode === 'wisp' || mode === 'bridge') {
				F.uplink_band = W.select([ [ '2g', '2.4 GHz' ], [ '5g', '5 GHz' ] ], '2g');
				parts.push(W.field(T('Uplink band'), F.uplink_band));
				parts.push(scanBox());
				parts.push(W.field(T('Uplink Wi-Fi name (SSID)'), inp('uplink_ssid', '', '')));
				parts.push(W.field(T('Uplink password'), inp('uplink_key', T('leave empty for open network'), '', 'password')));
			}
			if (mode === 'bridge') {
				F.bridge_type = W.select([ [ 'relayd', T('Relayd pseudo-bridge (works with any AP)') ], [ 'wds', T('WDS 4-address (real MAC pass-through)') ] ], 'relayd');
				parts.push(W.field(T('Bridge type'), F.bridge_type,
					T('WDS keeps client MAC addresses visible to the upstream router (MikroTik Hotspot). The upstream AP must support WDS.')));
			}
			if (mode === 'ap') {
				F.merge_wan = W.toggle(true);
				parts.push(E('label', { 'class': 'wm-check' }, [ F.merge_wan, ' ', T('Use the WAN port as a 5th LAN port') ]));
			}

			parts.push(E('h4', {}, T('Wi-Fi names (optional)')));
			parts.push(W.field('2.4 GHz SSID', inp('ssid2', uci.get('wireless', 'wrtmax_ap_2g', 'ssid') || '', '')));
			parts.push(W.field('2.4 GHz ' + T('password'), inp('key2', T('empty = keep current'), '', 'password')));
			F.open2 = W.toggle(false);
			parts.push(E('label', { 'class': 'wm-check' }, [ F.open2, ' ', T('Make 2.4 GHz open (no password)') ]));
			parts.push(W.field('5 GHz SSID', inp('ssid5', uci.get('wireless', 'wrtmax_ap_5g', 'ssid') || '', '')));
			parts.push(W.field('5 GHz ' + T('password'), inp('key5', T('empty = keep current'), '', 'password')));
			F.open5 = W.toggle(false);
			parts.push(E('label', { 'class': 'wm-check' }, [ F.open5, ' ', T('Make 5 GHz open (no password)') ]));

			parts.forEach(function(p) { dyn.appendChild(p); });
		}

		function val(id) { return F[id] ? String(F[id].value || '').trim() : ''; }

		function validate() {
			const err = [];
			if (mode === 'ap' || mode === 'bridge' || mode === 'router' || mode === 'wisp') {
				if ((mode !== 'ap' || val('lan_proto') !== 'dhcp') && !W.ipv4ok(val('lan_ip'))) err.push(T('Invalid IPv4 address'));
				if ((mode !== 'ap' || val('lan_proto') !== 'dhcp') && !W.maskok(val('lan_mask'))) err.push(T('Invalid subnet mask'));
				if (val('gateway') && !W.ipv4ok(val('gateway'))) err.push(T('Invalid gateway'));
				if (val('dns')) val('dns').split(/\s+/).forEach(function(d) { if (!W.ipv4ok(d)) err.push(T('Invalid DNS server')); });
			}
			if (mode === 'router') {
				if (val('wan_proto') === 'pppoe' && !val('pppoe_user')) err.push(T('PPPoE username is required'));
				if (val('wan_proto') === 'static' && !(W.ipv4ok(val('wan_ip')) && W.maskok(val('wan_mask')) && W.ipv4ok(val('wan_gw')))) err.push(T('Invalid static WAN settings'));
			}
			if (mode === 'wisp' || mode === 'bridge') {
				if (!val('uplink_ssid') || val('uplink_ssid').length > 32) err.push(T('Uplink SSID must be 1-32 characters'));
				if (val('uplink_key') && (val('uplink_key').length < 8 || val('uplink_key').length > 63)) err.push(T('Uplink password must be 8-63 characters'));
			}
			[ 'ssid2', 'ssid5' ].forEach(function(k) { if (val(k).length > 32) err.push(T('SSID must be 1-32 characters')); });
			[ 'key2', 'key5' ].forEach(function(k) { if (val(k) && (val(k).length < 8 || val(k).length > 63)) err.push(T('Wi-Fi password must be 8-63 characters')); });
			return err;
		}

		function collect() {
			const o = { mode: mode };
			[ 'lan_proto', 'lan_ip', 'lan_mask', 'gateway', 'dns', 'wan_proto', 'wan_ip', 'wan_mask', 'wan_gw',
			  'pppoe_user', 'pppoe_pass', 'uplink_ssid', 'uplink_key', 'uplink_band', 'bridge_type',
			  'ssid2', 'key2', 'ssid5', 'key5', 'dhcp_start', 'dhcp_limit' ].forEach(function(k) { o[k] = val(k); });
			if (F.open2 && F.open2.checked) o.key2 = '-';
			if (F.open5 && F.open5.checked) o.key5 = '-';
			if (F.merge_wan) o.merge_wan = F.merge_wan.checked ? '1' : '0';
			return o;
		}

		function doApply() {
			const o = collect();
			ui.hideModal();
			W.applyMode(o).then(function(r) {
				while (msg.firstChild) msg.removeChild(msg.firstChild);
				if (r.ok) {
					const ip = o.lan_ip || '';
					msg.appendChild(W.banner('ok', [ T('Settings applied. The router is restarting its network.'), ' ',
						ip ? [ T('Reconnect at'), ' ', E('a', { 'class': 'wm-nolang', 'href': 'http://' + ip + '/' }, 'http://' + ip + '/') ] : '' ]));
				} else {
					msg.appendChild(W.banner('bad', r.message || T('Failed')));
				}
			}).catch(function() {
				while (msg.firstChild) msg.removeChild(msg.firstChild);
				msg.appendChild(W.banner('ok', T('Connection lost while applying - this is expected when the address changes.')));
			});
		}

		const apply = W.btn(T('Apply mode'), 'cbi-button-apply', function() {
			const err = validate();
			while (msg.firstChild) msg.removeChild(msg.firstChild);
			if (err.length) { msg.appendChild(W.banner('bad', E('ul', {}, err.map(function(e) { return E('li', {}, e); })))); return; }
			ui.showModal(T('Apply this mode?'), [
				E('p', {}, T('Network and Wi-Fi will restart. You may need to reconnect using the new address.')),
				E('div', { 'class': 'right' }, [
					W.btn(T('Cancel'), '', ui.hideModal), ' ',
					W.btn(T('Apply'), 'cbi-button-positive', doApply)
				])
			]);
		});

		const undo = W.btn(T('Restore previous settings'), 'cbi-button-reset', function() {
			W.api.rollback().then(function(r) { W.notify(r.ok, r.ok ? T('Previous settings restored') : r.message); });
		});

		paintCards(); paintFields();
		return E('div', {}, [
			W.pageHeader(T('Quick Mode'), T('Choose how this router works. A backup is taken automatically.')),
			cards,
			W.card(T('Settings'), [ dyn ]),
			msg,
			E('div', { 'class': 'wm-actions' }, [ apply, ' ', undo ])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
