import sys
from pypdf import PdfReader
sys.stdout.reconfigure(encoding="utf-8")
path = sys.argv[1]
reader = PdfReader(path)
print("PAGES", len(reader.pages))
for i, page in enumerate(reader.pages, 1):
    txt = page.extract_text() or ""
    print(f"\n===== PAGE {i} =====")
    print(txt)
