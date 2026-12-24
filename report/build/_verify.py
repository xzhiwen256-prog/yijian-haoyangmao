import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
sec = {}
info = []
imgs = []
txt_all = []
for i, pg in enumerate(rd.pages):
    t = pg.extract_text() or ''
    txt_all.append(t)
    flat = re.sub(r'\s+', '', t)
    lines = [l.strip() for l in t.split('\n') if l.strip()]
    info.append({'p': i+1, 'n': len(lines)})
    for k in range(1, 10):
        if 'PART0%d' % k in flat and ('s%d' % k) not in sec:
            sec['s%d' % k] = i + 1
    res = pg.get('/Resources') or {}
    xo = res.get('/XObject')
    n = 0
    if xo:
        for kk, vv in xo.get_object().items():
            if vv.get_object().get('/Subtype') == '/Image': n += 1
    imgs.append(n)
toc = txt_all[1]
toc_pgs = dict(re.findall(r'P\.(\d+)', toc))
links = 0
for pg in rd.pages:
    ann = pg.get('/Annots')
    if ann:
        for a in ann.get_object():
            try:
                ao = a.get_object()
                if ao.get('/Subtype') == '/Link': links += 1
            except Exception: pass
out = {'total': len(rd.pages), 'sections': sec, 'images_per_page': imgs, 'total_images': sum(imgs),
       'link_annots': links, 'toc_page_refs': toc_pgs,
       'expected_toc': {'s1':3,'s2':4,'s3':6,'s4':9,'s5':11,'s6':13,'s7':15,'s8':17,'s9':19},
       'sizes': sorted(set((round(float(p.mediabox.width),1), round(float(p.mediabox.height),1)) for p in rd.pages)),
       'line_counts': info}
alltext = '\n'.join(txt_all)
out['has_tofu'] = ('\ufffd' in alltext)
out['chars'] = len(alltext)
print(json.dumps(out, ensure_ascii=False, indent=1))