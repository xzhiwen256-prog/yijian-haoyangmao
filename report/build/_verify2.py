import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
sec = {}; info = []; imgs = []; txt_all = []
for i, pg in enumerate(rd.pages):
    t = pg.extract_text() or ''
    txt_all.append(t)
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
toc_flat = re.sub(r'\s+', '', txt_all[1])
toc_pgs = re.findall(r'P\.(\d+)', toc_flat)
links = 0
for pg in rd.pages:
    ann = pg.get('/Annots')
    if ann:
        for a in ann.get_object():
            try:
                if a.get_object().get('/Subtype') == '/Link': links += 1
            except Exception: pass
alltext = '\n'.join(txt_all)
out = {'total': len(rd.pages), 'sections': sec, 'images_per_page': imgs, 'total_images': sum(imgs),
       'link_annots': links, 'toc_page_refs_in_order': toc_pgs,
       'sizes': sorted(set((round(float(p.mediabox.width),1), round(float(p.mediabox.height),1)) for p in rd.pages)),
       'min_lines': min(n for _, n in info), 'line_counts': info,
       'has_replacement_char': '\ufffd' in alltext, 'text_chars': len(alltext)}
print(json.dumps(out, ensure_ascii=False, indent=1))