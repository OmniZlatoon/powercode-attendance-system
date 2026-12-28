"""Generates the PowerCode "P" logo assets from its vector geometry.

The geometry was measured from UI_screens_design/P_logo.jpg and is kept here
as the single source of truth, so every asset stays sharp at any density
instead of being scaled from the JPEG.

Run from mobile-app (needs Pillow):

    python scripts/generate-brand-assets.py

Writes:
  android/app/src/main/res/drawable/ic_launcher_foreground.xml   adaptive icon
  android/app/src/main/res/drawable/ic_launcher_monochrome.xml   themed icon
  android/app/src/main/res/mipmap-anydpi-v26/ic_launcher(_round).xml
  android/app/src/main/res/values/ic_launcher_background.xml
  android/app/src/main/res/mipmap-*/ic_launcher(_round).png      Android 7.x
  android/app/src/main/ic_launcher-playstore.png                 512 x 512
  src/assets/brand/logo(@2x,@3x).png                             in-app mark
"""

import math
import os

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')

# Google brand colours.
RED, YELLOW, GREEN, BLUE = '#EA4335', '#FBBC04', '#34A853', '#4285F4'
BACKGROUND = '#FFFFFF'

# --- Geometry, in letter units (origin at the stem's top-left corner) -------
STEM_RIGHT = 93.9            # stem width
CX, CY = 139.25, 147.6       # centre of the bowl's two arcs
R_OUT, R_IN = 147.6, 54.6    # bowl and counter radii
WIDTH, HEIGHT = CX + R_OUT, 431.5
COUNTER_TOP, COUNTER_BOTTOM = CY - R_IN, CY + R_IN
BOWL_BOTTOM = CY + R_OUT

# Colour seams as (point, direction) lines.
SEAM_ANGLE = math.radians(-38.5)
SEAM_RED_YELLOW = ((0.0, 0.0), (STEM_RIGHT, COUNTER_TOP))
SEAM_GREEN_YELLOW = ((STEM_RIGHT, COUNTER_BOTTOM),
                     (0.0, COUNTER_BOTTOM + STEM_RIGHT * math.tan(-SEAM_ANGLE)))
SEAM_BLUE_RED = ((226.3, 96.8),
                 (226.3 + math.cos(SEAM_ANGLE), 96.8 + math.sin(SEAM_ANGLE)))
SEAM_BLUE_GREEN = ((1.5, 0.0), (2.5, 1.0))   # x - y = 1.5

# How far a piece drawn earlier reaches under the piece drawn over it, so
# anti-aliased edges never leave a light hairline between two colours.
UNDERLAP = 2.0


def offset(line, toward, distance):
    """The line moved `distance` along its normal, to the side of `toward`."""
    (x1, y1), (x2, y2) = line
    dx, dy = x2 - x1, y2 - y1
    length = math.hypot(dx, dy)
    nx, ny = -dy / length, dx / length
    if (toward[0] - x1) * nx + (toward[1] - y1) * ny < 0:
        nx, ny = -nx, -ny
    return ((x1 + nx * distance, y1 + ny * distance),
            (x2 + nx * distance, y2 + ny * distance))


def at_x(line, x):
    (x1, y1), (x2, y2) = line
    return (x, y1 + (y2 - y1) * (x - x1) / (x2 - x1))


def at_y(line, y):
    (x1, y1), (x2, y2) = line
    return (x1 + (x2 - x1) * (y - y1) / (y2 - y1), y)


def on_circle(line, radius, prefer):
    """Where the line meets the bowl circle, nearest to `prefer`."""
    (x1, y1), (x2, y2) = line
    dx, dy = x2 - x1, y2 - y1
    fx, fy = x1 - CX, y1 - CY
    a = dx * dx + dy * dy
    b = 2 * (fx * dx + fy * dy)
    c = fx * fx + fy * fy - radius * radius
    root = math.sqrt(b * b - 4 * a * c)
    points = [(x1 + t * dx, y1 + t * dy)
              for t in ((-b - root) / (2 * a), (-b + root) / (2 * a))]
    return min(points, key=lambda p: math.dist(p, prefer))


# Path commands: ('M', p), ('L', p), ('A', radius, clockwise, p), ('Z',)
def red():
    s3o = on_circle(SEAM_BLUE_RED, R_OUT, (230, 70))
    s3i = on_circle(SEAM_BLUE_RED, R_IN, (190, 125))
    return [('M', (0.0, 0.0)), ('L', (CX, 0.0)), ('A', R_OUT, True, s3o),
            ('L', s3i), ('A', R_IN, False, (CX, COUNTER_TOP)),
            ('L', (STEM_RIGHT, COUNTER_TOP)), ('Z',)]


def yellow():
    seam = offset(SEAM_RED_YELLOW, (STEM_RIGHT, 0.0), UNDERLAP)
    return [('M', (0.0, 0.0)), ('L', at_y(seam, 0.0)),
            ('L', at_x(seam, STEM_RIGHT)), ('L', (STEM_RIGHT, COUNTER_BOTTOM)),
            ('L', SEAM_GREEN_YELLOW[1]), ('Z',)]


def blue():
    seam = offset(SEAM_BLUE_RED, (CX, 0.0), UNDERLAP)
    s3o = on_circle(seam, R_OUT, (230, 70))
    s3i = on_circle(seam, R_IN, (190, 125))
    s4o = on_circle(SEAM_BLUE_GREEN, R_OUT, (250, 250))
    s4i = on_circle(SEAM_BLUE_GREEN, R_IN, (180, 180))
    return [('M', s3o), ('A', R_OUT, True, s4o), ('L', s4i),
            ('A', R_IN, False, s3i), ('Z',)]


def green():
    s4 = offset(SEAM_BLUE_GREEN, (WIDTH, CY), UNDERLAP)
    s4o = on_circle(s4, R_OUT, (250, 250))
    s4i = on_circle(s4, R_IN, (180, 180))
    s2 = offset(SEAM_GREEN_YELLOW, (0.0, 0.0), UNDERLAP)
    return [('M', s4o), ('A', R_OUT, True, (CX, BOWL_BOTTOM)),
            ('L', (STEM_RIGHT, BOWL_BOTTOM)), ('L', (STEM_RIGHT, HEIGHT)),
            ('L', (0.0, HEIGHT)), ('L', at_x(s2, 0.0)),
            ('L', at_x(s2, STEM_RIGHT)), ('L', (STEM_RIGHT, COUNTER_BOTTOM)),
            ('L', (CX, COUNTER_BOTTOM)), ('A', R_IN, False, s4i), ('Z',)]


def silhouette():
    """The whole letter; the counter is a hole under the even-odd rule."""
    return [('M', (0.0, 0.0)), ('L', (CX, 0.0)),
            ('A', R_OUT, True, (CX, BOWL_BOTTOM)),
            ('L', (STEM_RIGHT, BOWL_BOTTOM)), ('L', (STEM_RIGHT, HEIGHT)),
            ('L', (0.0, HEIGHT)), ('Z',),
            ('M', (STEM_RIGHT, COUNTER_TOP)), ('L', (CX, COUNTER_TOP)),
            ('A', R_IN, True, (CX, COUNTER_BOTTOM)),
            ('L', (STEM_RIGHT, COUNTER_BOTTOM)), ('Z',)]


# Painted in this order: each piece overlaps the underlap of the one before.
PIECES = [(GREEN, green), (YELLOW, yellow), (BLUE, blue), (RED, red)]


# --- Vector drawables --------------------------------------------------------
def fmt(value):
    text = f'{value:.2f}'.rstrip('0').rstrip('.')
    return '0' if text == '-0' else text


def path_data(commands):
    out = []
    for command in commands:
        kind = command[0]
        if kind in ('M', 'L'):
            out.append(f'{kind}{fmt(command[1][0])},{fmt(command[1][1])}')
        elif kind == 'A':
            _, radius, clockwise, (x, y) = command
            out.append(f'A{fmt(radius)},{fmt(radius)} 0 0,{1 if clockwise else 0}'
                       f' {fmt(x)},{fmt(y)}')
        else:
            out.append('Z')
    return ' '.join(out)


# Adaptive icons: 108dp canvas, 72dp shown, 66dp safe circle. The letter's
# corners stay 13.8dp from the centre's 33dp safe radius.
ICON_LETTER_HEIGHT_DP = 46.0


def vector(paths):
    scale = ICON_LETTER_HEIGHT_DP / HEIGHT
    tx = 54 - WIDTH * scale / 2
    ty = 54 - ICON_LETTER_HEIGHT_DP / 2
    body = '\n'.join(
        f'        <path\n            android:fillColor="{color}"\n'
        + (f'            android:fillType="evenOdd"\n' if even_odd else '')
        + f'            android:pathData="{path_data(commands)}" />'
        for color, commands, even_odd in paths)
    return ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- Generated by scripts/generate-brand-assets.py; do not edit. -->\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="108dp"\n    android:height="108dp"\n'
            '    android:viewportWidth="108"\n    android:viewportHeight="108">\n'
            f'    <group\n        android:scaleX="{scale:.6f}"\n'
            f'        android:scaleY="{scale:.6f}"\n'
            f'        android:translateX="{tx:.4f}"\n'
            f'        android:translateY="{ty:.4f}">\n'
            f'{body}\n    </group>\n</vector>\n')


ADAPTIVE = ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- Generated by scripts/generate-brand-assets.py; do not edit. -->\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/ic_launcher_background" />\n'
            '    <foreground android:drawable="@drawable/ic_launcher_foreground" />\n'
            '    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n'
            '</adaptive-icon>\n')

COLOR_RESOURCE = ('<?xml version="1.0" encoding="utf-8"?>\n'
                  '<!-- Generated by scripts/generate-brand-assets.py; do not edit. -->\n'
                  '<resources>\n'
                  f'    <color name="ic_launcher_background">{BACKGROUND}</color>\n'
                  '</resources>\n')


# --- Raster rendering -------------------------------------------------------
SUPERSAMPLE = 8


def polygon(commands, scale, ox, oy):
    """Flattens a path into polygons in pixels (arcs every 0.25 degrees)."""
    polygons, current, last = [], [], None
    for command in commands:
        kind = command[0]
        if kind == 'M':
            if current:
                polygons.append(current)
            current, last = [command[1]], command[1]
        elif kind == 'L':
            current.append(command[1])
            last = command[1]
        elif kind == 'A':
            _, radius, clockwise, end = command
            a0 = math.atan2(last[1] - CY, last[0] - CX)
            a1 = math.atan2(end[1] - CY, end[0] - CX)
            sweep = (a1 - a0) % (2 * math.pi) if clockwise else -((a0 - a1) % (2 * math.pi))
            steps = max(2, int(abs(math.degrees(sweep)) * 4))
            for i in range(1, steps + 1):
                a = a0 + sweep * i / steps
                current.append((CX + radius * math.cos(a), CY + radius * math.sin(a)))
            last = end
    if current:
        polygons.append(current)
    return [[(ox + x * scale, oy + y * scale) for x, y in poly] for poly in polygons]


def letter_layer(size, letter_height, centre=None):
    """The coloured letter on a transparent square canvas of `size` pixels."""
    big = size * SUPERSAMPLE
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    scale = letter_height * SUPERSAMPLE / HEIGHT
    cx, cy = centre or (big / 2, big / 2)
    ox, oy = cx - WIDTH * scale / 2, cy - HEIGHT * scale / 2
    for color, build in PIECES:
        for poly in polygon(build(), scale, ox, oy):
            draw.polygon(poly, fill=color)
    return downsample(canvas, size)


def downsample(image, size):
    return image.convert('RGBa').resize((size, size), Image.LANCZOS).convert('RGBA')


def legacy_icon(size, round_shape):
    """A white tile with a soft shadow, as launchers before Android 8 expect."""
    big = size * SUPERSAMPLE
    unit = big / 48                     # one dp at this density
    shadow = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    tile = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    box = (2 * unit, 2 * unit, big - 2 * unit, big - 2 * unit)
    shadow_box = (box[0], box[1] + unit * 0.75, box[2], box[3] + unit * 0.75)
    if round_shape:
        ImageDraw.Draw(shadow).ellipse(shadow_box, fill=(0, 0, 0, 70))
        ImageDraw.Draw(tile).ellipse(box, fill=BACKGROUND)
    else:
        radius = 8 * unit
        ImageDraw.Draw(shadow).rounded_rectangle(shadow_box, radius, fill=(0, 0, 0, 70))
        ImageDraw.Draw(tile).rounded_rectangle(box, radius, fill=BACKGROUND)
    shadow = shadow.filter(ImageFilter.GaussianBlur(unit * 0.9))
    base = Image.alpha_composite(shadow, tile)
    icon = downsample(base, size)
    letter_dp = 24 if round_shape else 26
    return Image.alpha_composite(icon, letter_layer(size, size * letter_dp / 48))


def playstore_icon():
    size = 512
    icon = Image.new('RGBA', (size, size), BACKGROUND)
    letter = letter_layer(size, size * ICON_LETTER_HEIGHT_DP / 72)
    return Image.alpha_composite(icon, letter).convert('RGB')


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(text)


def save(image, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.save(path, optimize=True)


def main():
    write(os.path.join(RES, 'drawable', 'ic_launcher_foreground.xml'),
          vector([(color, build(), False) for color, build in PIECES]))
    write(os.path.join(RES, 'drawable', 'ic_launcher_monochrome.xml'),
          vector([('#FF000000', silhouette(), True)]))
    for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        write(os.path.join(RES, 'mipmap-anydpi-v26', name), ADAPTIVE)
    write(os.path.join(RES, 'values', 'ic_launcher_background.xml'), COLOR_RESOURCE)

    for density, size in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96),
                          ('xxhdpi', 144), ('xxxhdpi', 192)):
        folder = os.path.join(RES, f'mipmap-{density}')
        save(legacy_icon(size, False), os.path.join(folder, 'ic_launcher.png'))
        save(legacy_icon(size, True), os.path.join(folder, 'ic_launcher_round.png'))

    save(playstore_icon(),
         os.path.join(ROOT, 'android', 'app', 'src', 'main', 'ic_launcher-playstore.png'))

    # In-app mark: the letter fills 84% of a square box (BrandMark's `size`).
    for suffix, size in (('', 64), ('@2x', 128), ('@3x', 192)):
        save(letter_layer(size, size * 0.84),
             os.path.join(ROOT, 'src', 'assets', 'brand', f'logo{suffix}.png'))


if __name__ == '__main__':
    main()
