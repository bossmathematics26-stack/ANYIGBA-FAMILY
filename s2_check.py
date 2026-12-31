import json, urllib.request, urllib.parse, sys, time
sys.stdout.reconfigure(encoding="utf-8")
ids = sys.argv[1:]
for ident in ids:
    if ident.startswith("10."):
        url = "https://api.semanticscholar.org/graph/v1/paper/DOI:" + urllib.parse.quote(ident) + "?fields=title,abstract,year,venue,authors,journal,externalIds"
    else:
        url = "https://api.semanticscholar.org/graph/v1/paper/search?query=" + urllib.parse.quote(ident) + "&limit=2&fields=title,abstract,year,venue,authors,journal,externalIds"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LitReview/1.0"})
        data = json.load(urllib.request.urlopen(req, timeout=40))
        print("QUERY:", ident)
        items = data.get("data", [data]) if "data" in data else [data]
        for it in items:
            auth = "; ".join(a.get("name", "") for a in it.get("authors", []))
            print("TITLE:", it.get("title"))
            print("AUTHORS:", auth)
            print("YEAR:", it.get("year"), "|", it.get("venue"), "|", it.get("journal"))
            print("ABSTRACT:", it.get("abstract"))
            print("IDS:", it.get("externalIds"))
            print("-" * 70)
    except Exception as e:
        print("ERR", ident, repr(e))
    time.sleep(3)
