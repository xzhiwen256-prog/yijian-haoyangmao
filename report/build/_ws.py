import pypdfium2 as pdfium
from PIL import Image
import os

PDF = r"C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build\final.pdf"
OUT = r"C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build\pngf"
os.makedirs(OUT, exist_ok=True)
doc = pdfium.PdfDocument(PDF)
rows = []
for i, page in enumerate(doc):
    bmp = page.render(scale=1.4)
    rgb = bmp.to_pil().convert("RGB")
    rgb.save(os.path.join(OUT, "p%02d.png" % (i + 1)))
    img = rgb.convert("L")
    w, h = img.size
    px = img.load()
    top = int(h * 0.06); bot = int(h * 0.90)
    last = top
    for y in range(bot - 1, top - 1, -1):
        if any(px[x, y] < 245 for x in range(0, w, 2)):
            last = y; break
    rows.append({"page": i + 1, "tail": round((bot - last) / (bot - top), 3)})
print("max_tail", max(r["tail"] for r in rows))
print([r["tail"] for r in rows])
