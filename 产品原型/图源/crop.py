from PIL import Image
import os
p = r"C:\Users\Colin\Desktop\个人项目\一键薅羊毛\上架素材\图\02-真实数据实拍.png"
im = Image.open(p)
# 内容行结束的 y：第三块表格最后一行 + 26
cut = 596
im.crop((0,0,im.width,cut)).save(p)
print("cropped", im.width, cut)
