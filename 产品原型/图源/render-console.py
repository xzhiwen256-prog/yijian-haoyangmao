# -*- coding: utf-8 -*-
"""把真实运行结果渲染成商品图：终端卡片 + 数据表 + 闲鱼/小红书主图"""
import os, json
from PIL import Image, ImageDraw, ImageFont

SHOT = r"C:\Users\Colin\Desktop\个人项目\一键薅羊毛\上架素材\图"
MONO = r"C:\Windows\Fonts\consola.ttf"
CJK  = r"C:\Windows\Fonts\msyh.ttc"
CJKB = r"C:\Windows\Fonts\msyhbd.ttc"

BG=(13,17,23); BAR=(28,33,40); FG=(201,209,217); DIM=(125,133,144)
GREEN=(63,185,80); YELLOW=(210,153,34); RED=(248,81,73); BLUE=(88,166,255); CYAN=(57,197,187)

def read(n):
    p=os.path.join(SHOT,n)
    if not os.path.exists(p): return ""
    return open(p,'r',encoding='utf-8').read()

def load(n):
    t=read(n).strip()
    i=t.find('{')
    if i<0: return None
    try: return json.loads(t[i:])
    except Exception: return None

def ascii_w(ch): return 1 if ord(ch)<128 else 2

class Console:
    def __init__(self, w=1040, size=17, pad=22, title="Windows PowerShell"):
        self.mono=ImageFont.truetype(MONO,size); self.cjk=ImageFont.truetype(CJK,size)
        self.cw=self.mono.getlength("M"); self.w=w; self.pad=pad; self.title=title
        self.lines=[]; self.bar_h=38; self.lh=self.mono.size+6
        self.maxw=int((w-2*pad)/self.cw)
    def add(self,t,color=FG):
        for ln in t.split("\n"): self.lines.append((ln,color))
    def _wrap(self,ln):
        # 按显示宽度折行
        out=[];cur="";w=0
        for ch in ln:
            cw=ascii_w(ch)
            if w+cw>self.maxw and cur:
                out.append(cur);cur="";w=0
            cur+=ch;w+=cw
        out.append(cur)
        return out
    def _segments(self,ln,color):
        marks={"[OK]":GREEN,"[!]":YELLOW,"[X]":RED,"==":BLUE,"[1/6]":BLUE,"[2/6]":BLUE,
               "[3/6]":BLUE,"[4/6]":BLUE,"[5/6]":BLUE,"[6/6]":BLUE}
        out=[];buf="";i=0
        while i<len(ln):
            hit=None
            for m,c in marks.items():
                if ln.startswith(m,i): hit=(m,c);break
            if hit:
                if buf: out.append((buf,color));buf=""
                out.append((hit[0],hit[1]));i+=len(hit[0])
            else:
                buf+=ln[i];i+=1
        if buf: out.append((buf,color))
        return out
    def render(self,out_path):
        wrapped=[]
        for ln,c in self.lines:
            for w in self._wrap(ln): wrapped.append((w,c))
        h=self.bar_h+self.pad+len(wrapped)*self.lh+self.pad
        img=Image.new("RGB",(self.w,h),BG); d=ImageDraw.Draw(img)
        d.rectangle([0,0,self.w,self.bar_h],fill=BAR)
        for i,c in enumerate([(255,95,87),(254,188,43),(40,200,64)]):
            x=18+i*20; d.ellipse([x,14,x+12,26],fill=c)
        tf=ImageFont.truetype(CJK,14)
        d.text((self.w//2,self.bar_h//2),self.title,font=tf,fill=DIM,anchor="mm")
        y=self.bar_h+self.pad
        for ln,color in wrapped:
            for seg,scol in self._segments(ln,color):
                x=self.pad
                for ch in seg:
                    if ch=="\t": x+=self.cw*4; continue
                    f=self.mono if ord(ch)<128 else self.cjk
                    d.text((x,y),ch,font=f,fill=scol)
                    x+=self.cw*ascii_w(ch)
            y+=self.lh
        img.save(out_path); return img.size

# ---------- 图1：安装向导实拍 ----------
c=Console(title="OpenCLI 中文增强版 · 一键安装向导")
c.add(read("_setup.txt").rstrip())
c.render(os.path.join(SHOT,"01-安装向导实拍.png"))

# ---------- 图2：真实数据（表格化） ----------
def fmt_num(n):
    try:
        n=float(n)
        if n>=1e8: return "%.1f亿"%(n/1e8)
        if n>=1e4: return "%.1f万"%(n/1e4)
        return str(int(n))
    except Exception: return str(n)

def draw_table(d, x, y, headers, rows, widths, f_head, f_cell, fh=26):
    # 表头
    cx=x
    for i,hd in enumerate(headers):
        d.rectangle([cx,y,cx+widths[i],y+fh],fill=(35,41,49))
        d.text((cx+8,y+fh//2),hd,font=f_head,fill=(230,237,243),anchor="lm")
        cx+=widths[i]
    y+=fh
    for r_i,row in enumerate(rows):
        cx=x
        bg=(22,27,34) if r_i%2==0 else (16,20,26)
        for i,cell in enumerate(row):
            d.rectangle([cx,y,cx+widths[i],y+fh],fill=bg)
            d.text((cx+8,y+fh//2),str(cell),font=f_cell,fill=FG,anchor="lm")
            cx+=widths[i]
        y+=fh
    return y

# 采集三站数据
tt=load("_toutiao.txt"); vx=load("_v2ex.txt"); bl=load("_bili.txt")

W=1040
f_t=ImageFont.truetype(CJKB,26); f_s=ImageFont.truetype(CJK,19)
f_c=ImageFont.truetype(CJK,17); f_ch=ImageFont.truetype(CJKB,19)
f_mono=ImageFont.truetype(MONO,17)

img=Image.new("RGB",(W,1180),BG); d=ImageDraw.Draw(img)
d.rectangle([0,0,W,44],fill=BAR)
for i,c2 in enumerate([(255,95,87),(254,188,43),(40,200,64)]):
    x=18+i*20; d.ellipse([x,15,x+12,27],fill=c2)
d.text((W//2,22),"opencli · 真实数据（2026-12-25 实跑）",font=f_s,fill=DIM,anchor="mm")

y=74
blocks=[
    ("opencli toutiao hot --limit 3", tt["data"] if tt else [], ["rank","title","hot_value"], ["#","标题","热度"], [50,760,140]),
    ("opencli v2ex hot --limit 3", vx["data"] if vx else [], ["rank","title","replies"], ["#","标题","回复"], [50,760,140]),
    ("opencli bilibili ranking --limit 3", bl["data"] if bl else [], ["rank","title","author","score"], ["#","视频标题","UP主","播放"], [50,520,180,150]),
]
for cmd, data, fields, headers, widths in blocks:
    d.text((28,y),cmd,font=f_mono,fill=CYAN)
    y+=34
    rows=[]
    for it in data[:3]:
        row=[]
        for f in fields:
            v=it.get(f,"")
            if f=="hot_value" or f=="score": v=fmt_num(v)
            row.append(v)
        rows.append(row)
    y=draw_table(d,28,y,headers,rows,widths,f_ch,f_c)+26

img.save(os.path.join(SHOT,"02-真实数据实拍.png"))

# ---------- 图3：闲鱼主图 800x800 ----------
S=800
im=Image.new("RGB",(S,S),(13,17,23)); dd=ImageDraw.Draw(im)
# 顶部渐变色带
for i in range(160):
    t=i/160
    dd.rectangle([0,i,S,i+1],fill=(int(22+40*t),int(28+90*t),int(40+120*t)))
f_big=ImageFont.truetype(CJKB,46); f_mid=ImageFont.truetype(CJKB,26); f_sm=ImageFont.truetype(CJK,19); f_tiny=ImageFont.truetype(CJK,16)
dd.text((40,46),"OpenCLI 中文增强版",font=f_big,fill=(255,255,255))
dd.text((40,110),"把 176 个网站，变成你的一条命令",font=f_mid,fill=(180,220,255))

chips=[("1300+ 条命令",(46,160,67)),("311 条免插件即用",(210,153,34)),("176 站点 · 71 个国内",(88,166,255))]
x=40
for txt,col in chips:
    w=dd.textlength(txt,font=f_sm)+28
    dd.rounded_rectangle([x,158,x+w,196],radius=19,fill=col)
    dd.text((x+14,177),txt,font=f_sm,fill=(255,255,255),anchor="lm")
    x+=w+12

dd.text((40,232),"实测：三条命令，三份真实数据",font=f_sm,fill=DIM)

# 内嵌小表格
rows=[]
if tt and tt.get("data"):
    for it in tt["data"][:3]:
        rows.append([it.get("rank",""),str(it.get("title",""))[:34],fmt_num(it.get("hot_value",""))])
yy=272
dd.rectangle([40,yy,760,yy+26],fill=(35,41,49))
for i,hd in enumerate(["#","今日头条热榜（免插件即可跑）","热度"]):
    dd.text((50+i*8,yy+13),hd,font=f_tiny,fill=(230,237,243),anchor="lm")
hdr_x=[52,80,600]
dd.text((hdr_x[0],yy+13),"#",font=f_tiny,fill=(230,237,243),anchor="lm")
dd.text((hdr_x[1],yy+13),"今日头条热榜（免插件即可跑）",font=f_tiny,fill=(230,237,243),anchor="lm")
dd.text((hdr_x[2],yy+13),"热度",font=f_tiny,fill=(230,237,243),anchor="lm")
yy+=26
for i,r in enumerate(rows):
    bg=(22,27,34) if i%2==0 else (16,20,26)
    dd.rectangle([40,yy,760,yy+26],fill=bg)
    dd.text((hdr_x[0],yy+13),str(r[0]),font=f_tiny,fill=FG,anchor="lm")
    dd.text((hdr_x[1],yy+13),r[1],font=f_tiny,fill=FG,anchor="lm")
    dd.text((hdr_x[2],yy+13),r[2],font=f_tiny,fill=FG,anchor="lm")
    yy+=26

# 卖点
yy=520
dd.text((40,yy),"为什么值得买",font=f_mid,fill=(255,255,255))
yy+=48
pts=[
    "解压即用，自带运行环境，不用装 Node",
    "装完当场自检：自动打开 Chrome、连插件、跑数据",
    "311 条命令不装插件就能用，插件只是解锁更多",
    "全程本地运行，读取你自己的已登录会话",
]
for p in pts:
    dd.ellipse([44,yy+4,58,yy+18],fill=(46,160,67))
    dd.text((72,yy+2),p,font=f_sm,fill=(201,209,217))
    yy+=40

# 底部条
dd.rectangle([0,S-92,S,S],fill=(22,27,34))
dd.text((40,S-58),"开源 Apache-2.0  ·  Windows 一键安装向导  ·  提供代装与定制服务",font=f_tiny,fill=DIM)
dd.text((40,S-32),"解压 → 双击「一键安装.cmd」→ 5 分钟看到自己的第一条真实数据",font=f_sm,fill=(150,200,255))
im.save(os.path.join(SHOT,"03-闲鱼主图.png"))

print(json.dumps({"ok":True,"files":sorted(os.listdir(SHOT))},ensure_ascii=False))
