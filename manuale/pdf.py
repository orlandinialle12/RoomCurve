#!/usr/bin/env python3
# RoomCurve - manuale in italiano, inglese e tedesco: it.html, en.html, de.html + figure -> PDF con Chrome headless
# Il tedesco, finché nessuno l'ha riletto, è in bozza-de/ e il suo PDF resta lì.
# Uso: python3 manuale/pdf.py <cartella delle figure> <cartella dei PDF>   (figure: <lingua>-<nome>.jpg). La versione è quella di package.json.
import asyncio, base64, json, os, re, sys
from playwright.async_api import async_playwright

QUI = os.path.dirname(os.path.abspath(__file__))
FIG, OUT = sys.argv[1], sys.argv[2]
VER = json.load(open(os.path.join(QUI, '../package.json'), encoding='utf8'))['version']
GH = 'https://github.com/orlandinialle12/RoomCurve'
SEGNI = {'@VER@': VER, '@DL@': GH + '/releases/latest/download/', '@GH@': GH, '@DC@': 'https://discord.gg/nB8nzaXsCv'}

def bozza(lang): return not os.path.exists(os.path.join(QUI, lang + '.html'))

def corpo(lang):
    t = open(os.path.join(QUI, *(['bozza-' + lang] if bozza(lang) else []), lang + '.html'), encoding='utf8').read()
    for k, v in SEGNI.items(): t = t.replace(k, v)
    def fig(m):
        b = base64.b64encode(open(os.path.join(FIG, f'{lang}-{m[1]}.jpg'), 'rb').read()).decode()
        return f'<figure><img src="data:image/jpeg;base64,{b}"><figcaption>{m[2]}</figcaption></figure>'
    return re.sub(r'<figure data-img="(\w+)">(.*?)</figure>', fig, t)

CSS = """
@page { size: A4; }
body { font-family: 'Inter','Segoe UI',Arial,sans-serif; font-size: 11pt; line-height: 1.45; color: #1d2228; }
h1 { font-size: 24pt; margin: 0 0 2mm; color: #10151b; }
.sub { color: #5b6672; margin: 0 0 6mm; }
h2 { font-size: 15pt; margin: 7mm 0 2mm; padding-bottom: 1mm; border-bottom: 2px solid #2f7de1; color: #10151b; }
h3 { font-size: 12.5pt; margin: 5mm 0 1.5mm; }
ul, ol { padding-left: 6mm; } li { margin: 1mm 0; }
table { border-collapse: collapse; width: 100%; margin: 2mm 0; font-size: 10pt; }
th, td { border: 1px solid #ccd3da; padding: 1.6mm 2mm; text-align: left; vertical-align: top; } th { background: #f1f3f5; }
a { color: #1f6fb8; text-decoration: none; }
code { background: #f1f3f5; padding: 0 1mm; border-radius: 2px; }
figure { margin: 3mm 0 4mm; break-inside: avoid; text-align: center; }
figure img { max-width: 100%; max-height: 110mm; border: 1px solid #ccd3da; border-radius: 3px; }
figcaption { font-size: 9pt; color: #5b6672; margin-top: 1mm; }
.tip { background: #eef5ff; border-left: 4px solid #2f7de1; padding: 2mm 3mm; }
.foot { font-size: 9pt; color: #5b6672; margin-top: 8mm; }
h2, h3, h4 { break-after: avoid; }
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
        for lang, out, title in [('it', 'Manuale RoomCurve.pdf', 'Manuale RoomCurve'), ('en', 'RoomCurve Manual.pdf', 'RoomCurve Manual'), ('de', 'RoomCurve Handbuch.pdf', 'RoomCurve Handbuch')]:
            html = f'<!DOCTYPE html><html lang="{lang}"><head><meta charset="utf-8"><title>{title}</title><style>{CSS}</style></head><body>{corpo(lang)}</body></html>'
            pg = await b.new_page()
            await pg.set_content(html, wait_until='load')
            await pg.pdf(path=os.path.join(os.path.join(QUI, 'bozza-' + lang) if bozza(lang) else OUT, out), format='A4', print_background=True, display_header_footer=True,
                         header_template='<span></span>',
                         footer_template=f'<div style="font-size:8pt;color:#8a949e;width:100%;text-align:center">{title} {VER} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
                         margin={'top': '14mm', 'bottom': '16mm', 'left': '15mm', 'right': '15mm'})
            await pg.close()
        await b.close()
asyncio.run(main())
