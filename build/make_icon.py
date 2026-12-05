"""Генерация иконки ADB Center: PNG + ICO, неоновый стиль, суперсэмплинг."""
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
os.makedirs(OUT, exist_ok=True)

S = 1024
SCALE = 4
N = S * SCALE

C_ACC = (46, 230, 168)
C_ACC2 = (79, 140, 255)
C_DARK = (10, 16, 25)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def gradient(size, stops):
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        t = y / max(1, size - 1)
        # находим сегмент
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                k = (t - p0) / max(1e-6, (p1 - p0))
                col = lerp(c0, c1, k)
                break
        else:
            col = stops[-1][1]
        d.line([(0, y), (size, y)], fill=col)
    return img


# Фон
bg = gradient(N, [(0.0, (7, 11, 18)), (0.55, (9, 19, 28)), (1.0, (6, 10, 17))]).convert("RGBA")

# Неоновые пятна
glow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((N * -0.05, N * 0.00, N * 0.72, N * 0.70), fill=C_ACC + (60,))
gd.ellipse((N * 0.40, N * 0.45, N * 1.06, N * 1.10), fill=C_ACC2 + (60,))
glow = glow.filter(ImageFilter.GaussianBlur(N * 0.075))
bg = Image.alpha_composite(bg, glow)

mask = rounded_mask(N, int(N * 0.225))
base = Image.new("RGBA", (N, N), (0, 0, 0, 0))
base.paste(bg, (0, 0), mask)

# Слой фигур (отдельно, чтобы свечение не заливало заливки)
shapes = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(shapes)
lw = int(N * 0.026)

# ── Телефон
ph = (N * 0.155, N * 0.135, N * 0.455, N * 0.795)
d.rounded_rectangle(ph, radius=int(N * 0.058), outline=C_ACC + (255,), width=lw)
# экран телефона: тёмный с тонкой подсветкой
sc = (N * 0.198, N * 0.215, N * 0.412, N * 0.655)
d.rounded_rectangle(sc, radius=int(N * 0.024), fill=(9, 20, 22, 255))
d.rounded_rectangle(sc, radius=int(N * 0.024), outline=C_ACC + (70,), width=int(N * 0.006))
# блик на экране
d.rounded_rectangle((N * 0.225, N * 0.245, N * 0.385, N * 0.315), radius=int(N * 0.018), fill=C_ACC + (55,))
# кнопка
d.ellipse((N * 0.287, N * 0.705, N * 0.323, N * 0.741), fill=C_ACC + (255,))

# ── Монитор
mon = (N * 0.335, N * 0.395, N * 0.865, N * 0.735)
d.rounded_rectangle(mon, radius=int(N * 0.062), fill=(8, 14, 23, 255))
d.rounded_rectangle(mon, radius=int(N * 0.062), outline=C_ACC2 + (255,), width=lw)
scr = (N * 0.383, N * 0.443, N * 0.817, N * 0.655)
d.rounded_rectangle(scr, radius=int(N * 0.026), fill=(10, 19, 33, 255))
d.rounded_rectangle(scr, radius=int(N * 0.026), outline=C_ACC2 + (80,), width=int(N * 0.006))
# строки кода на экране монитора
for i, w in enumerate([0.30, 0.22, 0.26, 0.16]):
    y = N * (0.475 + i * 0.043)
    d.rounded_rectangle((N * 0.415, y, N * (0.415 + w), y + N * 0.017), radius=int(N * 0.009),
                        fill=(C_ACC if i % 2 == 0 else C_ACC2) + (150,))
# подставка
d.rounded_rectangle((N * 0.565, N * 0.735, N * 0.635, N * 0.795), radius=int(N * 0.014), fill=C_ACC2 + (255,))
d.rounded_rectangle((N * 0.475, N * 0.782, N * 0.725, N * 0.824), radius=int(N * 0.021), fill=C_ACC2 + (255,))

# ── Wi-Fi дуга связи между устройствами
for r, alpha in ((0.115, 235), (0.075, 200), (0.035, 160)):
    d.arc((N * (0.47 - r), N * (0.29 - r), N * (0.47 + r), N * (0.29 + r)),
          start=145, end=330, fill=C_ACC2 + (alpha,), width=int(N * 0.011))
d.ellipse((N * 0.458, N * 0.278, N * 0.482, N * 0.302), fill=C_ACC2 + (255,))

# Свечение фигур: размытая копия снизу + лёгкий блум сверху
bloom = shapes.filter(ImageFilter.GaussianBlur(N * 0.020))
bloom_alpha = bloom.split()[3].point(lambda v: int(v * 0.55))
bloom.putalpha(bloom_alpha)
out = Image.alpha_composite(base, bloom)
out = Image.alpha_composite(out, shapes)

# тонкая внешняя рамка
ring = Image.new("RGBA", (N, N), (0, 0, 0, 0))
rd = ImageDraw.Draw(ring)
rd.rounded_rectangle((int(N * 0.007), int(N * 0.007), N - int(N * 0.007), N - int(N * 0.007)),
                     radius=int(N * 0.220), outline=C_ACC + (58,), width=int(N * 0.005))
ring = ring.filter(ImageFilter.GaussianBlur(N * 0.003))
out = Image.alpha_composite(out, ring)

# Обрезка в скруглённый квадрат
final = Image.new("RGBA", (N, N), (0, 0, 0, 0))
final.paste(out, (0, 0), mask)

png = final.resize((S, S), Image.LANCZOS)
png.save(os.path.join(OUT, "icon.png"))
png.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, "icon-256.png"))
png.resize((64, 64), Image.LANCZOS).save(os.path.join(OUT, "icon-64.png"))
png.save(os.path.join(OUT, "icon.ico"), format="ICO",
         sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icon.png", os.path.getsize(os.path.join(OUT, "icon.png")))
print("icon.ico", os.path.getsize(os.path.join(OUT, "icon.ico")))

# ─── Сырой RGBA для окна (256x256) ───
raw = png.resize((256, 256), Image.LANCZOS).convert("RGBA")
with open(os.path.join(OUT, "icon_256.rgba"), "wb") as fh:
    fh.write(raw.tobytes())
print("icon_256.rgba", os.path.getsize(os.path.join(OUT, "icon_256.rgba")))
