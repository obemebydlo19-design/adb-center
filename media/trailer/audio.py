# Звуковая дорожка трейлера ADB Center 1.6.0 (48 c, 48 кГц, стерео)
import wave, os, math
import numpy as np

SR = 48000
D = 48.0
n = int(SR * D)
t = np.arange(n) / SR
L = np.zeros(n)
R = np.zeros(n)

def midi(m): return 440.0 * 2 ** ((m - 69) / 12)
def env_ar(tt, dur, att=0.9, rel=1.0):
    e = np.ones_like(tt)
    e = np.minimum(e, np.clip(tt / max(att, 1e-4), 0, 1))
    e = np.minimum(e, np.clip((dur - tt) / max(rel, 1e-4), 0, 1))
    return np.clip(e, 0, 1)

def add(buf, start, sig):
    i0 = int(start * SR)
    if i0 < 0: i0 = 0
    i1 = min(n, i0 + len(sig))
    if i1 > i0:
        buf[i0:i1] += sig[: i1 - i0]

# ── Секции и аккорды ──
sections = [
    (0.0, 6.0, [57, 60, 64, 69, 72], 45),   # Am
    (6.0, 12.0, [53, 57, 60, 65, 69], 41),  # F
    (12.0, 18.0, [48, 55, 60, 64, 67], 48), # C
    (18.0, 24.0, [55, 59, 62, 67, 71], 43), # G
    (24.0, 30.0, [57, 60, 64, 69, 72], 45), # Am
    (30.0, 36.0, [53, 57, 60, 65, 69], 41), # F
    (36.0, 40.5, [48, 55, 60, 64, 67], 48), # C
    (40.5, 48.0, [48, 55, 60, 64, 67, 72], 48), # C final
]

# ── Пэд ──
for (s0, s1, notes, bass) in sections:
    dur = s1 - s0
    cnt = int(SR * dur)
    tt = np.arange(cnt) / SR
    e = env_ar(tt, dur, att=0.85 if s0 > 0 else 1.4, rel=1.1)
    left = np.zeros(cnt); right = np.zeros(cnt)
    for m in notes:
        f0 = midi(m)
        for k, (det, pan) in enumerate([(-0.0012, -0.35), (0.0012, 0.35)]):
            f = f0 * (1 + det)
            ph = 2 * np.pi * f * tt + (0.2 if k else 0.0)
            sig = np.zeros(cnt)
            for h, amp in enumerate([1.0, 0.38, 0.20, 0.11, 0.06, 0.035], start=1):
                sig += (amp / h) * np.sin(h * ph)
            sig *= 0.05 * (0.82 + 0.18 * np.sin(2 * np.pi * (0.11 + 0.013 * k) * tt + m))
            left += sig * (0.5 - 0.35 * pan)
            right += sig * (0.5 + 0.35 * pan)
    lfo = 0.72 + 0.28 * np.sin(2 * np.pi * 0.09 * tt + 0.6)
    add(L, s0, left * e * lfo * 1.5)
    add(R, s0, right * e * lfo * 1.5)
    # шиммер сверху
    fhigh = midi(notes[-1] + 12)
    sh = 0.012 * np.sin(2 * np.pi * fhigh * tt) * e * (0.6 + 0.4 * np.sin(2 * np.pi * 0.17 * tt))
    add(L, s0, sh); add(R, s0, sh)

# ── Бас ──
for (s0, s1, notes, bass) in sections:
    dur = s1 - s0
    cnt = int(SR * dur)
    tt = np.arange(cnt) / SR
    e = env_ar(tt, dur, att=0.5, rel=0.7)
    f = midi(bass)
    sig = 0.26 * np.sin(2 * np.pi * f * tt) + 0.06 * np.sin(2 * np.pi * 2 * f * tt)
    sig *= 0.72 + 0.28 * np.sin(2 * np.pi * 0.5 * tt)  # мягкая пульсация на 60 bpm
    add(L, s0, sig * e)
    add(R, s0, sig * e)

# ── Арпеджио (плавные плаки) ──
for (s0, s1, notes, bass) in sections:
    if s1 <= 6.0: continue
    seq = [0, 2, 4, 1, 3, 2, 4, 0]
    step = 0.25
    t0 = max(s0 + 0.1, 6.0)
    end = min(s1 - 0.3, 47.0)
    i = 0
    while t0 + i * step < end:
        tt0 = t0 + i * step
        m = notes[seq[i % len(seq)]] + 12
        f = midi(m)
        dur = 0.5
        cnt = int(SR * dur)
        tt = np.arange(cnt) / SR
        e = np.exp(-tt * 7.0) * np.minimum(tt / 0.008, 1.0)
        sig = (0.035 * np.sin(2 * np.pi * f * tt) + 0.012 * np.sin(2 * np.pi * 2 * f * tt)) * e
        pan = 0.45 if i % 2 else -0.45
        add(L, tt0, sig * (1 - pan) * 0.7)
        add(R, tt0, sig * (1 + pan) * 0.7)
        i += 1

# ── Ударные: мягкие хэты и удары на границах ──
def noise(cnt, seed=1):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(cnt)

def lowpass(x, k=32):
    return np.convolve(x, np.ones(k) / k, mode='same')

# хэты на слабые доли (лёгкие)
tt0 = 6.0
i = 0
while tt0 < 36.0:
    cnt = int(0.09 * SR)
    tt = np.arange(cnt) / SR
    nz = noise(cnt, 100 + i)
    hz = nz - lowpass(nz, 4)
    sig = hz * np.exp(-tt * 55.0) * 0.022
    pan = 0.35 if i % 2 else -0.35
    add(L, tt0, sig * (1 - pan)); add(R, tt0, sig * (1 + pan))
    tt0 += 0.5
    i += 1

# импакты на границах сцен
for bi, b in enumerate([1.0, 6.0, 12.0, 18.0, 24.0, 30.0, 36.0, 40.5]):
    cnt = int(1.4 * SR)
    tt = np.arange(cnt) / SR
    # саб-свип
    f_start, f_end = 110.0, 36.0
    freq = f_end + (f_start - f_end) * np.exp(-tt * 9.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-tt * 3.2) * (0.30 if b in (1.0, 40.5) else 0.20)
    # щелчок
    nz = noise(cnt, 300 + bi)
    click = (nz - lowpass(nz, 8)) * np.exp(-tt * 60.0) * 0.05
    add(L, b, sub + click)
    add(R, b, sub + click)

# ── Вуши на переходах ──
for bi, b in enumerate([6.0, 12.0, 18.0, 24.0, 30.0, 36.0, 40.5]):
    dur = 1.15
    start = b - 0.5
    cnt = int(dur * SR)
    tt = np.arange(cnt) / SR
    # огибающая: нарастание к b, спад после
    tb = tt - 0.5
    env = np.where(tb < 0, np.clip((tb + 0.5) / 0.5, 0, 1) ** 2.2, np.exp(-tb * 4.5))
    nz = noise(cnt, 500 + bi)
    # полосовая фильтрация грубо: ВЧ + НЧ
    band = (nz - lowpass(nz, 24)) * 0.7 + lowpass(nz, 90) * 0.8
    sweep = 0.5 + 0.5 * np.where(tb < 0, (tb + 0.5) / 0.5, 1)
    sig = band * env * 0.11
    # панорама слева направо
    pan = np.clip((tt / dur) * 2 - 1, -1, 1)
    add(L, start, sig * (0.65 - 0.45 * pan))
    add(R, start, sig * (0.65 + 0.45 * pan))

# ── Райзер перед финалом ──
start = 38.4; dur = 2.1
cnt = int(dur * SR)
tt = np.arange(cnt) / SR
p = tt / dur
freq = 220.0 * (2 ** (p * 1.6))
phase = 2 * np.pi * np.cumsum(freq) / SR
ris = (0.045 * np.sin(phase) + 0.03 * np.sin(2 * phase)) * (p ** 2)
nz = noise(cnt, 777)
ris += (nz - lowpass(nz, 10)) * 0.03 * (p ** 2.2)
add(L, start, ris); add(R, start, ris)

# ── Искры/пинги ──
def ping(tt0, f, amp=0.035, pan=0.0, dur=1.0):
    cnt = int(dur * SR)
    tt = np.arange(cnt) / SR
    sig = np.sin(2 * np.pi * f * tt) * np.exp(-tt * 6.5) * np.minimum(tt / 0.004, 1.0) * amp
    add(L, tt0, sig * (1 - pan)); add(R, tt0, sig * (1 + pan))

for k, (tt0, f) in enumerate([(0.9, 1568), (1.35, 1976), (1.8, 2349), (2.3, 1760), (40.7, 1568), (41.2, 2093), (41.8, 2637), (42.6, 1976)]):
    ping(tt0, f, pan=0.35 if k % 2 else -0.35)

# тики на появлении буллетов
for si, b in enumerate([6.0, 12.0, 18.0, 24.0, 30.0]):
    for j in range(3):
        ping(b + 0.95 + j * 0.16, 1200 + j * 260, amp=0.014, pan=-0.2 + 0.2 * j, dur=0.35)

# ── Мастер ──
x = np.stack([L, R], axis=1)
# мягкий лимитер
x = np.tanh(x * 1.15)
peak = np.max(np.abs(x)) or 1.0
x = x / peak * 0.9
# фейды
fi = int(0.18 * SR); fo = int(1.1 * SR)
x[:fi] *= np.linspace(0, 1, fi)[:, None]
x[-fo:] *= np.linspace(1, 0, fo)[:, None]

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'audio.wav')
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
print('audio.wav:', round(os.path.getsize(out) / 1048576, 2), 'MB', 'peak', round(float(np.max(np.abs(x))), 3))
