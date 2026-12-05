"""Pictures for the demo coins: one emoji on a colour, like most coins on a launchpad. python demo-pics.py <folder>"""
import sys, os
from PIL import Image, ImageDraw, ImageFont

COINS = [
    ('pepq', '🐸', '#1F8A4C', '#7BE495'), ('scat', '🐱', '#2B2D42', '#8D99AE'), ('phot', '🌙', '#0B1D51', '#3A5BD9'),
    ('pdoge', '🐶', '#F2C14E', '#F78154'), ('bbody', '🔥', '#1A1A1A', '#5C1A0B'), ('qbit', '🎲', '#E63946', '#F1FAEE'),
    ('fthr', '🪶', '#CCFF00', '#9BE000'), ('bana', '🍌', '#FFE66D', '#FF9F1C'), ('quack', '🦆', '#8ECAE6', '#219EBC'),
    ('wave', '🌊', '#023E8A', '#90E0EF'), ('latt', '💎', '#F8F9FA', '#CED4DA'), ('bug', '🐛', '#606C38', '#DDA15E'),
    ('fuel', '🚀', '#3C096C', '#FF6D00'), ('mole', '🦔', '#D4A373', '#FAEDCD'), ('maybe', '🤷', '#FFAFCC', '#A2D2FF'),
    ('phi', '🌻', '#FFB703', '#FB8500'),
]
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def main(out):
    os.makedirs(out, exist_ok=True)
    font = ImageFont.truetype('C:/Windows/Fonts/seguiemj.ttf', 250)
    for name, glyph, a, b in COINS:
        n, ca, cb = 480, rgb(a), rgb(b)
        im = Image.new('RGB', (n, n))
        px = im.load()
        for y in range(n):
            for x in range(n):
                t = (x + y) / (2 * n - 2)
                px[x, y] = tuple(round(ca[i] + (cb[i] - ca[i]) * t) for i in range(3))
        d = ImageDraw.Draw(im)
        box = d.textbbox((0, 0), glyph, font=font, embedded_color=True)
        d.text(((n - box[2] - box[0]) / 2, (n - box[3] - box[1]) / 2), glyph, font=font, embedded_color=True)
        im.save(os.path.join(out, f'{name}.png'), optimize=True)
    print(len(COINS), 'pictures in', out)

main(sys.argv[1])
