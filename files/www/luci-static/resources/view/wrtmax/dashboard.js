'use strict';
'require view';
'require poll';
'require wrtmax.lib as W';

const HIST = 36;

// Fallback translation: if wrtmax.lib failed to load T, keep the UI working
const T = (W && typeof W.T === 'function') ? W.T : function (s) { return s; };
const API = (W && W.api) ? W.api : {};

function callApi(name) {
    return Promise.resolve().then(function () {
        if (typeof API[name] !== 'function')
            throw new Error('wrtmax.lib: api.' + name + ' missing');
        return API[name]();
    }).catch(function (e) {
        console.error('WrtMax dashboard: api.' + name + ' failed:', e);
        return {};
    });
}

function card(title, rows) {
    if (W && typeof W.card === 'function') return W.card(title, rows);
    return E('div', { 'class': 'cbi-section' }, [ E('h3', {}, title), rows ]);
}
function kv(k, v) {
    if (W && typeof W.kv === 'function') return W.kv(k, v);
    return E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, k), E('div', { 'class': 'cbi-value-field' }, v) ]);
}
function bar(pct, label) {
    if (W && typeof W.bar === 'function') return W.bar(pct, label);
    return E('div', { 'class': 'cbi-value' }, [ E('span', {}, label || '') ]);
}
function banner(cls, content) {
    if (W && typeof W.banner === 'function') return W.banner(cls, content);
    return E('div', { 'class': 'alert-message ' + cls }, content);
}
function fmtUptime(s) {
    if (W && typeof W.fmtUptime === 'function') return W.fmtUptime(s);
    return String(s || '-');
}
function fmtBytes(b) {
    if (W && typeof W.fmtBytes === 'function') return W.fmtBytes(b);
    return String(b || '-');
}
function fmtRate(r) {
    if (W && typeof W.fmtRate === 'function') return W.fmtRate(r);
    return String(r || '-');
}

return view.extend({
    rxHist: [], txHist: [], last: null,

    load: function () {
        return Promise.all([ callApi('status'), callApi('sw') ]);
    },

    spark: function (arr, cls) {
        const max = Math.max.apply(null, arr.concat([ 1 ]));
        const cols = [];
        for (let i = 0; i < HIST; i++) {
            const v = arr[i - (HIST - arr.length)] || 0;
            cols.push(E('i', {
                'class': cls,
                'style': 'height:' + Math.max(2, Math.round(v / max * 100)) + '%'
            }));
        }
        return E('div', { 'class': 'wm-spark' }, cols);
    },

    portsView: function (sw) {
        const ports = (sw && Array.isArray(sw.ports) ? sw.ports : []).map(function (p) {
            let cls = 'wm-port ' + (p.link ? 'wm-up' : 'wm-down');
            if (p.isolated) cls = 'wm-port wm-iso';
            return E('div', { 'class': cls }, [
                E('b', { 'class': 'wm-nolang' }, String(p.port)),
                E('span', {}, p.role === 'wan' ? T('WAN') : T('LAN')),
                E('small', { 'class': 'wm-nolang' },
                    p.isolated ? '⛔' : (p.link ? String(p.speed || 'up').replace('baseT', '') : '—'))
            ]);
        });
        return E('div', { 'class': 'wm-ports' },
            ports.length ? ports : E('em', {}, T('Switch information not available')));
    },

    render: function (data) {
        const self = this;
        const st = (data && data[0]) || {};
        const sw = (data && data[1]) || {};
        const body = E('div', { 'class': 'wm-dash' });
        const root = E('div', {}, [ body ]);
        const page = E('div', {}, [
            (W && typeof W.pageHeader === 'function'
                ? W.pageHeader(T('Dashboard'), T('Phicomm K2 control center'))
                : E('h2', {}, T('Dashboard'))),
            root
        ]);

        function paint() {
            try {
                const memTotal = Number(st.mem_total || 0);
                const memAvail = Number(st.mem_avail || 0);
                const memUsed = memTotal > 0 ? (memTotal - memAvail) : 0;
                const memPct = memTotal > 0 ? memUsed / memTotal * 100 : 0;
                const ctMax = Number(st.conntrack_max || 0);
                const ctPct = ctMax > 0 ? Number(st.conntrack || 0) / ctMax * 100 : 0;
                const temp = (typeof st.temp_mc === 'number' && st.temp_mc >= 0)
                    ? (st.temp_mc / 1000).toFixed(1) + ' °C'
                    : T('n/a');
                const rxr = self.rxHist.length ? self.rxHist[self.rxHist.length - 1] : 0;
                const txr = self.txHist.length ? self.txHist[self.txHist.length - 1] : 0;
                const c2g = Number(st.clients_2g || 0);
                const c5g = Number(st.clients_5g || 0);
                const tot = c2g + c5g;

                const warn = st.no_password
                    ? banner('warn', [
                        T('No administrator password is set.'), ' ',
                        E('a', { 'href': L.url('admin/system/admin') }, T('Set a password now'))
                    ])
                    : '';

                const hero = E('div', { 'class': 'wm-hero' }, [
                    E('img', { 'src': '/luci-static/wrtmax/logo.png', 'alt': 'WrtMax', 'class': 'wm-nolang' }),
                    E('div', {}, [
                        E('h2', { 'class': 'wm-nolang' }, 'WrtMax Firmware Solutions'),
                        E('p', {}, T('Technical support')),
                        E('a', { 'class': 'wm-phone wm-nolang', 'href': 'tel:776538297' }, '📞 776 538 297')
                    ])
                ]);

                const sys = card(T('System'), [
                    kv(T('Model'), E('span', { 'class': 'wm-nolang' }, String(st.model || '-'))),
                    kv(T('Hostname'), E('span', { 'class': 'wm-nolang' }, String(st.hostname || '-'))),
                    kv(T('Firmware'), E('span', { 'class': 'wm-nolang' }, String(st.firmware || '-'))),
                    kv(T('Uptime'), E('span', { 'class': 'wm-nolang' }, fmtUptime(st.uptime))),
                    kv(T('Operating mode'), T({
                        ap: 'Access Point', router: 'Home Router',
                        wisp: 'WISP / Repeater', bridge: 'Wireless Bridge'
                    }[st.mode] || 'Access Point')),
                    kv(T('LAN address'), E('span', { 'class': 'wm-nolang' }, String(st.lan_ip || '-'))),
                    kv(T('Wi-Fi country'), E('span', { 'class': 'wm-nolang' }, String(st.country || '-')))
                ]);

                const res = card(T('CPU & Memory'), [
                    kv(T('CPU load (1/5/15 min)'), E('span', { 'class': 'wm-nolang' },
                        [ st.load1 || 0, st.load5 || 0, st.load15 || 0 ].join(' / '))),
                    kv(T('CPU temperature'), E('span', { 'class': 'wm-nolang' }, temp)),
                    E('div', { 'class': 'wm-lbl' }, T('RAM usage')),
                    bar(memPct, Math.round(memUsed / 1024) + ' / ' + Math.round(memTotal / 1024) + ' MB'),
                    E('div', { 'class': 'wm-lbl' }, T('Connections')),
                    bar(ctPct, String(st.conntrack || 0) + ' / ' + String(st.conntrack_max || 0))
                ]);

                const net = card(T('Live traffic'), [
                    E('div', { 'class': 'wm-lbl' }, [ '▼ RX ', E('b', { 'class': 'wm-nolang' }, fmtRate(rxr)) ]),
                    self.spark(self.rxHist, 'wm-rx'),
                    E('div', { 'class': 'wm-lbl' }, [ '▲ TX ', E('b', { 'class': 'wm-nolang' }, fmtRate(txr)) ]),
                    self.spark(self.txHist, 'wm-tx'),
                    kv(T('Total received'), E('span', { 'class': 'wm-nolang' }, fmtBytes(st.rx_bytes))),
                    kv(T('Total sent'), E('span', { 'class': 'wm-nolang' }, fmtBytes(st.tx_bytes)))
                ]);

                const swc = card(T('Switch ports'), [ self.portsView(sw) ]);

                const cl = card(T('Wi-Fi clients'), [
                    E('div', { 'class': 'wm-bignum wm-nolang' }, String(tot)),
                    kv('2.4 GHz', E('span', { 'class': 'wm-nolang' }, String(c2g))),
                    bar(tot ? c2g / tot * 100 : 0, String(c2g)),
                    kv('5 GHz', E('span', { 'class': 'wm-nolang' }, String(c5g))),
                    bar(tot ? c5g / tot * 100 : 0, String(c5g))
                ]);

                const acc = card(T('Access policy'), [
                    kv(T('Web interface'), E('span', { 'class': 'wm-ok' }, 'HTTP :80')),
                    kv('SSH :22', E('span', { 'class': 'wm-off' }, T('Disabled'))),
                    kv('HTTPS :443', E('span', { 'class': 'wm-off' }, T('Disabled')))
                ]);

                while (body.firstChild) body.removeChild(body.firstChild);
                body.appendChild(hero);
                [ sys, res, net, swc, cl, acc ].forEach(function (c) { body.appendChild(c); });

                // (warn is appended once below; only re-append if not present)
                if (warn && !page.querySelector('.wm-warn-slot')) {
                    const slot = E('div', { 'class': 'wm-warn-slot' }, [ warn ]);
                    page.insertBefore(slot, root);
                }
            } catch (e) {
                console.error('WrtMax dashboard: paint() failed:', e);
                while (body.firstChild) body.removeChild(body.firstChild);
                body.appendChild(E('div', { 'class': 'cbi-section alert-message error' }, [
                    E('h3', {}, 'Dashboard render error'),
                    E('p', {}, String(e && e.message ? e.message : e)),
                    E('p', {}, 'Open browser console (F12) for details, then reload LuCI.')
                ]));
            }
        }

        paint();

        poll.add(function () {
            return Promise.all([ callApi('status'), callApi('sw') ]).then(function (d) {
                const s = d[0] || {};
                const now = Date.now();
                if (self.last) {
                    const dt = (now - self.last.t) / 1000;
                    if (dt > 0) {
                        const drx = Math.max(0, Number(s.rx_bytes || 0) - self.last.rx) / dt;
                        const dtx = Math.max(0, Number(s.tx_bytes || 0) - self.last.tx) / dt;
                        self.rxHist.push(drx);
                        self.txHist.push(dtx);
                        if (self.rxHist.length > HIST) { self.rxHist.shift(); self.txHist.shift(); }
                    }
                }
                self.last = { t: now, rx: Number(s.rx_bytes || 0), tx: Number(s.tx_bytes || 0) };
                paint();
            });
        }, 3);

        return page;
    },

    handleSave: null,
    handleSaveApply: null,
    handleReset: null
});
