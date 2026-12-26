# Motore di Safari (WebKitGTK): la griglia non deve muoversi quando si mettono X e gatti.
# Uso: xvfb-run -a python3.12 test/webkit.py [foto.png] [pagina.html]   (richiede gir1.2-webkit2-4.1 e python3-gi)
import gi, json, sys, pathlib
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2, GLib
html = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html').read_text()
JS = r'''
const pause = ms => new Promise(r => setTimeout(r, ms));
const rects = () => [...document.querySelectorAll('.cell')].map(c => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] });
const tap = c => { const el = document.querySelector(`[data-c="${c}"]`), r = el.getBoundingClientRect();
  for (const t of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) };
await pause(100); document.querySelector('#name').value = 'Prova';
document.querySelector('[data-a=solo]').click(); await pause(600);
const before = rects(); const t0 = performance.now(); tap(30); const ms = performance.now() - t0; await pause(500); const log = [];
for (const c of [0, 1, 2, 7, 14, 20, 21]) { tap(c); await pause(450); log.push(document.querySelectorAll('.cell svg').length) }
document.querySelector('[data-a=cat]').click(); await pause(500);
const after = rects();
let max = 0; before.forEach((r, i) => r.forEach((v, k) => { max = Math.max(max, Math.abs(v - after[i][k])) }));
const w = before.map(r => Math.abs(r[2] - r[3]));
return JSON.stringify({ x: document.querySelectorAll('.cell svg').length, spostamento: max, nonQuadrate: Math.max(...w), msPerTocco: ms, log, tempo: Math.round(performance.now()), nota: document.querySelector('#note')?.textContent, larghezza: innerWidth });
'''
win = Gtk.OffscreenWindow(); win.set_default_size(390, 664)
view = WebKit2.WebView.new_with_context(WebKit2.WebContext.new_ephemeral()); view.set_size_request(390, 664); win.add(view); win.show_all()
code = 1
def shot(v, res):
    win.get_pixbuf().savev(sys.argv[1], 'png', [], []); Gtk.main_quit()
def done(v, res):
    global code
    out = json.loads(v.call_async_javascript_function_finish(res).to_string()); print(out)
    code = 0 if out['x'] >= 8 and out['spostamento'] < 0.5 and out['nonQuadrate'] < 1 else 1
    if len(sys.argv) > 1: v.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, shot)
    else: Gtk.main_quit()
def loaded(v, ev):
    if ev == WebKit2.LoadEvent.FINISHED: v.call_async_javascript_function(JS, -1, None, None, None, None, done)
view.connect('load-changed', loaded); view.load_html(html, 'http://localhost/')
GLib.timeout_add_seconds(30, Gtk.main_quit); Gtk.main(); sys.exit(code)
