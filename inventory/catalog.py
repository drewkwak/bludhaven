#!/usr/bin/env python3
"""Pull Socrata catalogs (NYC, NYS, NYS Health) and probe each tabular dataset.
Writes inventory/out/<domain>.jsonl. Research only; no ingestion."""
import json, os, sys, time, csv, io, re, urllib.request, urllib.parse, concurrent.futures as cf
from datetime import datetime, timedelta

TOKEN = os.environ.get("SOCRATA_APP_TOKEN", "")
OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)

def get(url, timeout=90, raw=False, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"X-App-Token": TOKEN, "User-Agent": "dataset-inventory/0.1"} if TOKEN else {"User-Agent": "dataset-inventory/0.1"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read()
                return b if raw else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404): return {"__error": e.code, "__body": e.read()[:300].decode("utf8", "replace")}
            time.sleep(2 * (i + 1))
        except Exception as e:
            err = str(e); time.sleep(2 * (i + 1))
    return {"__error": "fail"}

def catalog(domain):
    out, off = [], 0
    while True:
        u = f"https://api.us.socrata.com/api/catalog/v1?domains={domain}&search_context={domain}&limit=100&offset={off}"
        j = get(u)
        res = j.get("results", []) if isinstance(j, dict) else []
        if not res: break
        out += res; off += 100
        print(domain, len(out), file=sys.stderr)
    return out

DATE_PRI = ["created_date","inspection_date","issue_date","issuance_date","license_creation_date","crash_date","arrest_date","cmplnt_fr_dt","date","filing_date","document_date","sale_date","received_date","start_date","violation_date","approved_date","pre__filing_date","job_start_date","report_date","service_date","period","year"]

def pick_date(cols):
    dcols = [c["f"] for c in cols if c["t"] in ("calendar_date", "date", "fixed_timestamp", "floating_timestamp")]
    if not dcols: return None
    for p in DATE_PRI:
        for c in dcols:
            if c == p: return c
    for c in dcols:
        if re.search(r"(creat|issu|inspect|open|start|filed|filing|received|incident|occur)", c): return c
    return dcols[0]

def q(domain, rid, params, timeout=90):
    return get(f"https://{domain}/resource/{rid}.json?" + urllib.parse.urlencode(params), timeout=timeout)

def probe(domain, r):
    res = r["resource"]; rid = res["id"]
    cols = [{"f": f, "t": t} for f, t in zip(res.get("columns_field_name", []), res.get("columns_datatype", []))]
    d = {"id": rid}
    a = q(domain, rid, {"$select": "count(*) as n, max(:updated_at) as mu, min(:updated_at) as nu"})
    if isinstance(a, list) and a:
        d.update(rows=a[0].get("n"), max_updated=a[0].get("mu"), min_updated=a[0].get("nu"))
        mu = a[0].get("mu")
        if mu:
            try:
                t = datetime.fromisoformat(mu.replace("Z", "")[:19]) - timedelta(hours=36)
                b = q(domain, rid, {"$select": "count(*) as n", "$where": f":updated_at >= '{t.isoformat()}'"})
                if isinstance(b, list) and b: d["rows_touched_last_36h_of_max"] = b[0].get("n")
            except Exception as e: d["restamp_err"] = str(e)[:100]
    else: d["count_err"] = str(a)[:200]
    dc = pick_date(cols)
    if dc:
        s = q(domain, rid, {"$select": f"min(`{dc}`) as a, max(`{dc}`) as b", "$where": f"`{dc}` IS NOT NULL"}, timeout=120)
        if isinstance(s, list) and s: d.update(date_col=dc, span_min=s[0].get("a"), span_max=s[0].get("b"))
        else: d.update(date_col=dc, span_err=str(s)[:150])
    smp = get(f"https://{domain}/resource/{rid}.csv?" + urllib.parse.urlencode({"$limit": 300}), raw=True, timeout=90)
    if isinstance(smp, bytes):
        rows = list(csv.reader(io.StringIO(smp.decode("utf8", "replace"))))
        if len(rows) > 1:
            d["sample_rows"] = len(rows) - 1
            d["bytes_per_row"] = round((len(smp) - len(",".join(rows[0]))) / (len(rows) - 1), 1)
            hdr = rows[0]; body = rows[1:]
            stats = {}
            for i, h in enumerate(hdr):
                vals = [x[i] for x in body if i < len(x) and x[i] != ""]
                stats[h] = {"fill": round(len(vals) / len(body), 2), "distinct": len(set(vals)), "ex": list(dict.fromkeys(vals))[:4]}
            d["col_stats"] = stats
    return d

def main():
    domains = sys.argv[1:] or ["data.cityofnewyork.us", "data.ny.gov", "health.data.ny.gov"]
    for domain in domains:
        cat = catalog(domain)
        tab = [r for r in cat if r["resource"].get("type") == "dataset"]
        print(domain, "catalog", len(cat), "datasets", len(tab), file=sys.stderr)
        probes = {}
        with cf.ThreadPoolExecutor(16) as ex:
            futs = {ex.submit(probe, domain, r): r["resource"]["id"] for r in tab}
            for i, f in enumerate(cf.as_completed(futs)):
                try: probes[futs[f]] = f.result()
                except Exception as e: probes[futs[f]] = {"err": str(e)[:200]}
                if i % 100 == 0: print(domain, "probed", i, file=sys.stderr)
        with open(os.path.join(OUT, f"{domain}.jsonl"), "w") as fh:
            for r in cat:
                r["probe"] = probes.get(r["resource"]["id"])
                fh.write(json.dumps(r) + "\n")

if __name__ == "__main__": main()
