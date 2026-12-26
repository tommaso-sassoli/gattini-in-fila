# Monta i suoni del gioco in src/suoni a partire dalle registrazioni in originali/. Uso: python3 grafica/suoni/genera.py (richiede numpy e ffmpeg)
import numpy as np, subprocess, pathlib
Q = pathlib.Path(__file__).parent; OUT = Q / '../../src/suoni'; SR = 32000; R = np.random.default_rng(7)
def leggi(n):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(Q / 'originali' / (n + '.mp3')), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').astype(float)
    return x[max(0, int(np.argmax(np.abs(x) > .02 * np.abs(x).max())) - 32):]
def filtro(x, basso=40, alto=6000, k=2):
    n = len(x) + SR // 4; f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    return np.fft.irfft(np.fft.rfft(x, n) / np.sqrt(1 + (f / alto) ** (2 * k)) / np.sqrt(1 + (basso / f) ** (2 * k)), n)
def busta(x, dur, att=.002, coda=.4):
    n = min(len(x), int(dur * SR)); x = x[:n].copy(); a = max(1, int(att * SR)); c = max(1, int(dur * coda * SR)); c = min(c, n)
    x[:a] *= np.linspace(0, 1, a) ** 2; x[-c:] *= np.cos(np.linspace(0, np.pi / 2, c)) ** 2; return x
def picco(x, v): return x * v / np.abs(x).max()
def stanza(x, bagnato=.16, dur=.35):   # stanzetta morbida attorno al suono
    n = int(dur * SR); ir = filtro(R.standard_normal(n) * np.exp(-np.linspace(0, 6.5, n)), 150, 2200)[:n]; ir /= np.sqrt((ir ** 2).sum()); m = len(x) + n
    return np.r_[x, np.zeros(n)] + bagnato * np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)
def mescola(*parti):
    m = np.zeros(max(int(t * SR) + len(x) for t, x in parti))
    for t, x in parti: i = int(t * SR); m[i:i + len(x)] += x
    return m
def nota(s, k, dur, v, alto=2600): return picco(busta(filtro(leggi(f'{s}-{k}'), 60, alto), dur, .003, .75), v)
def salva(nome, x, v):
    x = picco(filtro(x, 45, 9000, 1), v); fine = len(x) - int(np.argmax(np.abs(x[::-1]) > .002)); x = x[:fine]; c = min(len(x), int(.02 * SR)); x[-c:] *= np.linspace(1, 0, c)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '56k', '-map_metadata', '-1', str(OUT / (nome + '.mp3'))], input=x.astype('f4').tobytes(), check=True)
def fusa(dur, v):   # 25 colpetti di gola al secondo, un po' irregolari, con il respiro che va e viene
    n = int(dur * SR); x = np.zeros(n + SR); t = 0.
    while t < dur:
        k = int(.03 * SR); g = R.standard_normal(k) * np.exp(-np.linspace(0, 7, k)) * R.uniform(.75, 1.1); i = int(t * SR); x[i:i + k] += g; t += 1 / (25 + 2.5 * np.sin(2 * np.pi * t / 1.3) + R.normal(0, .7))
    x = filtro(x, 90, 520, 2)[:n] + .25 * filtro(x, 500, 1500, 1)[:n]; s = np.linspace(0, dur, n)
    return picco(x * (.55 + .45 * np.sin(2 * np.pi * s / 1.3 - .9)) * np.minimum(1, s / .15) * np.minimum(1, (dur - s) / .45), v)
def miao(f, a, b): x = leggi('gatto-' + f); return busta(filtro(x[int(a * SR):int(b * SR)], 250, 1000 if '214759' in f else 1900, 2), b - a, .05, .35)
V, M, B, Z = 'vibraphone', 'marimba', 'acoustic_bass', 'pizzicato_strings'
# X: due sfregamenti leggeri di matita, uno per segno. Un solo suono, sempre uguale. Toglierla: uno sfregamento solo, più basso.
def tratto(dur, a, b, v, punta=.35):   # il soffio sale in fretta e si spegne piano
    n = int(dur * SR); t = np.linspace(0, 1, n); e = np.where(t < punta, np.sin(np.pi / 2 * t / punta) ** 2, np.cos(np.pi / 2 * (t - punta) / (1 - punta)) ** 1.5)
    grana = 1 + .35 * filtro(R.standard_normal(n), 60, 260)[:n] / .1   # la carta non è liscia
    return picco(filtro(R.standard_normal(n), a, b, 1)[:n] * e * np.clip(grana, .5, 1.5), v)
colpetto = lambda v: picco(busta(filtro(R.standard_normal(int(.02 * SR)), 300, 1300), .014, .002, .8), v)
def leggero(nome, x, v):
    x = picco(x, v); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '80k', '-map_metadata', '-1', str(OUT / (nome + '.mp3'))], input=np.r_[x, np.zeros(400)].astype('f4').tobytes(), check=True)
leggero('x', mescola((0, tratto(.05, 2600, 9500, .75)), (.016, colpetto(.28)), (.048, tratto(.078, 2800, 10500, 1))), .2)
leggero('togli', mescola((0, tratto(.09, 1500, 6000, 1, .5)),), .15)
for i, (f, a, b) in enumerate([('2-110010-A', 0, .56), ('5-214759-B', 2.36, 3.17), ('5-256452-A', 0, .8)]): salva(f'miao{i + 1}', stanza(miao(f, a, b), .2, .4), .34)
salva('gatto', stanza(mescola((0, nota(M, 'F4', .16, .7, 1500)), (.03, nota(V, 'F4', 1.1, .45)), (.1, nota(V, 'C5', 1.1, .3)), (.12, fusa(1.1, .5))), .18), .42)
salva('errore', stanza(mescola((0, nota(Z, 'F4', .26, 1, 1500)), (.17, picco(filtro(nota(Z, 'Db4', .45, 1, 1500), 420), .9)), (.17, nota(B, 'C3', .5, .3, 1400))), .15), .46)
salva('conto', stanza(nota(M, 'C5', .16, 1, 1700), .14, .25), .36)
salva('via', stanza(mescola((0, nota(V, 'F4', 1.1, .7)), (.05, nota(V, 'C5', 1.1, .5))), .2), .4)
salva('dispetto', stanza(mescola((0, nota(Z, 'F4', .22, .8, 1900)), (.13, nota(Z, 'Db4', .22, .8, 1700)), (.27, nota(Z, 'A3', .4, .8, 1500)), (.42, picco(miao('2-110010-A', 0, .56), .4))), .16), .42)
salva('risolto', stanza(mescola(*[(i * .13, nota(V, k, 1.5, .62)) for i, k in enumerate(['F4', 'A4', 'C5', 'F5'])], (0, nota(B, 'F2', 1.2, .6, 1000)), (.62, nota(V, 'A5', 1.7, .3, 2200)), (.5, fusa(1.9, .6))), .22, .5), .5)
salva('finale', stanza(mescola(*[(t, nota(B, k, .7, .7, 1000)) for t, k in [(0, 'F2'), (.4, 'D2'), (.8, 'Bb1'), (1.2, 'C2'), (1.6, 'F2')]], *[(t, nota(V, k, 1.3, .55)) for t, k in [(.2, 'A4'), (.4, 'C5'), (.67, 'D5'), (.8, 'F5'), (1.2, 'D5'), (1.47, 'C5'), (1.6, 'F5'), (1.6, 'A4')]], (1.8, picco(miao('2-110010-A', 0, .56), .3)), (1.7, fusa(1.7, .45))), .22, .5), .52)
