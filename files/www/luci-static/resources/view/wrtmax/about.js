'use strict';
'require view';
'require wrtmax.lib as W';

const T = W.T;

return view.extend({
	load: function() { return W.api.status(); },

	render: function(st) {
		const feats = [
			'Bilingual Arabic / English control center',
			'Quick modes: Access Point, WISP / Repeater, Home Router, Wireless Bridge',
			'Super Channel country CT: channels 1-14 and 36-177, up to 27 dBm',
			'Fast roaming 802.11r/k/v and 802.11s mesh',
			'Per-client bandwidth limits (HTB + fq_codel)',
			'Millisecond Layer-2 loop guard with port isolation',
			'Rogue DHCP, ARP spoofing and NetCut shield',
			'MikroTik Winbox neighbor discovery (MNDP)',
			'Connectivity watchdog and low-RAM guard',
			'Software flow offloading tuned for 64 MB RAM'
		];
		return E('div', {}, [
			E('div', { 'class': 'wm-hero wm-hero-big' }, [
				E('img', { 'src': '/luci-static/wrtmax/logo.png', 'alt': 'WrtMax', 'class': 'wm-nolang' }),
				E('div', {}, [
					E('h2', { 'class': 'wm-nolang' }, 'WrtMax Firmware Solutions'),
					E('p', {}, T('Technical support')),
					E('a', { 'class': 'wm-phone wm-nolang', 'href': 'tel:776538297' }, '📞 776 538 297')
				])
			]),
			W.card(T('Firmware'), [
				W.kv(T('Version'), E('span', { 'class': 'wm-nolang' }, st.firmware || '')),
				W.kv(T('Device'), E('span', { 'class': 'wm-nolang' }, st.model || '')),
				W.kv(T('Hostname'), E('span', { 'class': 'wm-nolang' }, st.hostname || '')),
				W.kv(T('Web interface'), E('span', { 'class': 'wm-nolang' }, 'HTTP :80 ' ))
			]),
			W.card(T('Features'), [ E('ul', { 'class': 'wm-feats' }, feats.map(function(f) { return E('li', {}, T(f)); })) ]),
			W.card(T('Help'), [
				E('p', {}, T('Quick Mode changes how the router works and keeps an automatic backup you can restore.')),
				E('p', {}, T('A long press on the Reset button restores the WrtMax factory defaults.')),
				E('p', {}, T('Wi-Fi settings such as Super Channel must follow the radio regulations of your country.')),
				E('p', {}, [ T('Need help? Call'), ' ', E('b', { 'class': 'wm-nolang' }, '776 538 297') ])
			])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
