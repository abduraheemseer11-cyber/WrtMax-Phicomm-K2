'use strict';
'require view';
'require poll';
'require ui';
'require wrtmax.lib as W';

const T = W.T;

return view.extend({
	load: function() { return Promise.all([ W.api.clients(), W.api.qosList() ]); },

	render: function(data) {
		const self = this;
		const wrap = E('div', {});

		function limitDialog(c) {
			const by = W.select([ [ 'mac', T('MAC address (follows the device)') ], [ 'ip', T('IP address') ] ], 'mac');
			const dv = E('input', { 'type': 'number', 'min': '0', 'class': 'cbi-input-text', 'value': c.down_kbps >= 1000 ? c.down_kbps / 1000 : c.down_kbps });
			const du = W.select([ [ '1', 'Kbps' ], [ '1000', 'Mbps' ] ], c.down_kbps >= 1000 ? '1000' : '1');
			const uv = E('input', { 'type': 'number', 'min': '0', 'class': 'cbi-input-text', 'value': c.up_kbps >= 1000 ? c.up_kbps / 1000 : c.up_kbps });
			const uu = W.select([ [ '1', 'Kbps' ], [ '1000', 'Mbps' ] ], c.up_kbps >= 1000 ? '1000' : '1');
			const nm = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': c.hostname || '', 'maxlength': '40' });
			ui.showModal(T('Bandwidth limit') + ' - ' + (c.hostname || c.mac), [
				W.field(T('Name'), nm),
				W.field(T('Limit by'), by),
				W.field(T('Download limit (0 = unlimited)'), E('div', { 'class': 'wm-inline' }, [ dv, du ])),
				W.field(T('Upload limit (0 = unlimited)'), E('div', { 'class': 'wm-inline' }, [ uv, uu ])),
				E('div', { 'class': 'right' }, [
					W.btn(T('Cancel'), '', ui.hideModal), ' ',
					W.btn(T('Save'), 'cbi-button-positive', function() {
						const target = by.value === 'ip' ? c.ip : c.mac;
						if (!target) { W.notify(false, T('This client has no IP address yet')); return; }
						const d = Math.round(Number(dv.value) * Number(du.value)), u = Math.round(Number(uv.value) * Number(uu.value));
						if (isNaN(d) || isNaN(u) || d < 0 || u < 0 || d > 1000000 || u > 1000000) { W.notify(false, T('Invalid limit')); return; }
						W.api.qosSet(target, nm.value, String(d), String(u)).then(function(r) {
							ui.hideModal(); W.notify(r.ok, r.ok ? T('Limit saved') : r.message); refresh();
						});
					})
				])
			]);
		}

		function toggleBlock(c) {
			W.api.blockSet(c.mac, c.hostname || '', c.blocked ? '0' : '1').then(function(r) {
				W.notify(r.ok, c.blocked ? T('Client unblocked') : T('Client blocked')); refresh();
			});
		}

		function paint(d) {
			const cl = d[0].clients || [], rules = d[1].rules || [], blk = d[0].blocked || [];
			while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
			const rows = cl.map(function(c) {
				return E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td' }, [ E('b', { 'class': 'wm-nolang' }, c.hostname || '—'), E('br'), E('small', { 'class': 'wm-nolang' }, c.mac) ]),
					E('td', { 'class': 'td wm-nolang' }, c.ip || '—'),
					E('td', { 'class': 'td wm-nolang' }, c.iface === 'LAN' ? 'LAN' : c.iface + ' ' + (c.signal ? c.signal + ' dBm' : '')),
					E('td', { 'class': 'td wm-nolang' }, '▼ ' + W.fmtLimit(c.down_kbps) + ' ▲ ' + W.fmtLimit(c.up_kbps)),
					E('td', { 'class': 'td' }, [
						W.btn(T('Limit'), 'cbi-button-action', function() { limitDialog(c); }), ' ',
						W.btn(c.blocked ? T('Unblock') : T('Block'), c.blocked ? 'cbi-button-positive' : 'cbi-button-negative', function() { toggleBlock(c); })
					])
				]);
			});
			wrap.appendChild(W.card(T('Connected clients') + ' (' + cl.length + ')', [
				E('div', { 'class': 'wm-scroll' }, E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr table-titles' }, [ T('Device'), 'IP', T('Link'), T('Limits'), T('Actions') ].map(function(h) { return E('th', { 'class': 'th' }, h); }))
				].concat(rows.length ? rows : [ E('tr', {}, E('td', { 'colspan': '5' }, E('em', {}, T('No clients connected')))) ])))
			]));
			wrap.appendChild(W.card(T('Bandwidth rules'), [
				E('div', { 'class': 'wm-scroll' }, E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr table-titles' }, [ T('Target'), T('Name'), T('Download'), T('Upload'), '' ].map(function(h) { return E('th', { 'class': 'th' }, h); }))
				].concat(rules.length ? rules.map(function(r) {
					return E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td wm-nolang' }, r.target), E('td', { 'class': 'td wm-nolang' }, r.name || ''),
						E('td', { 'class': 'td wm-nolang' }, W.fmtLimit(r.down_kbps)), E('td', { 'class': 'td wm-nolang' }, W.fmtLimit(r.up_kbps)),
						E('td', { 'class': 'td' }, W.btn(T('Delete'), 'cbi-button-remove', function() {
							W.api.qosDel(r.target).then(function() { refresh(); }); }))
					]);
				}) : [ E('tr', {}, E('td', { 'colspan': '5' }, E('em', {}, T('No bandwidth rules'))))])))
				,
				E('small', {}, T('Limits use HTB + fq_codel. Wi-Fi clients are always shaped; wired devices are shaped only in Router / WISP mode, because in AP mode wired traffic is switched in hardware.'))
			]));
			if (blk.length) {
				wrap.appendChild(W.card(T('Blocked devices'), blk.map(function(b) {
					return E('div', { 'class': 'wm-kv' }, [
						E('span', { 'class': 'wm-nolang' }, b.mac + (b.name ? '  (' + b.name + ')' : '')),
						W.btn(T('Unblock'), 'cbi-button-positive', function() {
							W.api.blockSet(b.mac, b.name || '', '0').then(function() { refresh(); }); })
					]);
				})));
			}
		}

		function refresh() { return Promise.all([ W.api.clients(), W.api.qosList() ]).then(paint); }
		paint(data);
		poll.add(refresh, 10);

		return E('div', {}, [ W.pageHeader(T('Clients & Bandwidth'), T('Per-client download/upload limits and device blocking')), wrap ]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
