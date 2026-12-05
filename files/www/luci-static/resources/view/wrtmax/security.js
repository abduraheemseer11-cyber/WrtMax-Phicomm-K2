'use strict';
'require view';
'require uci';
'require poll';
'require ui';
'require wrtmax.lib as W';

const T = W.T;

const LABELS = {
	'blocked-mac': 'Blocked devices',
	'dhcp-guard-wifi': 'Rogue DHCP offers from Wi-Fi',
	'dhcp-guard-wired': 'Rogue DHCP offers from wired devices',
	'arp-guard-router': 'ARP spoofing of the router address',
	'arp-guard-gateway': 'ARP spoofing of the gateway (NetCut)',
	'arp-flood': 'ARP floods'
};

return view.extend({
	load: function() { return Promise.all([ uci.load('wrtmax'), W.api.shieldStatus(), W.api.clients() ]); },

	render: function(data) {
		const g = function(o, d) { const v = uci.get('wrtmax', 'shield', o); return v == null ? d : v; };
		const en = W.toggle(g('enabled', '1') !== '0');
		const dhcp = W.toggle(g('dhcp_guard', '1') === '1');
		const arp = W.toggle(g('arp_guard', '1') === '1');
		const flood = W.toggle(g('arp_flood', '1') === '1');
		const trusted = E('input', { 'class': 'cbi-input-text', 'value': g('trusted_dhcp', ''), 'placeholder': 'aa:bb:cc:dd:ee:ff' });
		const gwip = E('input', { 'class': 'cbi-input-text', 'value': g('gw_ip', ''), 'placeholder': T('automatic') });
		const gwmac = E('input', { 'class': 'cbi-input-text', 'value': g('gw_mac', ''), 'placeholder': T('automatic') });
		const stBox = E('div', {});
		const blkBox = E('div', {});

		function paintStatus(st) {
			while (stBox.firstChild) stBox.removeChild(stBox.firstChild);
			stBox.appendChild(W.kv(T('Shield status'), E('span', { 'class': st.active ? 'wm-ok' : 'wm-off' }, st.active ? T('Active') : T('Inactive'))));
			(st.counters || []).forEach(function(c) {
				stBox.appendChild(W.kv(T(LABELS[c.name] || c.name), E('span', { 'class': 'wm-nolang' }, c.packets + ' pkt')));
			});
		}
		function paintBlocked(cl) {
			while (blkBox.firstChild) blkBox.removeChild(blkBox.firstChild);
			const list = cl.blocked || [];
			if (!list.length) blkBox.appendChild(E('em', {}, T('No blocked devices')));
			list.forEach(function(b) {
				blkBox.appendChild(E('div', { 'class': 'wm-kv' }, [
					E('span', { 'class': 'wm-nolang' }, b.mac + (b.name ? '  (' + b.name + ')' : '')),
					W.btn(T('Unblock'), 'cbi-button-positive', function() {
						W.api.blockSet(b.mac, b.name || '', '0').then(function() { return W.api.clients(); }).then(paintBlocked); })
				]));
			});
		}
		paintStatus(data[1]); paintBlocked(data[2]);

		const newMac = E('input', { 'class': 'cbi-input-text', 'placeholder': 'aa:bb:cc:dd:ee:ff' });
		const addBlock = W.btn(T('Block'), 'cbi-button-negative', function() {
			if (!W.macok(newMac.value.trim())) { W.notify(false, T('Invalid MAC address')); return; }
			W.api.blockSet(newMac.value.trim(), '', '1').then(function() { newMac.value = ''; return W.api.clients(); }).then(paintBlocked);
		});

		const save = W.btn(T('Save & apply'), 'cbi-button-apply', function() {
			const tl = trusted.value.trim().split(/[\s,]+/).filter(Boolean);
			for (let i = 0; i < tl.length; i++) if (!W.macok(tl[i])) { W.notify(false, T('Invalid MAC address')); return; }
			if (gwip.value.trim() && !W.ipv4ok(gwip.value.trim())) { W.notify(false, T('Invalid IPv4 address')); return; }
			if (gwmac.value.trim() && !W.macok(gwmac.value.trim())) { W.notify(false, T('Invalid MAC address')); return; }
			const ops = [
				'set wrtmax.shield=shield',
				'set wrtmax.shield.enabled=' + (en.checked ? '1' : '0'),
				'set wrtmax.shield.dhcp_guard=' + (dhcp.checked ? '1' : '0'),
				'set wrtmax.shield.arp_guard=' + (arp.checked ? '1' : '0'),
				'set wrtmax.shield.arp_flood=' + (flood.checked ? '1' : '0'),
				'set wrtmax.shield.trusted_dhcp=' + tl.join(' '),
				'set wrtmax.shield.gw_ip=' + gwip.value.trim(),
				'set wrtmax.shield.gw_mac=' + gwmac.value.trim()
			];
			W.api.uciBatch(ops, '').then(function() { return W.api.svcApply('wrtmax-shield'); })
				.then(function() { return W.api.shieldStatus(); }).then(function(st) { paintStatus(st); W.notify(true, T('Shield updated')); });
		});

		poll.add(function() { return W.api.shieldStatus().then(paintStatus); }, 8);

		return E('div', {}, [
			W.pageHeader(T('Network Shield'), T('Protection against rogue DHCP servers, ARP spoofing and NetCut')),
			W.card(T('Protection'), [
				stBox,
				E('label', { 'class': 'wm-check' }, [ en, ' ', T('Enable network shield') ]),
				E('label', { 'class': 'wm-check' }, [ dhcp, ' ', T('Block rogue DHCP servers') ]),
				E('label', { 'class': 'wm-check' }, [ arp, ' ', T('Block ARP spoofing (router and gateway address)') ]),
				E('label', { 'class': 'wm-check' }, [ flood, ' ', T('Limit ARP floods per device') ]),
				W.field(T('Trusted DHCP server MAC addresses (wired side)'), trusted, T('Separate several addresses with spaces. Empty = do not filter wired DHCP.')),
				W.field(T('Gateway IP (optional)'), gwip),
				W.field(T('Gateway MAC (optional)'), gwmac, T('Pin the real gateway MAC so NetCut cannot impersonate it. Automatic detection uses the current ARP entry.')),
				E('div', { 'class': 'wm-actions' }, save)
			]),
			W.card(T('Blocked devices'), [ blkBox,
				E('div', { 'class': 'wm-inline' }, [ newMac, addBlock ]) ]),
			W.card(T('Management access'), [
				W.kv(T('Web interface'), E('span', { 'class': 'wm-ok' }, 'HTTP :80')),
				W.kv('SSH :22', E('span', { 'class': 'wm-off' }, T('Removed and blocked'))),
				W.kv('HTTPS :443', E('span', { 'class': 'wm-off' }, T('Removed and blocked'))),
				E('small', {}, T('Because the web interface is plain HTTP, set an administrator password and avoid using it over untrusted Wi-Fi.'))
			])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
