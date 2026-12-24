import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
sec = {}; txt = []; imgs = []
for i, pg in enumerate(rd.pages):
    t = pg.extract_text() or ''
    txt.append(t)
    flat = re.sub(r'\s+', '', t)
    for k in range(1, 10):
        if 'PART0%d' % k in flat and ('s%d' % k) not in sec:
            sec['s%d' % k] = i + 1
    res = pg.get('/Resources') or {}
    xo = res.get('/XObject'); n = 0
    if xo:
        for kk, vv in xo.get_object().items():
            if vv.get_object().get('/Subtype') == '/Image': n += 1
    imgs.append(n)
toc = re.sub(r'\s+', '', txt[1])
toc_pgs = [int(x) for x in re.findall(r'P\.(\d+)(?!\d)', toc)]
expected = [sec['s%d' % k] for k in range(1, 10)]
named = sorted(rd.named_destinations.keys())
linkcount = 0
for pg in rd.pages:
    a = pg.get('/Annots')
    if a:
        for x in a.get_object():
            try:
                if x.get_object().get('/Subtype') == '/Link': linkcount += 1
            except Exception: pass
alltext = '\n'.join(txt)
print(json.dumps({'pages': len(rd.pages), 'sections': sec, 'toc_refs': toc_pgs, 'toc_ok': toc_pgs == expected,
  'expected': expected, 'named_dests': named, 'link_annots': linkcount,
  'images_total': sum(imgs), 'images_per_page': imgs,
  'page_sizes': sorted(set((round(float(p.mediabox.width),1), round(float(p.mediabox.height),1)) for p in rd.pages)),
  'text_chars': len(alltext), 'replacement_char': '\ufffd' in alltext,
  'has_footer': all(('第' in t and '页' in t) for t in txt)}, ensure_ascii=False, indent=1))