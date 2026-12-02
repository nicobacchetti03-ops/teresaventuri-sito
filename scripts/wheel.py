"""Genera la ruota degli archetipi (src/_includes/wheel.svg.njk).
Ariete in casa 1 a sinistra, segni in senso antiorario; simboli dei segni sull'anello interno,
aspetti (linee) al centro. Simboli: contorni del font DejaVu Sans (licenza libera Bitstream Vera)."""
import math
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

signs = ['Ariete','Toro','Gemelli','Cancro','Leone','Vergine','Bilancia','Scorpione','Sagittario','Capricorno','Acquario','Pesci']
font = TTFont('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
gs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
c = 200
def pt(r, deg): a = math.radians(deg); return c + r*math.cos(a), c + r*math.sin(a)

def glyph(ch, cx, cy, size):
    name = cmap[ord(ch)]; g = gs[name]
    b = g.width; s = size / upm
    pen = SVGPathPen(gs)
    # centre the glyph on (cx, cy): flip y, middle of advance width, middle of cap height (~0.36 em)
    tp = TransformPen(pen, (s, 0, 0, -s, cx - b*s/2, cy + 0.36*size))
    g.draw(tp)
    return pen.getCommands()

P, G, A = [], [], []
for i in range(12):
    a0 = 150 - 30*i; a1 = 180 - 30*i
    x0,y0 = pt(196,a0); x1,y1 = pt(196,a1); x2,y2 = pt(150,a1); x3,y3 = pt(150,a0)
    P.append(f'<path class="sec" id="zs{i}" d="M{x0:.1f} {y0:.1f}A196 196 0 0 1 {x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}A150 150 0 0 0 {x3:.1f} {y3:.1f}Z"/>')
for r, w in [(196,1.2),(150,1),(112,.8),(34,.8)]:
    G.append(f'<circle cx="200" cy="200" r="{r}" stroke-width="{w}"/>')
for i in range(12):
    ang = 180 - 30*i; x0,y0 = pt(112,ang); x1,y1 = pt(196,ang); w = 1.6 if ang % 90 == 0 else .9
    G.append(f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" stroke-width="{w}"/>')
for i in range(72):
    if i % 6 == 0: continue
    x0,y0 = pt(150,i*5); x1,y1 = pt(145,i*5)
    G.append(f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" stroke-width=".6"/>')

# aspects: points on the inner circle, joined like the aspect lines of a natal chart
pts = {k: pt(112, a) for k, a in {'a':-82,'b':38,'c':158,'d':-14,'e':196,'f':104,'g':-128}.items()}
pairs = [('a','b'),('b','c'),('c','a'),   # trigono
         ('d','e'),                        # opposizione
         ('g','f'),('d','f'),('e','g'),    # quadrati e sestili
         ('a','e')]
for p, q in pairs:
    (x0,y0),(x1,y1) = pts[p], pts[q]
    A.append(f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}"/>')

T = ''
for i, n in enumerate(signs):
    ang = 165 - 30*i; x,y = pt(173,ang); norm = ang % 360
    rot = norm-90 if 0 < norm < 180 else norm+90
    T += f'<text class="zn" id="zt{i}" x="{x:.1f}" y="{y:.1f}" text-anchor="middle" dominant-baseline="central" transform="rotate({rot:.1f} {x:.1f} {y:.1f})">{n}</text>'
    gx, gy = pt(131, ang)
    T += f'<path class="zg" id="zg{i}" d="{glyph(chr(0x2648+i), gx, gy, 19)}"><title>{n}</title></path>'

needle = '<g class="needle"><line x1="200" y1="200" x2="200" y2="58" stroke-width="2"/><circle cx="200" cy="200" r="6" fill="currentColor" stroke="none"/></g>'
svg = (f'<div class="wheel-wrap"><svg class="zwheel" viewBox="0 0 400 400" role="img" aria-label="Ruota dello zodiaco con i simboli dei segni: Ariete in casa 1 a sinistra, Bilancia a destra, Capricorno in alto, Cancro in basso">'
       f'{"".join(P)}<g class="aspects" fill="none" stroke="currentColor" stroke-width=".7">{"".join(A)}</g>'
       f'<g fill="none" stroke="currentColor">{"".join(G)}</g>{T}<g fill="none" stroke="currentColor">{needle}</g></svg></div>\n')
open('src/_includes/wheel.svg.njk', 'w').write(svg)
print(len(svg))
