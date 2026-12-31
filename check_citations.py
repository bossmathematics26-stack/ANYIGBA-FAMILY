import re, sys

path = r"C:\Users\HP\Documents\Default Project\chapter_two_source.txt"
text = open(path, encoding="utf-8").read()
lines = [l for l in text.splitlines() if l.strip()]
paras = [l[3:] for l in lines if l.startswith("#P ")]
refs = [l[3:] for l in lines if l.startswith("#R ")]
body = "\n".join(l[3:] for l in lines if l.startswith(("#P ", "#S ", "#H ", "#C ")))

words = len(re.findall(r"\b[\w’'\-–]+\b", "\n".join(paras)))
print("Paragraphs:", len(paras), "References:", len(refs), "Body words (paras):", words)

# paragraphs without any year citation
for i, p in enumerate(paras, 1):
    if not re.search(r"(19|20)\d{2}", p):
        print("NO CITATION IN PARAGRAPH", i, "->", p[:90])

# reference keys: first author surname and year
refkeys = []
for r in refs:
    m = re.match(r"(.+?)\((\d{4})\)", r)
    if m:
        authors, year = m.group(1), m.group(2)
        first = authors.split(",")[0].strip()
        if first.startswith("World Bank"):
            first = "World Bank"
        refkeys.append((first, year, r))
print("\nReference keys:")
for f, y, _ in refkeys:
    print(" ", f, y)

# check each reference appears in body (surname and year anywhere)
print("\nUncited references:")
for f, y, r in refkeys:
    f_esc = re.escape(f)
    if f == "National Council for Curriculum and Assessment":
        pat = r"NaCCA[^)]*" + y
    elif f == "World Bank":
        pat = r"World Bank et al\.[^)]*" + y
    else:
        pat = f_esc + r"[^()]{0,80}?" + y
    if not re.search(pat, body):
        print("  NOT FOUND:", f, y, "|", r[:70])

# list in-text years not in reference list (rough)
intext_years = sorted(set(re.findall(r"\b(20\d{2})\b", body)))
ref_years = sorted(set(y for _, y, _ in refkeys))
print("\nYears in body:", intext_years)
print("Years in refs:", ref_years)

# check every paragraph's citation surnames exist in refs
firsts = set(f for f, _, _ in refkeys)
print("\nSuspicious parenthetical names (rough):")
for i, p in enumerate(paras, 1):
    for m in re.finditer(r"\(([^()]*?(?:19|20)\d{2}[^()]*?)\)", p):
        for chunk in m.group(1).split(";"):
            chunk = chunk.strip()
            mm = re.search(r"([A-Z][A-Za-zÀ-ÿ'\-]+)", chunk)
            if mm:
                name = mm.group(1)
                if name not in firsts and name not in ("SD", "NaCCA", "UNESCO"):
                    print("  para", i, ":", chunk[:80])

print("\nLast reference:", refs[-1][:80])
print("Sorted alphabetically?", [f"{f} {y}" for f, y, _ in refkeys] == sorted([f"{f} {y}" for f, y, _ in refkeys], key=lambda s: s.lower()))
