'use strict';
'require view';
'require poll';
'require wrtmax.lib as W';

const T = W.T;
const HIST = 36;

return view.extend({
	rxHist: [], txHist: [], last: null,

	load: function() {
		return Promise.all([ W.api.status(), W.api.sw() ]);
	},

	spark: function(arr, cls) {
		const max = Math.max.apply(null, arr.concat([ 1 ]));
		const cols = [];
		for (let i = 0; i < HIST; i++) {
			const v = arr[i - (HIST - arr.length)] || 0;
			cols.push(E('i', { 'class': cls, 'style': 'height:' + Math.max(2, Math.round(v / max * 100)) + '%' }));
		}
		return E('div', { 'class': 'wm-spark' }, cols);
	},

	portsView: function(sw) {
		const ports = (sw.ports || []).map(function(p) {
			let cls = 'wm-port ' + (p.link ? 'wm-up' : 'wm-down');
			if (p.isolated) cls = 'wm-port wm-iso';
			return E('div', { 'class': cls }, [
				E('b', { 'class': 'wm-nolang' }, String(p.port)),
				E('span', {}, p.role === 'wan' ? T('WAN') : T('LAN')),
				E('small', { 'class': 'wm-nolang' }, p.isolated ? '⛔' : (p.link ? (p.speed || 'up').replace('baseT', '') : '—'))
			]);
		});
		return E('div', { 'class': 'wm-ports' }, ports.length ? ports : E('em', {}, T('Switch information not available')));
	},

	render: function(data) {
		const self = this;
		const st = data[0], sw = data[1];
		const body = E('div', { 'class': 'wm-dash' });

		const warn = st.no_password ? W.banner('warn',
			[ T('No administrator password is set.'), ' ',
			  E('a', { 'href': L.url('admin/system/admin') }, T('Set a password now')) ]) : '';

		const root = E('div', {}, [ body ]);
		function paint(st, sw) {
			const memUsed = st.mem_total - st.mem_avail;
			const memPct = st.mem_total ? memUsed / st.mem_total * 100 : 0;
			const ctPct = st.conntrack_max ? st.conntrack / st.conntrack_max * 100 : 0;
			const temp = st.temp_mc >= 0 ? (st.temp_mc / 1000).toFixed(1) + ' °C' : T('n/a');
			const rxr = self.rxHist.length ? self.rxHist[self.rxHist.length - 1] : 0;
			const txr = self.txHist.length ? self.txHist[self.txHist.length - 1] : 0;
			const tot = (st.clients_2g || 0) + (st.clients_5g || 0);

			const hero = E('div', { 'class': 'wm-hero' }, [
				E('img', { 'src': '/luci-static/wrtmax/logo.png', 'alt': 'WrtMax', 'class': 'wm-nolang' }),
				E('div', {}, [
					E('h2', { 'class': 'wm-nolang' }, 'WrtMax Firmware Solutions'),
					E('p', {}, T('Technical support')),
					E('a', { 'class': 'wm-phone wm-nolang', 'href': 'tel:776538297' }, '📞 776 538 297')
				])
			]);

			const sys = W.card(T('System'), [
				W.kv(T('Model'), E('span', { 'class': 'wm-nolang' }, st.model)),
				W.kv(T('Hostname'), E('span', { 'class': 'wm-nolang' }, st.hostname)),
				W.kv(T('Firmware'), E('span', { 'class': 'wm-nolang' }, st.firmware)),
				W.kv(T('Uptime'), E('span', { 'class': 'wm-nolang' }, W.fmtUptime(st.uptime))),
				W.kv(T('Operating mode'), T({ ap: 'Access Point', router: 'Home Router', wisp: 'WISP / Repeater', bridge: 'Wireless Bridge' }[st.mode] || 'Access Point')),
				W.kv(T('LAN address'), E('span', { 'class': 'wm-nolang' }, st.lan_ip || '-')),
				W.kv(T('Wi-Fi country'), E('span', { 'class': 'wm-nolang' }, st.country || '-'))
			]);

			const res = W.card(T('CPU & Memory'), [
				W.kv(T('CPU load (1/5/15 min)'), E('span', { 'class': 'wm-nolang' }, [ st.load1, st.load5, st.load15 ].join(' / '))),
				W.kv(T('CPU temperature'), E('span', { 'class': 'wm-nolang' }, temp)),
				E('div', { 'class': 'wm-lbl' }, T('RAM usage')),
				W.bar(memPct, Math.round(memUsed / 1024) + ' / ' + Math.round(st.mem_total / 1024) + ' MB'),
				E('div', { 'class': 'wm-lbl' }, T('Connections')),
				W.bar(ctPct, st.conntrack + ' / ' + st.conntrack_max)
			]);

			const net = W.card(T('Live traffic'), [
				E('div', { 'class': 'wm-lbl' }, [ '▼ RX ', E('b', { 'class': 'wm-nolang' }, W.fmtRate(rxr)) ]),
				self.spark(self.rxHist, 'wm-rx'),
				E('div', { 'class': 'wm-lbl' }, [ '▲ TX ', E('b', { 'class': 'wm-nolang' }, W.fmtRate(txr)) ]),
				self.spark(self.txHist, 'wm-tx'),
				W.kv(T('Total received'), E('span', { 'class': 'wm-nolang' }, W.fmtBytes(st.rx_bytes))),
				W.kv(T('Total sent'), E('span', { 'class': 'wm-nolang' }, W.fmtBytes(st.tx_bytes)))
			]);

			const swc = W.card(T('Switch ports'), [ self.portsView(sw) ]);

			const cl = W.card(T('Wi-Fi clients'), [
				E('div', { 'class': 'wm-bignum wm-nolang' }, String(tot)),
				W.kv('2.4 GHz', E('span', { 'class': 'wm-nolang' }, String(st.clients_2g || 0))),
				W.bar(tot ? (st.clients_2g || 0) / tot * 100 : 0, String(st.clients_2g || 0)),
				W.kv('5 GHz', E('span', { 'class': 'wm-nolang' }, String(st.clients_5g || 0))),
				W.bar(tot ? (st.clients_5g || 0) / tot * 100 : 0, String(st.clients_5g || 0))
			]);

			const acc = W.card(T('Access policy'), [
				W.kv(T('Web interface'), E('span', { 'class': 'wm-ok' }, 'HTTP :80')),
				W.kv('SSH :22', E('span', { 'class': 'wm-off' }, T('Disabled'))),
				W.kv('HTTPS :443', E('span', { 'class': 'wm-off' }, T('Disabled')))
			]);

			while (body.firstChild) body.removeChild(body.firstChild);
			body.appendChild(hero);
			[ sys, res, net, swc, cl, acc ].forEach(function(c) { body.appendChild(c); });
		}

		paint(st, sw);

		poll.add(function() {
			return Promise.all([ W.api.status(), W.api.sw() ]).then(function(d) {
				const s = d[0], now = Date.now();
				if (self.last) {
					const dt = (now - self.last.t) / 1000;
					const drx = Math.max(0, Number(s.rx_bytes) - self.last.rx) / dt;
					const dtx = Math.max(0, Number(s.tx_bytes) - self.last.tx) / dt;
					self.rxHist.push(drx); self.txHist.push(dtx);
					if (self.rxHist.length > HIST) { self.rxHist.shift(); self.txHist.shift(); }
				}
				self.last = { t: now, rx: Number(s.rx_bytes), tx: Number(s.tx_bytes) };
				paint(s, d[1]);
			});
		}, 3);

		return E('div', {}, [ W.pageHeader(T('Dashboard'), T('Phicomm K2 control center')), warn, root ]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
