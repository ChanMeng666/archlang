"""Pairs of local proof crops. These are for human review and never feed the counters."""
from pathlib import Path
import json

import fitz
from PIL import Image, ImageDraw, ImageFont

out = Path("report/out")
groups = [
    [("room-name","schedule"), ("opening-name","openings"), ("outdoor-name","outdoor"),
     ("tag-wide","openings"), ("room-zh","schedule"), ("round","schedule")],
    [("tag-room",[-500,-200,5800,3700]), ("tag-number",[-500,-1500,3500,1000]),
     ("tag-pair",[-700,-2300,4800,1400]), ("auto-number",[-700,-1700,3800,1700]),
     ("wall-300",[1100,-850,2800,600]), ("wall-400",[1100,-850,2800,600]),
     ("window-200-400",[-1800,-2600,4200,3200])],
    [("legend-name","legend"), ("legend-word","legend"), ("note-heading","notes"),
     ("note-index",[-10800,9150,-8650,10900]), ("notes-100","last"),
     ("note-text","notes"), ("notes-zh","notes")],
    [("level.L1","title"), ("latin-level.L1","title"), ("project","title"),
     ("north",[2800,-1600,5200,400]), ("north-west",[1900,-1600,4400,300]),
     ("slender",[-1700,9600,2700,11500])],
    [("bar-detail","band"), ("scale-2","band"), ("bar-table","band"), ("tall","band"),
     ("bar-free","band"), ("bar-clean","band")],
    [("zero-width","openings"), ("zero-door","openings"), ("decimals","openings"),
     ("mixed",[-400,-400,4500,3400]), ("many-levels.L-1",[-400,-900,4700,3900]),
     ("many-levels.L1",[-400,-900,5800,3900])],
    [("whitespace",[1500,950,4500,2150]), ("space-control",[1500,950,4500,2150]),
     ("space-dim",[0,-200,3000,900]), ("space-dim-control",[0,-200,3000,900]),
     ("level-edge.L1","edge"), ("outside-text","edge"), ("dimension-edge","edge")],
    [("tiny",[-900,-500,1500,1400]), ("chain-100-180",[-500,-500,1600,5000]),
     ("A2-portrait-200",[-500,-500,9500,3500]), ("window-500-900",[-4000,-6500,8000,4500]),
     ("A2-landscape-100",[-500,-1800,4500,4700]), ("room-edge","edge")],
    [("centimetres","openings"),("fraction","openings"),("decimals","openings"),
     ("room-long","schedule"),("tag-pair-room",[-1400,-1500,4800,3500]),
     ("A0-portrait-200",[-500,-500,9500,3500])],
]


def crop(key, which):
    m = json.loads((out/(key+".json")).read_text())
    g = json.loads((out/(key+".geo.json")).read_text())
    left, top, right, bottom = g["page"]
    c = m["chrome"]
    if isinstance(which, list):
        roi = which
    elif which == "edge":
        t = next(t for t in g["texts"] if len(t["value"]) > 80)
        roi = [left,t["y"]-3*t["em"],left+15*t["em"],t["y"]+3*t["em"]]
    elif which == "band":
        bar = c["scaleBar"]
        x,y,u = bar["x0"],bar["y0"],bar["fs"]
        roi = [x-u, y-1.5*u, min(right, x+max(bar["barLen"]+4*u,24*u)),y+5*u]
    else:
        f = c["titleBlock"] if which=="title" else c["tables"]["notes" if which=="last" else which]
        x,y,u = f["x0"],f["y0"],f["fs"]
        roi = [x-2*u,y-1.5*u,x+f["w"]+3*u,y+f["h"]+u]
        if which=="last":
            roi = [x-2*u,y+f["h"]-6*u,x+10*u,y+f["h"]+u]
    a,b,r,s = max(roi[0],left)-left,max(roi[1],top)-top,min(roi[2],right)-left,min(roi[3],bottom)-top
    scale = min(620/(r-a),186/(s-b))
    with Image.open(out/(key+".png")) as im, fitz.open(out/(key+".pdf")) as doc:
        px = im.width/(right-left)
        clip = im.crop(tuple(round(z*px) for z in [a,b,r,s])).convert("RGB")
        clip.thumbnail((620,186))
        if px < scale:
            clip = clip.resize((round((r-a)*scale),round((s-b)*scale)),Image.Resampling.NEAREST)
        page=doc[0]
        k=page.rect.width/(right-left)
        pix=page.get_pixmap(matrix=fitz.Matrix(scale/k,scale/k),clip=fitz.Rect(a*k,b*k,r*k,s*k))
        return clip,Image.frombytes("RGB",(pix.width,pix.height),pix.samples)


for i, group in enumerate(groups):
    sheet=Image.new("RGB",(1280,224*len(group)),(225,229,235))
    label=ImageDraw.Draw(sheet)
    for j,(key,roi) in enumerate(group):
        for n,panel in enumerate(crop(key,roi)):
            label.text((10+640*n,224*j+3),key+"    "+["PNG","PDF"][n],font=ImageFont.load_default(size=16),fill="black")
            sheet.paste(panel,(10+640*n,224*j+25))
    sheet.save(out/("proof-"+str(i+1)+".png"))
