import json, os, re
from pypdf import PdfReader
base = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
rd = PdfReader(os.path.join(base, 'final.pdf'))
flat = re.sub(r'\s+', '', rd.pages[1].extract_text() or '')
vals = []
for chunk in flat.split('P.')[1:]:
    m = re.match(r'(\d{1,2})(?!\d)', chunk)
    vals.append(int(m.group(1)) if m else None)
sec = {}
for i, pg in enumerate(rd.pages):
    f = re.sub(r'\s+', '', pg.extract_text() or '')
    for k in range(1, 10):
        if 'PART0%d' % k in f and ('s%d' % k) not in sec:
            sec['s%d' % k] = i + 1
expected = [sec['s%d' % k] for k in range(1, 10)]
print(json.dumps({'toc': vals, 'actual': expected, 'toc_ok': vals == expected}, ensure_ascii=False))