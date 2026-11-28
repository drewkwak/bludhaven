import json, glob, statistics, sys
for label in sys.argv[1:]:
    rows=[]
    for f in sorted(glob.glob(f"lh/{label}-*.json")):
        d=json.load(open(f)); a=d["audits"]
        rows.append(dict(score=d["categories"]["performance"]["score"]*100, fcp=a["first-contentful-paint"]["numericValue"], lcp=a["largest-contentful-paint"]["numericValue"], tbt=a["total-blocking-time"]["numericValue"], cls=a["cumulative-layout-shift"]["numericValue"], si=a["speed-index"]["numericValue"], bytes=a["total-byte-weight"]["numericValue"], lcpEl=a.get("largest-contentful-paint-element",{}).get("details",{}).get("items",[{}])[0].get("items",[{}])[0].get("node",{}).get("nodeLabel","?") if a.get("largest-contentful-paint-element",{}).get("details") else "?"))
    med={k: statistics.median([r[k] for r in rows]) for k in ["score","fcp","lcp","tbt","cls","si","bytes"]}
    print(label, "runs", [round(r["lcp"]) for r in rows], "median", {k: round(v,3) for k,v in med.items()}, rows[0]["lcpEl"])
