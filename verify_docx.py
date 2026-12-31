import re, zipfile, sys
path = r"C:\Users\HP\Documents\Default Project\Action_Research_Chapter_Two_Storytelling.docx"
z = zipfile.ZipFile(path)
bad = z.testzip()
print("zip test:", bad)
xml = z.read("word/document.xml").decode("utf-8")
tmp = re.sub(r"<w:tab/>", "\t", xml)
tmp = re.sub(r"<w:br[^>]*/>", "\n", tmp)
tmp = re.sub(r"</w:p>", "\n", tmp)
text = re.sub(r"<[^>]+>", "", tmp)
import html
text = html.unescape(text)
paras = [p.strip() for p in text.splitlines() if p.strip()]
print("paragraph count:", len(paras))
print("first 6:")
for p in paras[:6]:
    print("  ", p[:110])
print("last 5:")
for p in paras[-5:]:
    print("  ", p[:110])
print("contains page break before refs:", 'w:type="page"' in xml)
idx = text.find("REFERENCES")
print("page break near refs:", xml[xml.find("REFERENCES")-700:xml.find("REFERENCES")][-220:])
checks = [
    "not statistically significant (t(50) = 0.42, p = .68)",
    "mean score rose from 35.65",
    "0.504 standard deviations",
    "77% of pupils assessed in Ghana could not read a single word",
    "Demirbaş",
    "Şahin",
    "Gardner-Neblett",
]
for c in checks:
    print(c[:40], "->", c in text)
print("references entries:", sum(1 for p in paras if re.match(r"^[A-Z][^.]{1,60}\. \(\d{4}\)", p)))
print("app:", z.read("docProps/app.xml").decode("utf-8")[:400])
