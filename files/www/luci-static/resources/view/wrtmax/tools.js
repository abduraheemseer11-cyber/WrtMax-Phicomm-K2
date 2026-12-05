'use strict';
'require view';
'require ui';
'require wrtmax.lib as W';

const T = W.T;

return view.extend({
	load: function() { return W.api.wifiStatus(); },

	render: function(wstat) {
		const ifs = [];
		Object.keys(wstat || {}).forEach(function(r) {
			(wstat[r].interfaces || []).forEach(function(i) { if (i.ifname) ifs.push(i.ifname); });
		});

		/* analyzer */
		const out = E('div', { 'class': 'wm-analyzer' });
		const scan = W.btn(T('Scan Wi-Fi'), 'cbi-button-action', function() {
			if (!ifs.length) { W.notify(false, T('No active Wi-Fi interface')); return; }
			out.textContent = T('Scanning…');
			Promise.all(ifs.map(function(d) { return W.api.scan(d).catch(function() { return []; }); })).then(function(all) {
				const nets = {}, perCh = {};
				all.forEach(function(res) { res.forEach(function(n) { nets[n.bssid] = n; }); });
				const list = Object.keys(nets).map(function(k) { return nets[k]; });
				list.forEach(function(n) { perCh[n.channel] = (perCh[n.channel] || 0) + 1; });
				while (out.firstChild) out.removeChild(out.firstChild);
				if (!list.length) { out.textContent = T('No networks found'); return; }
				const max = Math.max.apply(null, Object.keys(perCh).map(function(k) { return perCh[k]; }));
				out.appendChild(E('div', { 'class': 'wm-lbl' }, T('Networks per channel (choose the emptiest one)')));
				Object.keys(perCh).sort(function(a, b) { return a - b; }).forEach(function(ch) {
					out.appendChild(E('div', { 'class': 'wm-chrow' }, [
						E('span', { 'class': 'wm-nolang' }, 'ch ' + ch),
						E('div', { 'class': 'wm-chbar' }, E('i', { 'style': 'width:' + (perCh[ch] / max * 100) + '%' })),
						E('span', { 'class': 'wm-nolang' }, String(perCh[ch]))
					]));
				});
				list.sort(function(a, b) { return (b.signal || -100) - (a.signal || -100); });
				out.appendChild(E('div', { 'class': 'wm-scroll' }, E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr table-titles' }, [ 'SSID', T('Channel'), T('Signal'), T('Security') ].map(function(h) { return E('th', { 'class': 'th' }, h); }))
				].concat(list.map(function(n) {
					return E('tr', { 'class': 'tr' }, [ E('td', { 'class': 'td wm-nolang' }, n.ssid || '(hidden)'),
						E('td', { 'class': 'td wm-nolang' }, String(n.channel)), E('td', { 'class': 'td wm-nolang' }, n.signal + ' dBm'),
						E('td', { 'class': 'td wm-nolang' }, n.encryption && n.encryption.enabled ? '🔒' : '🔓') ]);
				})))));
			});
		});

		/* ping */
		const host = E('input', { 'class': 'cbi-input-text', 'value': '8.8.8.8' });
		const pout = E('pre', { 'class': 'wm-pre wm-nolang' });
		const ping = W.btn(T('Ping'), 'cbi-button-action', function() {
			pout.textContent = '…';
			W.api.ping(host.value.trim()).then(function(r) { pout.textContent = r.message || ''; });
		});

		const confirmAct = function(title, text, fn, word) {
			const typed = E('input', { 'class': 'cbi-input-text', 'placeholder': word || '' });
			ui.showModal(title, [
				E('p', {}, text),
				word ? W.field(T('Type the word below to confirm'), typed, word) : '',
				E('div', { 'class': 'right' }, [ W.btn(T('Cancel'), '', ui.hideModal), ' ',
					W.btn(T('Confirm'), 'cbi-button-negative', function() {
						if (word && typed.value.trim() !== word) { W.notify(false, T('Confirmation word does not match')); return; }
						ui.hideModal(); fn();
					}) ])
			]);
		};

		return E('div', {}, [
			W.pageHeader(T('Tools'), T('Wi-Fi analyzer, diagnostics and maintenance')),
			W.card(T('Wi-Fi analyzer'), [ scan, out ]),
			W.card(T('Ping'), [ E('div', { 'class': 'wm-inline' }, [ host, ping ]), pout ]),
			W.card(T('Maintenance'), [
				E('div', { 'class': 'wm-actions' }, [
					E('a', { 'class': 'cbi-button cbi-button-action', 'href': L.url('admin/system/flash') }, T('Backup & firmware upgrade')), ' ',
					W.btn(T('Restore previous quick-mode settings'), '', function() {
						W.api.rollback().then(function(r) { W.notify(r.ok, r.ok ? T('Previous settings restored') : r.message); }); }), ' ',
					W.btn(T('Reboot'), 'cbi-button-reset', function() {
						confirmAct(T('Reboot the router?'), T('The router will be unreachable for about a minute.'),
							function() { W.api.reboot().then(function(r) { W.notify(r.ok, r.message); }); }); }), ' ',
					W.btn(T('Factory reset'), 'cbi-button-negative', function() {
						confirmAct(T('Reset to WrtMax defaults?'), T('All settings are erased and the WrtMax defaults are restored (192.168.1.20, open Wi-Fi AbduRaheem_2G / AbduRaheem_5G).'),
							function() { W.api.factoryReset().then(function(r) { W.notify(r.ok, r.message); }); }, 'RESET'); })
				])
			])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
