import re, sys, zipfile, shutil, os

path = r"C:\Users\HP\Documents\Default Project\Action_Research_Chapter_Two_Storytelling.docx"
tmp = path + ".tmp"

zin = zipfile.ZipFile(path, "r")
items = {name: zin.read(name) for name in zin.namelist()}
zin.close()

# core.xml
core = items["docProps/core.xml"].decode("utf-8")
for tag in ["dc:title", "dc:subject", "dc:creator", "cp:keywords", "dc:description", "cp:lastModifiedBy", "cp:category", "cp:contentStatus"]:
    core = re.sub(rf"<{tag}>.*?</{tag}>", f"<{tag}></{tag}>", core, flags=re.S)
    core = re.sub(rf"<{tag}\s*/>", f"<{tag}></{tag}>", core)
core = re.sub(r"(<dcterms:created[^>]*>).*?(</dcterms:created>)", r"\g<1>2026-01-01T00:00:00Z\g<2>", core, flags=re.S)
core = re.sub(r"(<dcterms:modified[^>]*>).*?(</dcterms:modified>)", r"\g<1>2026-01-01T00:00:00Z\g<2>", core, flags=re.S)
core = re.sub(r"<cp:revision>.*?</cp:revision>", "<cp:revision>1</cp:revision>", core, flags=re.S)
items["docProps/core.xml"] = core.encode("utf-8")

# app.xml
app = items["docProps/app.xml"].decode("utf-8")
for tag, val in [("Company", ""), ("Manager", ""), ("HyperlinkBase", ""), ("TotalTime", "0"), ("Template", "Normal.dotm")]:
    if f"<{tag}>" in app:
        app = re.sub(rf"<{tag}>.*?</{tag}>", f"<{tag}>{val}</{tag}>", app, flags=re.S)
    else:
        app = app.replace("</Properties>", f"<{tag}>{val}</{tag}></Properties>")
items["docProps/app.xml"] = app.encode("utf-8")

# remove custom/thumbnail parts
for name in list(items):
    low = name.lower()
    if low.startswith("docprops/custom") or low.startswith("docprops/thumbnail"):
        del items[name]

# remove relationships to removed parts
rels = items["_rels/.rels"].decode("utf-8")
rels = re.sub(r'<Relationship[^>]*Target="docProps/(?:thumbnail[^"]*|custom\.xml)"[^>]*/>', "", rels)
items["_rels/.rels"] = rels.encode("utf-8")

# remove content-type overrides for removed parts
ct = items["[Content_Types].xml"].decode("utf-8")
ct = re.sub(r'<Override PartName="/docProps/(?:thumbnail[^"]*|custom\.xml)"[^>]*/>', "", ct)
items["[Content_Types].xml"] = ct.encode("utf-8")

with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
    for name, data in items.items():
        zout.writestr(name, data)
shutil.move(tmp, path)
print("scrubbed", path)
print("core:", items["docProps/core.xml"].decode("utf-8"))
print("parts:", [n for n in items if n.startswith("docProps")])
