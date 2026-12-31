import json, urllib.parse, urllib.request, sys

qs = sys.argv[1:] or [
 "Ending the reading wars reading acquisition from novice to expert Castles Rastle Nation 2018",
 "The science of learning to read words case for systematic phonics instruction Ehri 2020",
 "The active ingredient in reading comprehension strategy intervention for struggling readers Bayesian network meta-analysis",
 "Relations among intrinsic and extrinsic reading motivation reading amount and comprehension conceptual replication Troyer Kim 2019",
 "story grammar narrative structure reading comprehension children",
]
for q in qs:
    url = "https://api.crossref.org/works?query.bibliographic=" + urllib.parse.quote(q) + "&rows=3"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LitReview/1.0 (mailto:research@example.org)"})
        data = json.load(urllib.request.urlopen(req, timeout=40))
        print("QUERY:", q)
        for it in data["message"]["items"][:3]:
            auth = "; ".join((a.get("family","")+" "+a.get("given","")).strip() for a in it.get("author",[]))
            print(" -", it.get("title",[""])[0], "|", auth, "|", it.get("issued",{}).get("date-parts",[[None]])[0][0], "|", it.get("container-title",[""])[0] if it.get("container-title") else "", "|", it.get("volume",""), it.get("issue",""), it.get("page",""), "|", it.get("DOI",""))
    except Exception as e:
        print("ERR", q, repr(e))
