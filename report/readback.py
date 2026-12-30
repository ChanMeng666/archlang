"""Read real PDF and CAD text, rasterize both, and sample the central label in all four viewers."""
import sys, io, json, base64
import fitz, ezdxf, wcwidth
from ezdxf.addons.drawing import Frontend, RenderContext, layout, pymupdf
from ezdxf.lldxf.encoding import decode_dxf_unicode
from PIL import Image, ImageDraw

def raster(pdf):
    with fitz.open(stream=pdf, filetype="pdf") as doc:
        p = doc[0]
        texts = [s["text"] for b in p.get_text("dict")["blocks"] for line in b.get("lines",[]) for s in line["spans"]]
        pix = p.get_pixmap(matrix=fitz.Matrix(800/p.rect.width,800/p.rect.width))
        return Image.frombytes("RGB", (pix.width,pix.height),pix.samples), texts

data=json.load(sys.stdin)
proof=Image.new("RGB",(1060,66*(len(data)+1)),"white")
draw=ImageDraw.Draw(proof)
for i,h in enumerate(["Chromium SVG","MuPDF PDF","resvg PNG","ezdxf + MuPDF DXF"]):
    draw.text((60+250*i,25),h,fill="black")
for j,r in enumerate(data,1):
    png, svg=(Image.open(io.BytesIO(base64.b64decode(r[k]))).convert("RGB") for k in ("png","svg"))
    pdf, words=raster(base64.b64decode(r["pdf"]))
    doc=ezdxf.read(io.StringIO(r["dxf"]))
    msp=doc.modelspace()
    for e in msp.query("TEXT"):
        e.dxf.text=decode_dxf_unicode(e.dxf.text)
    text=[e.plain_text() for e in msp.query("TEXT")]
    backend=pymupdf.PyMuPdfBackend()
    Frontend(RenderContext(doc),backend).draw_layout(msp)
    cad,_=raster(backend.get_pdf_bytes(layout.Page(0,0)))
    print(r["id"],"PDF",words[:len(r["lines"])+1],"DXF",text[:len(r["lines"])],"PNG",png.size,"TXT cells",wcwidth.wcswidth(r["txt"]))
    draw.text((1,66*j+26),r["id"],fill="black")
    for i,im in enumerate([svg,pdf,png,cad]):
        # Show the centre of the name and area line, retaining native pixel data.
        x=im.width//2
        y=int(im.height*(0.422 if i!=3 else 0.31))
        im=im.crop((x-123,y-32,x+123,y+32))
        proof.paste(im,(60+i*250,66*j))
if "--proof" in sys.argv:
    proof.save("report/formats-local.png")
