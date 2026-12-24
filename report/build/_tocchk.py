import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
toc_raw = rd.pages[1].extract_text() or ''
flat = re.sub(r'\s+', '', toc_raw)
vals = []
for chunk in flat.split('P.')[1:]:
    m = re.match(r'(\d{1,2})', chunk)
    vals.append(int(m.group(1)) if m else None)
sec = {}
for i, pg in enumerate(rd.pages):
    f = re.sub(r'\s+', '', pg.extract_text() or '')
    for k in range(1, 10):
        if 'PART0%d' % k in f and ('s%d' % k) not in sec:
            sec['s%d' % k] = i + 1
expected = [sec['s%d' % k] for k in range(1, 10)]
print(json.dumps({'toc_values': vals, 'actual_section_pages': expected, 'toc_ok': vals == expected}, ensure_ascii=False))
print('--- footer presence (compat-char tolerant) ---')
miss = []
for i, pg in enumerate(rd.pages):
    t = pg.extract_text() or ''
    if '共' not in t or '21' not in t:
        miss.append(i+1)
print('pages_without_footer_marker:', miss)