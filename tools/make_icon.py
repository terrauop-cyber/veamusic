"""Draws assets/icon.ico and ui/icon.png: a violet play button in front of a big "69"."""
import io, struct
from PIL import Image, ImageDraw, ImageFilter, ImageFont

def tile(size, rad=175, cy=760, gap=232, px=760):
    im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    grad = Image.new('RGBA', (1, 1024))
    for y in range(1024):
        t = y / 1023
        grad.putpixel((0, y), (int(44 - 22 * t), int(22 - 10 * t), int(84 - 40 * t), 255))
    mask = Image.new('L', (1024, 1024), 0)
    ImageDraw.Draw(mask).rounded_rectangle((16, 16, 1007, 1007), 230, fill=255)
    im.paste(grad.resize((1024, 1024)), (0, 0), mask)
    small = size <= 32
    if not small:
        layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
        font = ImageFont.truetype(r'C:\Windows\Fonts\ariblk.ttf', px)
        d = ImageDraw.Draw(layer)
        # The digits stand apart so that the button between them hides neither.
        for ch, x in (('6', 512 - gap), ('9', 512 + gap)):
            l, t, r, b = d.textbbox((0, 0), ch, font=font)
            d.text((x - (l + r) / 2, 512 - (t + b) / 2), ch, font=font, fill=(158, 112, 255, 205))
        layer.putalpha(Image.composite(layer.getchannel('A'), Image.new('L', im.size, 0), mask))
        im = Image.alpha_composite(im, layer)
    if small:
        rad, cy = 400, 512
    glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((512 - rad - 14, cy - rad + 8, 512 + rad + 14, cy + rad + 36), fill=(12, 4, 30, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(26))
    glow.putalpha(Image.composite(glow.getchannel('A'), Image.new('L', im.size, 0), mask))
    im = Image.alpha_composite(im, glow)
    disc = Image.new('RGBA', (1, 1024))
    for y in range(1024):
        t = min(1, max(0, (y - cy + rad) / (2 * rad)))
        disc.putpixel((0, y), (int(178 - 54 * t), int(120 - 62 * t), 255 - int(18 * t), 255))
    dm = Image.new('L', im.size, 0)
    ImageDraw.Draw(dm).ellipse((512 - rad, cy - rad, 512 + rad, cy + rad), fill=255)
    im.paste(disc.resize((1024, 1024)), (0, 0), dm)
    q = rad * 0.5
    ImageDraw.Draw(im).polygon([(512 - q * .72, cy - q), (512 - q * .72, cy + q), (512 + q * 1.08, cy)], fill='white')
    return im.resize((size, size), Image.LANCZOS)

def main():
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    blobs = []
    for s in sizes:
        b = io.BytesIO(); tile(s).save(b, 'PNG'); blobs.append(b.getvalue())
    at = 6 + 16 * len(sizes); head = struct.pack('<HHH', 0, 1, len(sizes))
    for s, b in zip(sizes, blobs):
        head += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(b), at); at += len(b)
    open('assets/icon.ico', 'wb').write(head + b''.join(blobs))
    tile(64).save('ui/icon.png')

if __name__ == '__main__':
    main()
