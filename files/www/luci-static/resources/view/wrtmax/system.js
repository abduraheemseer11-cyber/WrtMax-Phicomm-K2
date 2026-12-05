'use strict';
'require view';
'require uci';
'require poll';
'require wrtmax.lib as W';

const T = W.T;

return view.extend({
	load: function() { return Promise.all([ uci.load('wrtmax'), W.api.cpuStatus(), W.api.status() ]); },

	render: function(data) {
		const cpu = data[1], st = data[2];
		const g = function(s, o, d) { const v = uci.get('wrtmax', s, o); return v == null ? d : v; };

		/* CPU governor */
		const govs = (cpu.available || 'performance ondemand powersave schedutil').split(/\s+/).filter(Boolean);
		const gov = W.select(govs, cpu.governor || 'ondemand');
		const cpuInfo = E('div', {});
		function paintCpu(c) {
			while (cpuInfo.firstChild) cpuInfo.removeChild(cpuInfo.firstChild);
			cpuInfo.appendChild(W.kv(T('Mode'), c.mode === 'native' ? T('Hardware frequency scaling') : T('Emulated profile (fixed-frequency SoC)')));
			cpuInfo.appendChild(W.kv(T('Active governor'), E('span', { 'class': 'wm-nolang' }, c.governor || '-')));
			if (c.freq_khz) cpuInfo.appendChild(W.kv(T('CPU frequency'), E('span', { 'class': 'wm-nolang' }, Math.round(c.freq_khz / 1000) + ' MHz')));
			cpuInfo.appendChild(W.kv('netdev_budget / dev_weight', E('span', { 'class': 'wm-nolang' }, (c.netdev_budget || '-') + ' / ' + (c.dev_weight || '-'))));
		}
		paintCpu(cpu);
		const saveCpu = W.btn(T('Apply governor'), 'cbi-button-apply', function() {
			W.api.uciBatch([ 'set wrtmax.cpugov=cpugov', 'set wrtmax.cpugov.governor=' + gov.value ], '')
				.then(function() { return W.api.svcApply('wrtmax-cpugov'); })
				.then(function() { return W.api.cpuStatus(); })
				.then(function(c) { paintCpu(c); W.notify(true, T('Governor applied')); });
		});

		/* Watchdog */
		const wdOn = W.toggle(g('watchdog', 'enabled', '1') === '1');
		const wdHost = E('input', { 'class': 'cbi-input-text', 'value': g('watchdog', 'host', ''), 'placeholder': T('default gateway') });
		const wdN = E('input', { 'type': 'number', 'min': '2', 'max': '120', 'class': 'cbi-input-text', 'value': g('watchdog', 'fail_network', '5') });
		const wdR = E('input', { 'type': 'number', 'min': '3', 'max': '240', 'class': 'cbi-input-text', 'value': g('watchdog', 'fail_reboot', '12') });
		const wdRam = W.toggle(g('watchdog', 'ram_guard', '1') === '1');
		const saveWd = W.btn(T('Save watchdog'), 'cbi-button-apply', function() {
			const h = wdHost.value.trim();
			if (h && !/^[A-Za-z0-9._-]{1,64}$/.test(h)) { W.notify(false, T('Invalid host')); return; }
			const n = parseInt(wdN.value, 10), r = parseInt(wdR.value, 10);
			if (!(n >= 2) || !(r > n)) { W.notify(false, T('Reboot threshold must be larger than the network restart threshold')); return; }
			W.api.uciBatch([ 'set wrtmax.watchdog=watchdog', 'set wrtmax.watchdog.enabled=' + (wdOn.checked ? '1' : '0'),
				'set wrtmax.watchdog.host=' + h, 'set wrtmax.watchdog.fail_network=' + n, 'set wrtmax.watchdog.fail_reboot=' + r,
				'set wrtmax.watchdog.ram_guard=' + (wdRam.checked ? '1' : '0') ], '')
				.then(function() { W.notify(true, T('Watchdog saved')); });
		});

		/* MNDP */
		const mOn = W.toggle(g('mndp', 'enabled', '1') === '1');
		const mId = E('input', { 'class': 'cbi-input-text', 'value': g('mndp', 'identity', ''), 'placeholder': st.hostname || 'WrtMax-K2', 'maxlength': '40' });
		const mIv = E('input', { 'type': 'number', 'min': '5', 'max': '600', 'class': 'cbi-input-text', 'value': g('mndp', 'interval', '30') });
		const saveM = W.btn(T('Save discovery'), 'cbi-button-apply', function() {
			W.api.uciBatch([ 'set wrtmax.mndp=mndp', 'set wrtmax.mndp.enabled=' + (mOn.checked ? '1' : '0'),
				'set wrtmax.mndp.identity=' + mId.value.trim().replace(/[\r\n]/g, ''), 'set wrtmax.mndp.interval=' + (parseInt(mIv.value, 10) || 30) ], '')
				.then(function() { return W.api.svcApply('wrtmax-mndp'); })
				.then(function() { W.notify(true, T('Discovery updated')); });
		});

		poll.add(function() { return W.api.cpuStatus().then(paintCpu); }, 10);

		const memUsed = st.mem_total - st.mem_avail;
		return E('div', {}, [
			W.pageHeader(T('Power & Watchdog'), T('CPU profile, connectivity watchdog and MikroTik discovery')),
			W.card(T('CPU governor'), [ cpuInfo, W.field(T('Governor'), gov), E('div', { 'class': 'wm-actions' }, saveCpu),
				E('small', {}, T('Independent of Wi-Fi driver settings.')) ]),
			W.card(T('Memory tuning (64 MB)'), [
				E('div', { 'class': 'wm-lbl' }, T('RAM usage')),
				W.bar(st.mem_total ? memUsed / st.mem_total * 100 : 0, Math.round(memUsed / 1024) + ' / ' + Math.round(st.mem_total / 1024) + ' MB'),
				W.kv('vm.min_free_kbytes', E('span', { 'class': 'wm-nolang' }, '4096')),
				W.kv('nf_conntrack_max', E('span', { 'class': 'wm-nolang' }, '8192')),
				W.kv('vfs_cache_pressure', E('span', { 'class': 'wm-nolang' }, '150')),
				W.kv(T('Flow offloading'), E('span', { 'class': 'wm-ok' }, T('Enabled (software)')))
			]),
			W.card(T('Watchdog'), [
				E('label', { 'class': 'wm-check' }, [ wdOn, ' ', T('Enable connectivity watchdog') ]),
				W.field(T('Ping target'), wdHost, T('Empty = default gateway. Checked every minute.')),
				W.field(T('Restart network after N failed checks'), wdN),
				W.field(T('Reboot after N failed checks'), wdR),
				E('label', { 'class': 'wm-check' }, [ wdRam, ' ', T('Free memory automatically when RAM is very low') ]),
				E('div', { 'class': 'wm-actions' }, saveWd),
				E('small', {}, [ T('Advanced rules are available in'), ' ', E('a', { 'href': L.url('admin/services/watchcat') }, 'Watchcat') ])
			]),
			W.card(T('MikroTik Winbox discovery (MNDP)'), [
				E('label', { 'class': 'wm-check' }, [ mOn, ' ', T('Announce this router in Winbox Neighbors') ]),
				W.field(T('Identity'), mId), W.field(T('Interval (seconds)'), mIv),
				E('div', { 'class': 'wm-actions' }, saveM)
			])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
