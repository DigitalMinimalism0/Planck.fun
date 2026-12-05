"""Turns the black-and-white pictures in this folder into the cobalt pixel prints of the site.
   python apps/web/art/make.py    (needs Pillow and numpy; resvg is not needed)"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'art'); os.makedirs(OUT, exist_ok=True)
BLUE = np.array([27, 31, 176.]); DEEP = np.array([17, 20, 140.]); PALE = np.array([240, 241, 255.]); MID = np.array([104, 112, 232.])
B = np.array([[0]])
for _ in range(3): B = np.block([[4*B, 4*B+2], [4*B+3, 4*B+1]])
B = (B + .5) / 64

def load(n): return np.asarray(Image.open(os.path.join(HERE, n + '.webp')).convert('L'), float) / 255

# The brand mark: a P built from squares. One square leaves its corner.
MARK = [(x, y, 1) for y, row in enumerate(['####.', '##.##', '##.##', '####.', '##...', '##...']) for x, c in enumerate(row) if c == '#'] + [(4.16, -.16, .62), (5.12, -1.02, .36)]
def mark(size, angle=0, squash=1.0):
    k = 4; u = size*k/8; im = Image.new('L', (size*k, size*k), 0); d = ImageDraw.Draw(im); ox, oy = u*1.25, u*1.55
    for x, y, s in MARK: d.rectangle([ox+x*u+u*(1-s)*0, oy+y*u, ox+(x+s)*u-1, oy+(y+s)*u-1], fill=255)
    return im.resize((int(size*squash), size), Image.LANCZOS).rotate(angle, expand=True, resample=Image.BICUBIC)

def paste(a, w, h, height, x, y, fade=0.0):
    """Puts a picture of the given height on an empty field."""
    ih, iw = a.shape; nw = int(iw*height/ih)
    im = np.asarray(Image.fromarray((a*255).astype('uint8')).resize((nw, height), Image.LANCZOS), float)/255
    m = np.ones(nw)
    if fade: n = int(nw*fade); m[:n] = np.linspace(0, 1, n)**1.4
    im = im*m[None, :]
    o = np.zeros((h, w))
    x0, y0, x1, y1 = max(0, x), max(0, y), min(w, x+nw), min(h, y+height)
    o[y0:y1, x0:x1] = im[y0-y:y1-y, x0-x:x1-x]
    return o

def curve(a, gamma=.72, gain=1.08, floor=.03): return np.clip((np.clip(a-floor, 0, 1)/(1-floor))**gamma*gain, 0, 1)

def edge(a, n=3):
    """Soft darkening at the border, so nothing ends in a hard cut."""
    return a

def prints(a, name, cell=3, scale=2, levels=7, quality=None, bg=BLUE):
    """One square per cell. Its tone is dithered to a few steps; a thin seam shows between lit squares."""
    h, w = a.shape; gw, gh = w//cell, h//cell
    g = np.asarray(Image.fromarray((np.clip(a, 0, 1)*255).astype('uint8')).resize((gw, gh), Image.BOX), float)/255
    th = np.tile(B, (gh//8+1, gw//8+1))[:gh, :gw]
    q = np.floor(g*(levels-1)+th*.999)/(levels-1)
    q = np.where(g < .012, 0, q)
    t = q[..., None]
    col = np.where(t < .5, bg+(MID-bg)*(t/.5), MID+(PALE-MID)*((t-.5)/.5))
    px = cell*scale; big = np.repeat(np.repeat(col, px, 0), px, 1)
    seam = np.zeros((gh*px, gw*px), bool); seam[px-1::px, :] = True; seam[:, px-1::px] = True
    big[seam] = big[seam]*.62 + bg*.38
    im = Image.fromarray(big.clip(0, 255).astype('uint8'))
    pal = im.quantize(64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    p = os.path.join(OUT, name + '.webp'); pal.convert('RGB').save(p, lossless=True, method=6)
    Image.fromarray((g*255).astype('uint8')).save(os.path.join(OUT, name + '-map.webp'), quality=86) if quality == 'map' else None
    print(name, im.size, os.path.getsize(p)//1024, 'KB')

def coin(a):
    """Presses the mark into the glowing face of the coin."""
    h, w = a.shape; m = mark(430, 8, .88)
    full = Image.new('L', (w, h), 0); full.paste(m, (int(w*.452-m.width/2), int(h*.437-m.height/2)))
    soft = np.asarray(full.filter(ImageFilter.GaussianBlur(1.6)), float)/255
    lit = np.asarray(full.filter(ImageFilter.GaussianBlur(5)), float)/255
    shift = np.roll(np.roll(lit, 5, 0), 5, 1)
    yy, xx = np.mgrid[0:h, 0:w]; r = np.hypot((xx-w*.47)/(w*.2), (yy-h*.47)/(h*.34))
    shade = 1-.30*np.clip(r-.25, 0, 1)
    base = a*np.where(a > .55, shade, 1)
    return np.clip(base - soft*.62*(a > .5) + np.clip(shift-lit, 0, 1)*.0, 0, 1)

def mosaic():
    """The page background. One pixel is one cell; the style sheet shows it 36 times as large."""
    r = np.random.default_rng(1900); w, h = 60, 40
    x, y = np.meshgrid(np.arange(w)/(w-1), np.arange(h)/(h-1))
    base = .18 + .5*np.sin(np.pi*x*2 - .9)**2*.5 + .25*y
    v = np.clip(base + r.normal(0, .17, (h, w)) + (r.random((h, w)) > .93)*.38 - (r.random((h, w)) > .9)*.3, 0, 1)
    v *= np.clip(1.06 - y*1.1, 0, 1)
    page, deep, white = np.array([242, 243, 254.]), np.array([204, 209, 251.]), np.array([255, 255, 255.])
    lo = np.clip((.2 - v)/.2, 0, 1)[..., None]*np.clip(1.1 - y*1.2, 0, 1)[..., None]
    c = page + (deep-page)*v[..., None]**1.25; c = c + (white-c)*lo
    Image.fromarray(c.round().astype('uint8')).save(os.path.join(OUT, 'mosaic.png'), optimize=True)

def icons():
    """The mark on cobalt, for browsers, phones and the share picture."""
    pub = os.path.join(HERE, '..', 'public')
    def icon(size, pad, radius):
        k = 8; n = size*k; im = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, n-1, n-1], n*radius, fill=(27, 31, 176, 255))
        u = n*(1-2*pad)/7.02; ox = n/2-u*5.48/2; oy = n/2-u*7.02/2+u*1.02
        for x, y, s in MARK: d.rectangle([ox+x*u, oy+y*u, ox+(x+s)*u-1, oy+(y+s)*u-1], fill=(255, 255, 255, 255))
        return im.resize((size, size), Image.LANCZOS)
    for n in (192, 512): icon(n, .2, .16).save(os.path.join(pub, f'icon-{n}.png')); icon(n, .27, 0).save(os.path.join(pub, f'icon-maskable-{n}.png'))
    icon(180, .22, 0).convert('RGB').save(os.path.join(pub, 'apple-touch-icon.png'))
    icon(256, .16, .16).save(os.path.join(pub, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    u = 100*.64/7.02; ox = 50-u*5.48/2; oy = 50-u*7.02/2+u*1.02
    cells = ''.join(f'<rect x="{ox+x*u:.2f}" y="{oy+y*u:.2f}" width="{s*u+.05:.2f}" height="{s*u+.05:.2f}"/>' for x, y, s in MARK)
    open(os.path.join(pub, 'icon.svg'), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="14" fill="#1B1FB0"/><g fill="#fff">{cells}</g></svg>')

def main(only=None):
    hero = curve(coin(load('hero')))
    jobs = {
        'hero': lambda: prints(paste(hero, 1152, 480, 560, 190, -38, .34), 'hero', quality='map'),
        'hero-s': lambda: prints(paste(hero, 390, 560, 380, -70, -14, .16), 'hero-s', quality='map'),
        'vault': lambda: prints(paste(curve(load('vault')), 540, 480, 560, -10, -40), 'vault'),
        'verify': lambda: prints(paste(curve(load('verify')), 540, 420, 560, -10, -90), 'verify'),
        'press': lambda: prints(paste(curve(load('press')), 360, 240, 380, -20, -80), 'press'),
        'pinch': lambda: prints(paste(curve(load('pinch')), 360, 240, 330, 0, -40), 'pinch'),
        'cup': lambda: prints(paste(curve(load('vault')), 360, 240, 380, -10, -60), 'cup'),
        'lost': lambda: prints(paste(curve(load('lost')), 720, 420, 480, 0, -20), 'lost'),
        'mosaic': mosaic, 'icons': icons,
        'og': lambda: prints(paste(curve(coin(load('hero'))), 1200, 630, 700, 250, -40, .3), 'og-art', cell=3, scale=1),
        'toss': lambda: prints(paste(curve(load('toss')), 1152, 300, 420, 420, -70, .25), 'toss'),
    }
    for k, f in jobs.items():
        if not only or k in only: f()

main(sys.argv[1:])
