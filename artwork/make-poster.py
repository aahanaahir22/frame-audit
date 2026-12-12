"""Render the editable typography onto the original background, in source coordinates."""
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont, ImageOps
from fontTools.ttLib import TTFont

here = Path(__file__).resolve().parent
root = here.parent
img = ImageOps.fit(Image.open(here / "night-signal-background.webp").convert("RGB"), (1000, 1000))
wash = Image.new("RGBA", img.size)
ink = ImageDraw.Draw(wash)
ink.rectangle((0, 0, 1000, 310), fill=(14, 7, 26, 32))
ink.rectangle((35, 35, 965, 965), outline=(217, 183, 255, 145), width=2)
img = Image.alpha_composite(img.convert("RGBA"), wash)
draw = ImageDraw.Draw(img)

def font(family, weight, size):
    data = root / "node_modules" / "@fontsource" / family / "files" / f"{family}-latin-{weight}-normal.woff"
    face = TTFont(data)
    face.flavor = None
    stream = BytesIO()
    face.save(stream)
    stream.seek(0)
    return ImageFont.truetype(stream, size)

head = font("barlow-condensed", 800, 131)
artist = font("barlow-condensed", 800, 87)
label = font("ibm-plex-mono", 500, 24)
mini = font("ibm-plex-mono", 500, 17)
draw.text((85, 74), "AFTER DARK PRESENTS", font=mini, fill="#cefaff", anchor="lt")
draw.text((83, 100), "NIGHT SIGNAL", font=head, fill="#efe4ff", anchor="lt", stroke_width=1)
draw.line((86, 218, 914, 218), fill="#d8bcff", width=2)
draw.text((90, 232), "A LIVE ELECTRONIC TRANSMISSION", font=mini, fill="#f1e9ff", anchor="lt")
draw.rectangle((250, 402, 665, 505), fill="#11091e", outline="#d8baff", width=2)
draw.text((458, 448), "LUMA PHASE", font=artist, fill="#f8eaff", anchor="mm")
draw.rectangle((143, 551, 357, 594), fill="#150c28", outline="#e5cfff", width=2)
draw.text((250, 572), "14 NOV 2027", font=label, fill="#f6efff", anchor="mm")
draw.rectangle((452, 647, 661, 701), fill="#cbfaff")
draw.text((557, 673), "BOOK TICKETS", font=label, fill="#110b20", anchor="mm")
draw.text((85, 909), "NIGHT SIGNAL / LIVE", font=mini, fill="#f3e8ff", anchor="lt")
draw.text((916, 909), "DOORS 21:00", font=mini, fill="#f3e8ff", anchor="rt")
base=img.copy()

def disclosure(image, top, terms="Terms apply"):
    layer=ImageDraw.Draw(image)
    layer.rectangle((565,top,749,top+39), fill="#150c28", outline="#e5cfff", width=2)
    layer.text((575,top+6),"18+ EVENT", font=mini, fill="#f6efff", anchor="lt")
    layer.text((575,top+21),terms, font=mini, fill="#f6efff", anchor="lt")

disclosure(img,863)
replacement=base.copy()
disclosure(replacement,559,"ID required")
replacement.convert("RGB").save(root / "public" / "night-signal-disclaimer.webp", quality=93, method=6)
disclosure(base,559)
base.convert("RGB").save(root / "public" / "night-signal-wide.webp", quality=93, method=6)
poster = img.convert("RGB")
poster.save(root / "public" / "night-signal.webp", quality=93, method=6)
poster.resize((720, 720), Image.Resampling.LANCZOS).save(
    root / "public" / "night-signal-hero.webp", quality=84, method=6
)
