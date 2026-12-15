#!/usr/bin/env python3
"""Build channel-specific one-page A4 guides. Paid asset bytes are never published in the repo."""
from pathlib import Path
from hashlib import sha256
import argparse, json
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

CONFIG = {
    "allotment-day":"Allotment Day",
    "catch-the-bus":"Catch the Bus",
    "kitchen-band":"Kitchen Band",
    "pond-dipping-adventure":"Pond Dipping Adventure",
    "post-a-letter":"Post a Letter",
}
SUPPORT = "support@sapiverpress.co.uk"
SHOP = "https://suite.sapiverpress.co.uk/shop/"
BLUE = HexColor("#173f44")
BODY = HexColor("#283f39")
CREAM = HexColor("#fdf9ef")
MINT = HexColor("#e6f0ea")

def one(path, title):
    w,h=A4
    c=canvas.Canvas(str(path),pagesize=A4, invariant=1, pageCompression=1)
    c.setTitle(f"Hen & Bea: {title}, Start Here")
    c.setAuthor("Sapiver Press")
    def tx(x,y,s,size=11,font="A",color=BODY):
        c.setFillColor(color);c.setFont(font,size);c.drawString(x,y,s)
    def pill(y,title):
        c.setFillColor(MINT);c.roundRect(48,y-10,499,34,9,fill=1,stroke=0)
        tx(62,y,title,15,"AB",BLUE)
    def link(x,y,label,target,size=12):
        tx(x,y,label,size,"AB",BLUE)
        c.linkURL(target,(x,y-3,x+pdfmetrics.stringWidth(label,"AB",size)+2,y+size+3),relative=0,thickness=0)
    c.setFillColor(CREAM);c.roundRect(42,706,511,100,14,fill=1,stroke=0)
    tx(61,779,"SAPIVER PRESS  /  HEN & BEA",11,"AB",BLUE)
    tx(61,741,"Start here",31,"AB",BLUE)
    tx(61,717,title,15,"AB",BLUE)
    pill(666,"1. Choose an age edition")
    tx(62,634,"You have three complete A4 PDFs. No ZIP to open.",12)
    for j,(age,file) in enumerate([
        ("4–5","01_Activity_Book_Ages_4-5.pdf"),("5–6","02_Activity_Book_Ages_5-6.pdf"),("6–7","03_Activity_Book_Ages_6-7.pdf")]):
        tx(62,605-23*j,"Ages "+age,12,"AB",BLUE)
        tx(159,605-23*j,file,11)
    pill(511,"2. Print the pages you need")
    tx(62,476,"Choose A4, portrait and Actual size (100%). If the border is cut off,")
    tx(62,458,"choose Fit to printable area. Print a test page first.")
    tx(62,430,"Each PDF has one cover and 40 inside pages. Black-and-white")
    tx(62,412,"printing works for pages that don’t need colour.")
    pill(371,"3. Save your copy")
    tx(62,335,"Download the PDF from your Sapiver Press order email or confirmation")
    tx(62,317,"page and save it on your device. Download links work for seven days.")
    pill(278,"4. Need help?")
    tx(62,242,"Missing a file, having trouble printing, or has your link expired?")
    link(62,220,SUPPORT,"mailto:"+SUPPORT)
    tx(62,197,"Please include the email address used at checkout, but no card details.")
    c.setStrokeColor(MINT);c.line(48,159,547,159)
    tx(62,133,"Your household may print copies for its children. Please don’t share")
    tx(62,115,"the digital files outside your household or resell them.")
    link(62,73,"Back to the Hen & Bea shop",SHOP)
    c.showPage();c.save()

def main():
    p=argparse.ArgumentParser();p.add_argument("--fonts",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
    for n,f in [("A","Andika-Regular.ttf"),("AB","Andika-Bold.ttf")]:
        pdfmetrics.registerFont(TTFont(n,str(a.fonts/f)))
    a.out.mkdir(parents=True,exist_ok=True)
    manifest={}
    for slug,title in CONFIG.items():
        p=a.out/(slug+"-start-here.pdf");one(p,title);buf=p.read_bytes()
        dig=sha256(buf).hexdigest()
        manifest[slug]={"name":"04_Start_Here.pdf","key":slug+"-download-4-"+dig+".pdf","kind":"pdf","size":len(buf),"sha":dig}
    (a.out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
if __name__=="__main__":main()
