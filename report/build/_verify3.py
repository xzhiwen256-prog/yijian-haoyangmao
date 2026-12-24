import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
sec = {}; info = []; imgs = []; txt = []
for i, pg in enumerate(rd.pages):
    t = pg.extract_text() or ''
    txt.append(t)
    flat = re.sub(r'\s+', '', t)
    lines = [l.strip() for l in t.split('\n') if l.strip()]
    info.append([i+1, len(lines)])
    for k in range(1, 10):
        if 'PART0%d' % k in flat and ('s%d' % k) not in sec:
            sec['s%d' % k] = i + 1
    res = pg.get('/Resources') or {}
    xo = res.get('/XObject'); n = 0
    if xo:
        for kk, vv in xo.get_object().items():
            if vv.get_object().get('/Subtype') == '/Image': n += 1
    imgs.append(n)
toc_flat = re.sub(r'\s+', '', txt[1])
toc_pgs = [int(x) for x in re.findall(r'P\.(\d+)', toc_flat)]
alltext = '\n'.join(txt)
print(json.dumps({'total': len(rd.pages), 'sections': sec, 'toc_refs': toc_pgs,
  'toc_matches': toc_pgs == [sec['s%d' % k] for k in range(1, 10)],
  'images': imgs, 'total_images': sum(imgs),
  'sizes': sorted(set((round(float(p.mediabox.width),1), round(float(p.mediabox.height),1)) for p in rd.pages)),
  'min_lines': min(n for _, n in info), 'line_counts': info,
  'replacement_char': '\ufffd' in alltext, 'text_chars': len(alltext)}, ensure_ascii=False, indent=1))