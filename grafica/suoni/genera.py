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
B, G = 'acoustic_bass', 'acoustic_guitar_nylon'
# Niente marimba, vibrafono o altri suoni "da xilofono": solo fruscii, colpetti sordi, gatti e, per la vittoria, chitarra e contrabbasso.
def fascia(dur, a, b, punti):   # rumore in una fascia, con il volume che segue i punti (millesimi di secondo, valore efficace)
    n = int(dur * SR); x = filtro(R.standard_normal(n), a, b, 3)[:n]; x /= np.sqrt(np.mean(x ** 2)); t, v = zip(*punti)
    return x * np.interp(np.arange(n) / SR * 1000, t, v)
# X: un segno (soffio e colpetto sordo della punta), poi il secondo segno più arioso, con sotto il corpo della mano sul foglio.
def segno():
    d = .16
    return (fascia(d, 6000, 10500, [(0, 0), (4, 50), (25, 75), (42, 62), (52, 25), (64, 30), (76, 135), (100, 155), (122, 120), (138, 35), (152, 0)])
          + fascia(d, 2500, 6000, [(0, 0), (4, 22), (22, 30), (34, 58), (46, 25), (62, 20), (76, 78), (100, 90), (122, 65), (138, 20), (152, 0)])
          + fascia(d, 11000, 15500, [(0, 0), (60, 6), (76, 62), (105, 85), (125, 65), (138, 20), (150, 0)])
          + fascia(d, 800, 2500, [(0, 0), (4, 12), (25, 25), (31, 150), (36, 170), (43, 35), (60, 22), (100, 30), (125, 24), (150, 0)])
          + fascia(d, 150, 800, [(0, 0), (8, 28), (26, 60), (33, 210), (44, 185), (56, 100), (75, 50), (110, 80), (128, 65), (155, 0)])
          + fascia(d, 60, 150, [(0, 0), (20, 60), (34, 150), (60, 170), (100, 130), (125, 130), (158, 0)]))
def tonfo(v, dur=.09, b=620): return picco(filtro(R.standard_normal(int(dur * SR)) * np.exp(-np.linspace(0, 7, int(dur * SR))), 170, b, 2)[:int(dur * SR)], v)   # dito su un cuscino
def soffio(dur, a, b, v): n = int(dur * SR); return picco(filtro(R.standard_normal(n), a, b, 1)[:n] * np.sin(np.pi * np.linspace(0, 1, n) ** .7) ** 2, v)
def secco(nome, x, v):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', '-map_metadata', '-1', str(OUT / (nome + '.mp3'))], input=np.r_[picco(x, v), np.zeros(400)].astype('f4').tobytes(), check=True)
secco('x', segno(), .2)
secco('togli', mescola((0, soffio(.1, 1800, 7000, 1)), (.01, tonfo(.5, .06))), .13)
for i, (f, a, b) in enumerate([('2-110010-A', 0, .56), ('5-214759-B', 2.36, 3.17), ('5-256452-A', 0, .8)]): salva(f'miao{i + 1}', stanza(miao(f, a, b), .2, .4), .34)
salva('gatto', stanza(mescola((0, tonfo(.6)), (.05, fusa(1.2, .8))), .12, .2), .34)
salva('errore', stanza(mescola((0, tonfo(1, .11, 520)), (.15, tonfo(.85, .14, 420))), .12, .2), .46)
salva('conto', stanza(tonfo(1, .08, 900), .1, .2), .34)
salva('via', stanza(mescola((0, soffio(.34, 900, 6000, .8)), (.2, tonfo(.7, .1, 800))), .14, .25), .3)
salva('dispetto', stanza(mescola((0, soffio(.16, 900, 6000, .5)), (.15, soffio(.2, 700, 4500, .5)), (.32, picco(miao('2-110010-A', 0, .56), .9))), .16), .36)
def corda(k, dur, v): return picco(busta(filtro(leggi(f'{G}-{k}'), 90, 2200), dur, .006, .8), v)
salva('risolto', stanza(mescola(*[(i * .15, corda(k, 1.7, .6)) for i, k in enumerate(['F3', 'A3', 'C4', 'F4'])], (0, nota(B, 'F2', 1.2, .5, 900)), (.5, fusa(1.9, .75))), .2, .5), .48)
salva('finale', stanza(mescola(*[(t, nota(B, k, .7, .6, 900)) for t, k in [(0, 'F2'), (.4, 'D2'), (.8, 'Bb1'), (1.2, 'C2'), (1.6, 'F2')]], *[(t, corda(k, 1.3, .5)) for t, k in [(.2, 'A3'), (.4, 'C4'), (.67, 'D4'), (.8, 'F4'), (1.2, 'D4'), (1.47, 'C4'), (1.6, 'A3'), (1.6, 'F4')]], (1.9, picco(miao('2-110010-A', 0, .56), .3)), (1.7, fusa(1.7, .6))), .2, .5), .5)
