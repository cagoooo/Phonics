"""Generate Favicon, PWA Icons, and 1200x630 Traditional Chinese OG Preview Card."""
from __future__ import annotations

import hashlib
import os
import re
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

FONT_KAI = r"C:\Windows\Fonts\edukai-4.0.ttf"
FONT_BOLD = r"C:\Windows\Fonts\msjhbd.ttc"
FONT_REG = r"C:\Windows\Fonts\msjh.ttc"


def load_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    if os.path.exists(path):
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Background rounded square (or full bleed for maskable)
    bg_ink = (30, 58, 95, 255)      # #1e3a5f
    bg_deep = (21, 38, 61, 255)     # #15263d
    paper = (251, 248, 241, 255)    # #fbf8f1
    vermilion = (200, 75, 49, 255)  # #c84b31
    gold = (234, 179, 8, 255)

    if maskable:
        draw.rectangle([0, 0, size, size], fill=bg_ink)
        pad = int(size * 0.14)
    else:
        pad = int(size * 0.04)
        rad = int(size * 0.22)
        draw.rounded_rectangle([pad, pad, size - pad, size - pad], radius=rad, fill=bg_ink)
        # Subtle inner frame
        inner_pad = int(size * 0.095)
        draw.rounded_rectangle(
            [inner_pad, inner_pad, size - inner_pad, size - inner_pad],
            radius=int(size * 0.17),
            outline=(251, 248, 241, 75),
            width=max(2, size // 64),
        )

    # Central warm-paper calligraphy tile (九宮格字帖意象)
    tile_pad = int(size * (0.20 if maskable else 0.16))
    tx0, ty0, tx1, ty1 = tile_pad, tile_pad, size - tile_pad, size - tile_pad
    draw.rounded_rectangle(
        [tx0, ty0, tx1, ty1],
        radius=int(size * 0.12),
        fill=paper,
        outline=gold,
        width=max(2, size // 64),
    )

    # Crosshair guide lines inside calligraphy tile
    cx, cy = size // 2, size // 2
    guide_color = (200, 75, 49, 50)
    draw.line([(cx, ty0 + 8), (cx, ty1 - 8)], fill=guide_color, width=max(1, size // 128))
    draw.line([(tx0 + 8, cy), (tx1 - 8, cy)], fill=guide_color, width=max(1, size // 128))

    # Main calligraphy character 「字」
    kai_size = int((tx1 - tx0) * 0.68)
    f_kai = load_font(FONT_KAI, kai_size)
    bbox = draw.textbbox((0, 0), "字", font=f_kai)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(
        (cx - tw // 2 - bbox[0] - int(size * 0.03), cy - th // 2 - bbox[1]),
        "字",
        font=f_kai,
        fill=bg_deep,
    )

    # Red vermilion Zhuyin stamp badge on right-bottom 「ㄗˋ」
    if size >= 48:
        badge_w = int(size * 0.24)
        badge_h = int(size * 0.24)
        bx1 = tx1 + int(size * 0.04)
        by1 = ty1 + int(size * 0.04)
        bx0 = bx1 - badge_w
        by0 = by1 - badge_h
        draw.rounded_rectangle(
            [bx0, by0, bx1, by1],
            radius=int(badge_w * 0.28),
            fill=vermilion,
            outline=paper,
            width=max(2, size // 80),
        )
        f_zy = load_font(FONT_BOLD, int(badge_h * 0.56))
        zb = draw.textbbox((0, 0), "音", font=f_zy)
        zw, zh = zb[2] - zb[0], zb[3] - zb[1]
        draw.text(
            ((bx0 + bx1) // 2 - zw // 2 - zb[0], (by0 + by1) // 2 - zh // 2 - zb[1]),
            "音",
            font=f_zy,
            fill=(255, 255, 255, 255),
        )

    return img


def draw_og_preview() -> Image.Image:
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (251, 248, 241))
    draw = ImageDraw.Draw(img)

    # Top tricolor brand bar
    draw.rectangle([0, 0, 620, 14], fill=(30, 58, 95))
    draw.rectangle([620, 0, 960, 14], fill=(200, 75, 49))
    draw.rectangle([960, 0, W, 14], fill=(45, 106, 79))

    # Subtle right-side decorative ink panel
    draw.rounded_rectangle([760, 44, 1152, 586], radius=34, fill=(30, 58, 95))

    # Right panel: Big Calligraphy Grid Card showcasing 「音」「形」
    draw.rounded_rectangle([800, 86, 1112, 398], radius=28, fill=(251, 248, 241), outline=(234, 179, 8), width=4)
    # Grid lines
    gx, gy = 956, 242
    draw.line([(gx, 104), (gx, 380)], fill=(230, 195, 185), width=2)
    draw.line([(818, gy), (1094, gy)], fill=(230, 195, 185), width=2)

    f_big_kai = load_font(FONT_KAI, 196)
    char = "字"
    bb = draw.textbbox((0, 0), char, font=f_big_kai)
    cw, ch = bb[2] - bb[0], bb[3] - bb[1]
    draw.text((gx - cw // 2 - bb[0] - 20, gy - ch // 2 - bb[1]), char, font=f_big_kai, fill=(21, 38, 61))

    # Zhuyin beside char inside tile (vertical standard: ㄗ with ˋ to upper-right)
    f_zy_big = load_font(FONT_BOLD, 56)
    draw.text((1026, 200), "ㄗ", font=f_zy_big, fill=(200, 75, 49))
    draw.text((1068, 178), "ˋ", font=f_zy_big, fill=(200, 75, 49))

    # Right panel bottom stats pills (perfectly centered)
    f_stat_num = load_font(FONT_BOLD, 34)
    f_stat_lbl = load_font(FONT_REG, 20)
    for box, num_txt, lbl_txt, bg_c, num_c, lbl_c in [
        ((800, 424, 948, 548), "200 題", "10 分鐘模擬", (42, 78, 122), (254, 240, 138), (226, 232, 240)),
        ((964, 424, 1112, 548), "1,196", "自編練習題", (45, 106, 79), (255, 255, 255), (209, 250, 229)),
    ]:
        draw.rounded_rectangle(list(box), radius=20, fill=bg_c)
        mid_x = (box[0] + box[2]) // 2
        nb = draw.textbbox((0, 0), num_txt, font=f_stat_num)
        draw.text((mid_x - (nb[2] - nb[0]) // 2 - nb[0], box[1] + 22), num_txt, font=f_stat_num, fill=num_c)
        lb = draw.textbbox((0, 0), lbl_txt, font=f_stat_lbl)
        draw.text((mid_x - (lb[2] - lb[0]) // 2 - lb[0], box[1] + 76), lbl_txt, font=f_stat_lbl, fill=lbl_c)

    # Left content block (auto-sized pill!)
    f_badge = load_font(FONT_BOLD, 24)
    badge_txt = "全國語文競賽・國小・國中組"
    b_box = draw.textbbox((0, 0), badge_txt, font=f_badge)
    bw = b_box[2] - b_box[0]
    bh = b_box[3] - b_box[1]
    px0, py0 = 64, 64
    px1, py1 = px0 + bw + 56, py0 + 48
    draw.rounded_rectangle([px0, py0, px1, py1], radius=24, fill=(253, 240, 236), outline=(200, 75, 49), width=2)
    draw.text((px0 + 28 - b_box[0], py0 + (48 - bh) // 2 - b_box[1]), badge_txt, font=f_badge, fill=(200, 75, 49))

    f_title = load_font(FONT_BOLD, 64)
    draw.text((64, 138), "國語字音字形", font=f_title, fill=(21, 38, 61))
    draw.text((64, 218), "國小・國中訓練平台", font=f_title, fill=(30, 58, 95))

    f_sub = load_font(FONT_REG, 28)
    draw.text((64, 314), "讓學生看見努力與速度，幫老師精準鎖定錯字", font=f_sub, fill=(71, 85, 105))

    # Feature chips (2 rows)
    chips = [
        ("讀音對照教育部辭典", (30, 58, 95)),
        ("艾賓浩斯錯字攻克", (200, 75, 49)),
        ("正式紙本卷列印", (45, 106, 79)),
        ("教師戰情室同步", (180, 83, 9)),
    ]
    f_chip = load_font(FONT_BOLD, 23)
    cx_pos, cy_pos = 64, 382
    for idx, (label, color) in enumerate(chips):
        col = idx % 2
        row = idx // 2
        x0 = cx_pos + col * 320
        y0 = cy_pos + row * 64
        draw.rounded_rectangle([x0, y0, x0 + 296, y0 + 48], radius=24, fill=(255, 255, 255), outline=color, width=2)
        draw.ellipse([x0 + 18, y0 + 17, x0 + 32, y0 + 31], fill=color)
        draw.text((x0 + 44, y0 + 10), label, font=f_chip, fill=color)

    # Bottom attribution line
    draw.line([(64, 530), (708, 530)], fill=(225, 214, 193), width=2)
    f_foot = load_font(FONT_BOLD, 24)
    draw.text((64, 548), "桃園市龍潭區石門國民小學  ・  阿凱老師設計開發", font=f_foot, fill=(71, 85, 105))

    return img


def main() -> None:
    # Generate icons
    draw_icon(512, maskable=False).save(PUBLIC / "icon-512.png")
    draw_icon(192, maskable=False).save(PUBLIC / "icon-192.png")
    draw_icon(180, maskable=False).save(PUBLIC / "apple-touch-icon.png")
    draw_icon(32, maskable=False).save(PUBLIC / "favicon-32.png")
    draw_icon(16, maskable=False).save(PUBLIC / "favicon-16.png")
    draw_icon(512, maskable=True).save(PUBLIC / "icon-maskable-512.png")
    draw_icon(192, maskable=True).save(PUBLIC / "icon-maskable-192.png")

    # Multi-size favicon.ico
    ico_src = draw_icon(256, maskable=False)
    ico_src.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

    # OG preview card 1200x630
    og_path = PUBLIC / "og-preview.png"
    draw_og_preview().save(og_path, format="PNG", optimize=True)

    # Compute SHA-256 first 12 chars and stamp index.html
    og_hash = hashlib.sha256(og_path.read_bytes()).hexdigest()[:12]
    index_path = ROOT / "index.html"
    html = index_path.read_text(encoding="utf-8")
    html = re.sub(r"og-preview\.png\?v=[A-Za-z0-9_]+", f"og-preview.png?v={og_hash}", html)
    index_path.write_text(html, encoding="utf-8")

    print(f"Assets generated successfully! OG hash = {og_hash}, size = {og_path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
