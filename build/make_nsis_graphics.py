"""Графика для установщика NSIS: welcome.bmp (164x314), header.bmp (150x57)."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets")
os.makedirs(ASSETS, exist_ok=True)

ACC = (46, 230, 168)
ACC2 = (79, 140, 255)

FONT_REG = r"C:\Windows\Fonts\segoeui.ttf"
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def gradient(size, stops):
    img = Image.new("RGB", size)
    d = ImageDraw.Draw(img)
    w, h = size
    for y in range(h):
        t = y / max(1, h - 1)
        col = stops[-1][1]
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                k = (t - p0) / max(1e-6, p1 - p0)
                col = tuple(int(c0[j] + (c1[j] - c0[j]) * k) for j in range(3))
                break
        d.line([(0, y), (w, y)], fill=col)
    return img


def draw_icon(img, box):
    """Мини-версия иконки: телефон + монитор."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    d = ImageDraw.Draw(img, "RGBA")
    lw = max(2, int(w * 0.055))
    # телефон
    d.rounded_rectangle((x0 + w * 0.04, y0 + h * 0.10, x0 + w * 0.44, y0 + h * 0.92), radius=int(w * 0.10),
                        outline=ACC + (255,), width=lw)
    d.rounded_rectangle((x0 + w * 0.12, y0 + h * 0.22, x0 + w * 0.36, y0 + h * 0.74), radius=int(w * 0.05),
                        fill=(10, 22, 24, 255), outline=ACC + (70,), width=1)
    # монитор
    d.rounded_rectangle((x0 + w * 0.34, y0 + h * 0.40, x0 + w * 0.98, y0 + h * 0.86), radius=int(w * 0.09),
                        fill=(8, 14, 23, 255), outline=ACC2 + (255,), width=lw)
    d.rounded_rectangle((x0 + w * 0.43, y0 + h * 0.48, x0 + w * 0.89, y0 + h * 0.74), radius=int(w * 0.04),
                        fill=(10, 19, 33, 255), outline=ACC2 + (80,), width=1)
    for i, cw in enumerate((0.22, 0.16, 0.19)):
        yy = y0 + h * (0.53 + i * 0.055)
        d.rounded_rectangle((x0 + w * 0.48, yy, x0 + w * (0.48 + cw), yy + max(1, int(h * 0.022))),
                            radius=3, fill=(ACC if i % 2 == 0 else ACC2) + (170,))
    d.rounded_rectangle((x0 + w * 0.63, y0 + h * 0.86, x0 + w * 0.69, y0 + h * 0.93), radius=2, fill=ACC2 + (255,))
    d.rounded_rectangle((x0 + w * 0.52, y0 + h * 0.92, x0 + w * 0.80, y0 + h * 0.965), radius=3, fill=ACC2 + (255,))


# ─── welcome (164x314) ───
W, H = 328, 628  # рисуем в 2x, потом уменьшаем для сглаживания
img = gradient((W, H), [(0.0, (7, 11, 18)), (0.5, (9, 20, 29)), (1.0, (6, 10, 17))]).convert("RGBA")
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((-W * 0.2, -H * 0.05, W * 0.9, H * 0.55), fill=ACC + (55,))
gd.ellipse((W * 0.25, H * 0.55, W * 1.3, H * 1.15), fill=ACC2 + (55,))
img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(H * 0.06)))

draw_icon(img, (W * 0.16, H * 0.10, W * 0.84, H * 0.34))

d = ImageDraw.Draw(img)
f_title = font(FONT_BOLD, 46)
f_sub = font(FONT_REG, 22)
f_small = font(FONT_REG, 18)
d.text((W * 0.5, H * 0.40), "ADB Center", font=f_title, fill=(233, 240, 250), anchor="mm")
d.text((W * 0.5, H * 0.445), "управление любым устройством", font=f_sub, fill=(150, 165, 185), anchor="mm")

# список возможностей
items = ["Зеркало экрана scrcpy", "USB и Wi-Fi подключение", "Установка APK / XAPK", "QR-сопряжение", "Менеджер приложений", "Windows · Linux"]
y = H * 0.52
for it in items:
    d.ellipse((W * 0.16, y - 4, W * 0.16 + 8, y + 4), fill=ACC)
    d.text((W * 0.20, y), it, font=f_small, fill=(198, 210, 226), anchor="lm")
    y += H * 0.045

# нижняя подпись
d.rectangle((0, H - 46, W, H), fill=(6, 10, 17, 255))
d.text((W * 0.5, H - 23), "бесплатно · без регистрации", font=font(FONT_REG, 17), fill=(110, 124, 143), anchor="mm")

welcome = img.resize((164, 314), Image.LANCZOS)
welcome.convert("RGB").save(os.path.join(ASSETS, "nsis-welcome.bmp"), format="BMP")

# ─── header (150x57) ───
HW, HH = 450, 171
himg = gradient((HW, HH), [(0.0, (9, 15, 23)), (1.0, (7, 11, 18))]).convert("RGBA")
hglow = Image.new("RGBA", (HW, HH), (0, 0, 0, 0))
hd = ImageDraw.Draw(hglow)
hd.ellipse((-HW * 0.2, -HH * 0.6, HW * 0.55, HH * 1.1), fill=ACC + (60,))
hd.ellipse((HW * 0.5, -HH * 0.4, HW * 1.2, HH * 1.2), fill=ACC2 + (55,))
himg = Image.alpha_composite(himg, hglow.filter(ImageFilter.GaussianBlur(HH * 0.12)))
draw_icon(himg, (HW * 0.03, HH * 0.10, HW * 0.20, HH * 0.90))
d = ImageDraw.Draw(himg)
d.text((HW * 0.23, HH * 0.40), "ADB Center", font=font(FONT_BOLD, 34), fill=(233, 240, 250), anchor="lm")
d.text((HW * 0.23, HH * 0.68), "установка приложения", font=font(FONT_REG, 18), fill=(140, 155, 175), anchor="lm")
header = himg.resize((150, 57), Image.LANCZOS)
header.convert("RGB").save(os.path.join(ASSETS, "nsis-header.bmp"), format="BMP")
print("welcome", os.path.getsize(os.path.join(ASSETS, "nsis-welcome.bmp")))
print("header", os.path.getsize(os.path.join(ASSETS, "nsis-header.bmp")))
