'use strict';
'require view';
'require uci';
'require ui';
'require wrtmax.lib as W';

const T = W.T;
const MAX_SSID = 8;
const COUNTRIES = [ [ 'CT', 'CT - Super Channel (Compliance Test)' ], [ '00', '00 - World' ], [ 'US', 'US' ], [ 'DE', 'DE' ],
	[ 'GB', 'GB' ], [ 'FR', 'FR' ], [ 'AE', 'AE' ], [ 'SA', 'SA' ], [ 'EG', 'EG' ] ];

return view.extend({
	load: function() {
		return Promise.all([ uci.load('wireless'), W.api.regInfo() ]);
	},

	render: function(data) {
		const self = this;
		const reg = data[1] || {};
		const radios = uci.sections('wireless', 'wifi-device');
		const ifaces = uci.sections('wireless', 'wifi-iface');
		const R = {};            /* radio widgets by section name */
		const S = [];            /* ssid rows */
		const removed = [];
		const ssidBox = E('div', { 'class': 'wm-ssids' });
		let meshWidgets = null;

		/* ------------------------------------------------------------ radios */
		const radioCards = radios.map(function(r) {
			const band = W.bandOf(r);
			const id = r['.name'];
			const w = {};
			w.disabled = W.toggle(r.disabled !== '1');
			w.country = W.select(COUNTRIES, r.country || 'CT');
			w.channel = W.select([ [ 'auto', T('Auto') ] ].concat(band === '2g' ? W.CH_2G : W.CH_5G), r.channel || (band === '2g' ? '6' : '36'));
			w.htmode = W.select(band === '2g' ? [ 'HT20', 'HT40' ] : [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ],
				r.htmode || (band === '2g' ? 'HT20' : 'VHT40'));
			w.txpower = E('input', { 'type': 'range', 'min': '1', 'max': '27', 'step': '1', 'value': r.txpower || '20' });
			w.txlabel = E('b', { 'class': 'wm-nolang' }, (r.txpower || '20') + ' dBm');
			w.txpower.addEventListener('input', function() { w.txlabel.textContent = w.txpower.value + ' dBm'; });
			R[id] = { w: w, band: band };
			return W.card((band === '2g' ? '2.4 GHz' : '5 GHz') + ' ' + T('radio'), [
				E('label', { 'class': 'wm-check' }, [ w.disabled, ' ', T('Radio enabled') ]),
				W.field(T('Country / regulatory domain'), w.country,
					T('CT unlocks channels 1-14, 36-177 and up to 27 dBm. You are responsible for complying with local regulations.')),
				W.field(T('Channel'), w.channel),
				W.field(T('Channel width / mode'), w.htmode),
				W.field(T('Transmit power'), E('div', { 'class': 'wm-range' }, [ w.txpower, w.txlabel ]),
					T('The hardware limit is lower than 27 dBm on some chains; the driver caps the real output.'))
			]);
		});

		/* ------------------------------------------------------------ SSIDs */
		function radioOptions() {
			return radios.map(function(r) { return [ r['.name'], (W.bandOf(r) === '2g' ? '2.4 GHz' : '5 GHz') + ' (' + r['.name'] + ')' ]; });
		}
		function addRow(s) {
			if (S.length >= MAX_SSID) { W.notify(false, T('Maximum of 8 SSIDs reached')); return; }
			const row = { id: s['.name'] || null };
			row.device = W.select(radioOptions(), s.device || (radios[0] && radios[0]['.name']));
			row.ssid = E('input', { 'class': 'cbi-input-text', 'value': s.ssid || '', 'maxlength': '32', 'placeholder': 'SSID' });
			row.enc = W.select([ [ 'none', T('Open (no password)') ], [ 'psk2', 'WPA2-PSK' ], [ 'psk-mixed', 'WPA/WPA2-PSK' ], [ 'sae-mixed', 'WPA2/WPA3' ] ], s.encryption || 'none');
			row.key = E('input', { 'class': 'cbi-input-text', 'type': 'password', 'value': s.key || '', 'placeholder': T('password') });
			row.hidden = W.toggle(s.hidden === '1');
			row.isolate = W.toggle(s.isolate === '1');
			row.roam = W.toggle(s.ieee80211r === '1');
			const tr = E('div', { 'class': 'wm-ssidrow' }, [
				E('div', { 'class': 'wm-ssidmain' }, [ row.device, row.ssid, row.enc, row.key ]),
				E('div', { 'class': 'wm-ssidopts' }, [
					E('label', { 'class': 'wm-check' }, [ row.hidden, ' ', T('Hidden') ]),
					E('label', { 'class': 'wm-check' }, [ row.isolate, ' ', T('Client isolation') ]),
					E('label', { 'class': 'wm-check' }, [ row.roam, ' ', T('Fast roaming 802.11r/k/v') ]),
					W.btn(T('Remove'), 'cbi-button-remove', function() {
						if (row.id) removed.push(row.id);
						S.splice(S.indexOf(row), 1);
						ssidBox.removeChild(tr);
					})
				])
			]);
			row.el = tr;
			S.push(row);
			ssidBox.appendChild(tr);
		}
		ifaces.filter(function(i) { return i.mode === 'ap'; }).forEach(addRow);

		/* ------------------------------------------------------------ mesh */
		const meshSec = ifaces.filter(function(i) { return i.mode === 'mesh'; })[0];
		meshWidgets = {
			on: W.toggle(!!meshSec),
			device: W.select(radioOptions(), meshSec ? meshSec.device : (radios[0] && radios[0]['.name'])),
			id: E('input', { 'class': 'cbi-input-text', 'value': meshSec ? meshSec.mesh_id : 'WrtMax-Mesh' }),
			key: E('input', { 'class': 'cbi-input-text', 'type': 'password', 'value': meshSec ? (meshSec.key || '') : '', 'placeholder': T('password (min 8)') })
		};

		/* ------------------------------------------------------------ save */
		function save() {
			const ops = [];
			const errs = [];
			Object.keys(R).forEach(function(id) {
				const w = R[id].w, band = R[id].band;
				ops.push('set wireless.' + id + '.country=' + w.country.value);
				ops.push(w.disabled.checked ? 'del wireless.' + id + '.disabled' : 'set wireless.' + id + '.disabled=1');
				ops.push('set wireless.' + id + '.channel=' + w.channel.value);
				ops.push('set wireless.' + id + '.htmode=' + w.htmode.value);
				ops.push('set wireless.' + id + '.txpower=' + w.txpower.value);
			});
			removed.forEach(function(id) { ops.push('del wireless.' + id); });
			let n = 0;
			S.forEach(function(row) {
				n++;
				const ssid = row.ssid.value.trim();
				if (!ssid || ssid.length > 32) errs.push(T('SSID must be 1-32 characters'));
				if (row.enc.value !== 'none' && (row.key.value.length < 8 || row.key.value.length > 63)) errs.push(T('Wi-Fi password must be 8-63 characters') + ' (' + ssid + ')');
				const id = row.id || ('wrtmax_ssid_' + Date.now().toString(36) + n);
				const p = 'wireless.' + id;
				if (!row.id) ops.push('add ' + p + '=wifi-iface');
				ops.push('set ' + p + '.device=' + row.device.value);
				ops.push('set ' + p + '.mode=ap');
				ops.push('set ' + p + '.network=lan');
				ops.push('set ' + p + '.ssid=' + ssid);
				ops.push('set ' + p + '.encryption=' + row.enc.value);
				if (row.enc.value === 'none') ops.push('del ' + p + '.key'); else ops.push('set ' + p + '.key=' + row.key.value);
				ops.push(row.hidden.checked ? 'set ' + p + '.hidden=1' : 'del ' + p + '.hidden');
				ops.push(row.isolate.checked ? 'set ' + p + '.isolate=1' : 'del ' + p + '.isolate');
				if (row.roam.checked) {
					ops.push('set ' + p + '.ieee80211k=1');
					ops.push('set ' + p + '.bss_transition=1');
					if (row.enc.value !== 'none') {
						ops.push('set ' + p + '.ieee80211r=1');
						ops.push('set ' + p + '.mobility_domain=4f57');
						ops.push('set ' + p + '.ft_over_ds=0');
						ops.push('set ' + p + '.ft_psk_generate_local=1');
					}
				} else {
					[ 'ieee80211k', 'bss_transition', 'ieee80211r', 'mobility_domain', 'ft_over_ds', 'ft_psk_generate_local' ].forEach(function(o) { ops.push('del ' + p + '.' + o); });
				}
			});
			if (!S.length) errs.push(T('At least one SSID is required'));
			if (meshWidgets.on.checked) {
				if (meshWidgets.key.value.length < 8) errs.push(T('Mesh password must be at least 8 characters'));
				const m = 'wireless.wrtmax_mesh';
				ops.push('set ' + m + '=wifi-iface');
				ops.push('set ' + m + '.device=' + meshWidgets.device.value);
				ops.push('set ' + m + '.mode=mesh');
				ops.push('set ' + m + '.network=lan');
				ops.push('set ' + m + '.mesh_id=' + (meshWidgets.id.value || 'WrtMax-Mesh'));
				ops.push('set ' + m + '.encryption=sae');
				ops.push('set ' + m + '.key=' + meshWidgets.key.value);
				ops.push('set ' + m + '.mesh_fwding=1');
			} else if (meshSec) {
				ops.push('del wireless.' + meshSec['.name']);
			}
			if (errs.length) { W.notify(false, errs[0]); return; }
			W.api.uciBatch(ops, 'wifi').then(function(r) {
				W.notify(r.ok, r.ok ? T('Saved. Wi-Fi is reloading.') : r.message);
				if (r.ok) window.setTimeout(function() { window.location.reload(); }, 6000);
			});
		}

		const regBox = E('pre', { 'class': 'wm-pre wm-nolang' }, reg.output || '');

		return E('div', {}, [
			W.pageHeader(T('Wi-Fi & Super Channel'), T('Radios, up to 8 SSIDs, roaming, mesh and driver control')),
			E('div', { 'class': 'wm-dash' }, radioCards),
			W.card(T('SSIDs'), [
				ssidBox,
				W.btn(T('Add SSID'), 'cbi-button-add', function() {
					addRow({ ssid: 'WrtMax_' + (S.length + 1), encryption: 'none' });
				})
			]),
			W.card(T('Wireless mesh (802.11s)'), [
				E('label', { 'class': 'wm-check' }, [ meshWidgets.on, ' ', T('Enable mesh point') ]),
				W.field(T('Radio'), meshWidgets.device),
				W.field(T('Mesh ID'), meshWidgets.id),
				W.field(T('Mesh password'), meshWidgets.key)
			]),
			W.card(T('Driver control'), [
				E('div', { 'class': 'wm-actions' }, [
					W.btn(T('Reload Wi-Fi'), 'cbi-button-action', function() {
						W.api.wifiCtl('reload').then(function(r) { W.notify(r.ok, r.message); }); }), ' ',
					W.btn(T('Restart radios'), 'cbi-button-action', function() {
						W.api.wifiCtl('restart').then(function(r) { W.notify(r.ok, r.message); }); }), ' ',
					W.btn(T('Refresh regulatory info'), '', function() {
						W.api.regInfo().then(function(r) { regBox.textContent = r.output || ''; }); })
				]),
				regBox
			]),
			E('div', { 'class': 'wm-actions' }, [ W.btn(T('Save & apply'), 'cbi-button-apply', save) ])
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
