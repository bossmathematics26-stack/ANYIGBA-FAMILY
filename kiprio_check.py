import json, time, urllib.request, sys

src = r"C:\Users\HP\Documents\Default Project\chapter_two_source.txt"
paras = []
for line in open(src, encoding="utf-8"):
    if line.startswith("#P "):
        paras.append(line[3:].strip())

chunks, cur = [], ""
for p in paras:
    if len(cur) + len(p) + 2 > 4800 and cur:
        chunks.append(cur)
        cur = p
    else:
        cur = (cur + "\n\n" + p).strip()
if cur:
    chunks.append(cur)

print("chunks:", len(chunks), "chars:", [len(c) for c in chunks])
for i, c in enumerate(chunks, 1):
    data = json.dumps({"text": c}).encode("utf-8")
    req = urllib.request.Request("https://kiprio.com/v1/ai-detect", data=data,
                                 headers={"Content-Type": "application/json",
                                          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                                          "Origin": "https://kiprio.com",
                                          "Referer": "https://kiprio.com/"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            out = json.loads(r.read().decode("utf-8"))
        print(i, "score=", out.get("score"), "label=", out.get("label"), "conf=", out.get("confidence"),
              "flagged=", out.get("features", {}).get("filler_phrases", {}).get("flagged"))
    except Exception as e:
        print(i, "ERR", e)
        time.sleep(20)
    time.sleep(4)
