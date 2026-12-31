import json, urllib.request, urllib.parse, sys, time
sys.stdout.reconfigure(encoding="utf-8")

dois = sys.argv[1:]
for doi in dois:
    url = "https://api.openalex.org/works/https://doi.org/" + doi
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LitReview/1.0 (mailto:research@example.org)"})
        it = json.load(urllib.request.urlopen(req, timeout=40))
        inv = it.get("abstract_inverted_index")
        abstract = ""
        if inv:
            pos = {}
            for word, idxs in inv.items():
                for i in idxs:
                    pos[i] = word
            abstract = " ".join(pos[i] for i in sorted(pos))
        auth = "; ".join(a["author"]["display_name"] for a in it.get("authorships", []))
        b = it.get("biblio", {})
        loc = it.get("primary_location") or {}
        src = (loc.get("source") or {}).get("display_name", "")
        print("DOI:", doi)
        print("TITLE:", it.get("title"))
        print("AUTHORS:", auth)
        print("YEAR:", it.get("publication_year"), "|", src, "|", b.get("volume"), b.get("issue"), b.get("first_page"), "-", b.get("last_page"))
        print("ABSTRACT:", abstract or "(none)")
        print("-" * 80)
    except Exception as e:
        print("ERR", doi, repr(e))
    time.sleep(0.7)
