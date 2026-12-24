import io, os, shutil
src = r'C:\Users\Colin\Desktop\个人项目\一键薅羊毛\report\build'
buf = []
for p in ['part1.html', 'part2.html', 'part3.html']:
    buf.append(io.open(os.path.join(src, p), encoding='utf-8').read())
merged = '\n'.join(buf)
io.open(os.path.join(src, 'report.html'), 'w', encoding='utf-8', newline='').write(merged)
print('merged_chars', len(merged))