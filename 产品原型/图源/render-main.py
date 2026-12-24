# -*- coding: utf-8 -*-
"""闲鱼/小红书主图：800x800"""
import os, json
from PIL import Image, ImageDraw, ImageFont

SHOT = r"C:\Users\Colin\Desktop\个人项目\一键薅羊毛\上架素材\图"
CJK  = r"C:\Windows\Fonts\msyh.ttc"
CJKB = r"C:\Windows\Fonts\msyhbd.ttc"

DIM=(125,133,144)

def load(n):
    p=os.path.join(SHOT,n)
    if not os.path.exists(p): return None
    t=open(p,'r',encoding='utf-8').read().strip()
    i=t.find('{')
    try: return json.loads(t[i:])
    except Exception: return None

def fmt_num(n):
    try:
        n=float(n)
        if n>=1e8: return "%.1f亿"%(n/1e8)
        if n>=1e4: return "%.1f万"%(n/1e4)
        return str(int(n))
    except Exception: return str(n)

tt=load("_toutiao.txt")
S=800
im=Image.new("RGB",(S,S),(13,17,23)); dd=ImageDraw.Draw(im)
for i in range(168):
    t=i/168
    dd.rectangle([0,i,S,i+1],fill=(int(22+42*t),int(28+92*t),int(40+118*t)))

f_big=ImageFont.truetype(CJKB,44); f_mid=ImageFont.truetype(CJKB,25); f_sm=ImageFont.truetype(CJK,19)
f_tiny=ImageFont.truetype(CJK,16); f_note=ImageFont.truetype(CJK,15)

dd.text((40,42),"OpenCLI 中文增强版",font=f_big,fill=(255,255,255))
dd.text((40,104),"把 176 个网站，变成你的一条命令",font=f_mid,fill=(186,222,255))

x=40
for txt,col in [("1300+ 条命令",(46,160,67)),("311 条免插件即用",(210,153,34)),("176 站点 · 71 个国内",(88,166,255))]:
    w=dd.textlength(txt,font=f_sm)+28
    dd.rounded_rectangle([x,148,x+w,186],radius=19,fill=col)
    dd.text((x+14,167),txt,font=f_sm,fill=(255,255,255),anchor="lm")
    x+=w+12

dd.text((40,214),"实测：一条命令，一份真实数据（免装插件即可跑）",font=f_note,fill=DIM)

# 表格
TY=246; RH=28; X0=40; X1=760
cols=[(52,"#"),(84,"标题"),(566,"热度")]
dd.rectangle([X0,TY,X1,TY+RH],fill=(35,41,49))
for cx,hd in cols:
    dd.text((cx,TY+RH//2),hd,font=f_tiny,fill=(230,237,243),anchor="lm")
TY+=RH
rows=[]
if tt and tt.get("data"):
    for it in tt["data"][:4]:
        rows.append([it.get("rank",""),str(it.get("title",""))[:30],fmt_num(it.get("hot_value",""))])
for i,r in enumerate(rows):
    dd.rectangle([X0,TY,X1,TY+RH],fill=(22,27,34) if i%2==0 else (16,20,26))
    for (cx,_),v in zip(cols,r):
        dd.text((cx,TY+RH//2),str(v),font=f_tiny,fill=(201,209,217),anchor="lm")
    TY+=RH

dd.text((40,TY+26),"为什么值得买",font=f_mid,fill=(255,255,255))
yy=TY+74
pts=[
    "解压即用，自带运行环境，不用装 Node",
    "装完当场自检：自动开 Chrome、连插件、跑数据",
    "311 条命令不装插件就能用，插件只是解锁更多",
    "全程本地运行，读取你自己的已登录会话",
    "另有代装与定制服务，按你的站点来做",
]
for p in pts:
    dd.ellipse([46,yy+5,60,yy+19],fill=(46,160,67))
    dd.text((76,yy+2),p,font=f_sm,fill=(201,209,217))
    yy+=38

BAR_H=96
dd.rectangle([0,S-BAR_H,S,S],fill=(22,27,34))
dd.text((40,S-BAR_H+24),"开源 Apache-2.0  ·  Windows 一键安装向导  ·  提供代装与定制服务",font=f_note,fill=DIM)
dd.text((40,S-BAR_H+52),"解压 → 双击「一键安装.cmd」→ 5 分钟看到自己的第一条真实数据",font=f_sm,fill=(150,200,255))

im.save(os.path.join(SHOT,"03-闲鱼主图.png"))
# 小红书 3:4
im3=im.resize((900,1200), Image.LANCZOS)
im3.save(os.path.join(SHOT,"04-小红书封面.png"))
print(json.dumps({"ok":True},ensure_ascii=False))
