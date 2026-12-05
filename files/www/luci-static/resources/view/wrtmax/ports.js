'use strict';
'require view';
'require uci';
'require poll';
'require ui';
'require wrtmax.lib as W';

const T = W.T;

return view.extend({
	load: function() {
		return Promise.all([ W.api.sw(), W.api.lgStatus(), uci.load('wrtmax') ]);
	},

	render: function(data) {
		const sw = data[0];
		const mode = uci.get('wrtmax', 'mode', 'name') || 'ap';
		const lgBox = E('div', {});
		const portsBox = E('div', { 'class': 'wm-ports' });

		function paintPorts(s) {
			while (portsBox.firstChild) portsBox.removeChild(portsBox.firstChild);
			(s.ports || []).forEach(function(p) {
				portsBox.appendChild(E('div', { 'class': 'wm-port ' + (p.isolated ? 'wm-iso' : (p.link ? 'wm-up' : 'wm-down')) }, [
					E('b', { 'class': 'wm-nolang' }, String(p.port)),
					E('span', {}, p.role === 'wan' ? T('WAN') : T('LAN')),
					E('small', { 'class': 'wm-nolang' }, p.isolated ? '⛔' : (p.link ? (p.speed || 'up').replace('baseT', '') : '—'))
				]));
			});
			if (!(s.ports || []).length) portsBox.appendChild(E('em', {}, T('Switch information not available')));
		}

		function paintLg(st) {
			while (lgBox.firstChild) lgBox.removeChild(lgBox.firstChild);
			lgBox.appendChild(W.kv(T('Guard status'), E('span', { 'class': st.running ? 'wm-ok' : 'wm-off' }, st.running ? T('Running') : T('Stopped'))));
			lgBox.appendChild(W.kv(T('Loops detected'), E('span', { 'class': 'wm-nolang' }, String(st.loops || 0))));
			lgBox.appendChild(W.kv(T('Isolated ports'), E('span', { 'class': 'wm-nolang' }, (st.isolated || []).length ? st.isolated.join(', ') : '—')));
			lgBox.appendChild(W.kv(T('Uplink (protected) ports'), E('span', { 'class': 'wm-nolang' }, (st.uplink || []).length ? st.uplink.join(', ') : '—')));
			if ((st.isolated || []).length)
				lgBox.appendChild(W.banner('bad', T('A loop was detected and a port was isolated. Remove the looping cable, then press the reset button.')));
			if ((st.events || []).length) {
				lgBox.appendChild(E('pre', { 'class': 'wm-pre wm-nolang' }, st.events.slice().reverse().map(function(e) {
					const sp = e.indexOf(' ');
					return new Date(Number(e.slice(0, sp)) * 1000).toLocaleTimeString() + '  ' + e.slice(sp + 1);
				}).join('\n')));
			}
		}

		/* merge WAN toggle */
		const merge = W.toggle(!!sw.merged);
		merge.disabled = (mode === 'router' || mode === 'wisp');
		const mergeBtn = W.btn(T('Apply port layout'), 'cbi-button-apply', function() {
			W.api.portsSet(merge.checked ? '1' : '0').then(function(r) {
				W.notify(r.ok, r.ok ? T('Port layout applied. The network is restarting.') : r.message);
			});
		});
		mergeBtn.disabled = merge.disabled;

		/* loop guard config */
		const lgOn = W.toggle(uci.get('wrtmax', 'loopguard', 'enabled') !== '0');
		const iv = E('input', { 'type': 'number', 'min': '50', 'max': '5000', 'class': 'cbi-input-text', 'value': uci.get('wrtmax', 'loopguard', 'interval') || '200' });
		const mx = E('input', { 'type': 'number', 'min': '1', 'max': '8', 'class': 'cbi-input-text', 'value': uci.get('wrtmax', 'loopguard', 'max_isolate') || '2' });
		const rc = E('input', { 'type': 'number', 'min': '0', 'max': '86400', 'class': 'cbi-input-text', 'value': uci.get('wrtmax', 'loopguard', 'auto_recover') || '0' });
		const upSel = (uci.get('wrtmax', 'loopguard', 'uplink_ports') || '').split(/\s+/).filter(Boolean);
		const upBoxes = (sw.ports || []).map(function(p) {
			const c = W.toggle(upSel.indexOf(String(p.port)) >= 0 || (!upSel.length && p.role === 'wan'));
			c.dataset.port = p.port;
			return E('label', { 'class': 'wm-check' }, [ c, ' ', T('Port'), ' ', E('span', { 'class': 'wm-nolang' }, String(p.port)) ]);
		});

		const saveLg = W.btn(T('Save loop guard'), 'cbi-button-apply', function() {
			const ups = [];
			upBoxes.forEach(function(l) { const c = l.querySelector('input'); if (c.checked) ups.push(c.dataset.port); });
			const ops = [
				'set wrtmax.loopguard=loopguard',
				'set wrtmax.loopguard.enabled=' + (lgOn.checked ? '1' : '0'),
				'set wrtmax.loopguard.interval=' + (parseInt(iv.value, 10) || 200),
				'set wrtmax.loopguard.max_isolate=' + (parseInt(mx.value, 10) || 2),
				'set wrtmax.loopguard.auto_recover=' + (parseInt(rc.value, 10) || 0),
				'set wrtmax.loopguard.uplink_ports=' + ups.join(' ')
			];
			W.api.uciBatch(ops, '').then(function() { return W.api.svcApply('wrtmax-loopguard'); }).then(function(r) {
				W.notify(r.ok, T('Loop guard updated'));
			});
		});

		const reset = W.btn(T('Reset isolated port'), 'cbi-button-negative', function() {
			W.api.lgReset().then(function(st) { paintLg(st); W.notify(true, T('Isolated ports re-enabled')); });
		});

		paintPorts(sw); paintLg(data[1]);
		poll.add(function() {
			return Promise.all([ W.api.sw(), W.api.lgStatus() ]).then(function(d) { paintPorts(d[0]); paintLg(d[1]); });
		}, 4);

		return E('div', {}, [
			W.pageHeader(T('Ports & Loop Guard'), T('Switch layout and millisecond Layer-2 loop protection')),
			W.card(T('Switch ports'), [ portsBox ]),
			W.card(T('Port layout'), [
				E('label', { 'class': 'wm-check' }, [ merge, ' ', T('Use the WAN port as a 5th LAN port') ]),
				mode === 'router' || mode === 'wisp' ? E('small', {}, T('Not available in Router / WISP mode.')) : '',
				E('div', { 'class': 'wm-actions' }, mergeBtn)
			]),
			W.card(T('Loop guard'), [
				lgBox,
				E('label', { 'class': 'wm-check' }, [ lgOn, ' ', T('Enable loop guard') ]),
				W.field(T('Probe interval (ms)'), iv),
				W.field(T('Maximum ports to isolate'), mx),
				W.field(T('Auto re-enable after (seconds, 0 = manual)'), rc),
				E('div', { 'class': 'wm-lbl' }, T('Designated uplink ports (never isolated)')),
				E('div', { 'class': 'wm-checks' }, upBoxes),
				E('div', { 'class': 'wm-actions' }, [ saveLg, ' ', reset ])
			])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
