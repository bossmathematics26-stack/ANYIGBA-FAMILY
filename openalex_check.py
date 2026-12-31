import json, urllib.parse, urllib.request, sys, time
sys.stdout.reconfigure(encoding="utf-8")

qs = sys.argv[1:]
for q in qs:
    url = "https://api.openalex.org/works?search=" + urllib.parse.quote(q) + "&per-page=3&mailto=research@example.org"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LitReview/1.0 (mailto:research@example.org)"})
        data = json.load(urllib.request.urlopen(req, timeout=40))
        print("QUERY:", q)
        for it in data.get("results", [])[:3]:
            auth = "; ".join(a["author"]["display_name"] for a in it.get("authorships", []))
            loc = it.get("primary_location") or {}
            src = (loc.get("source") or {}).get("display_name", "")
            b = it.get("biblio", {})
            print(" -", it.get("title"), "|", auth, "|", it.get("publication_year"), "|", src, "|", b.get("volume"), b.get("issue"), b.get("first_page"), "-", b.get("last_page"), "|", it.get("doi"))
    except Exception as e:
        print("ERR", q, repr(e))
    time.sleep(1)
