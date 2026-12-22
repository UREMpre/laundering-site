#!/usr/bin/env python3
"""Finishes the wiki's pages. Run from the site's folder after writing or changing a page:

    python3 tools/wiki.py [--shots <folder>] [--date YYYY-MM-DD] [--check]

- Pictures: `<!-- pic: file | caption -->` and `<!-- hero: file -->` become real tags. The files and their alt words come from
  the folder's shots-*.json ([{file, w, h, kind, alt, poster}]) and are copied to /img/wiki/. A marker without a picture stays.
- Google: every page gets one JSON-LD block (breadcrumb, article, and the page's own Questions as an FAQ), its own share
  picture when it has a wide one, and its line in sitemap.xml with its pictures.
- --check changes nothing and prints what is wrong: broken links, double ids, unbalanced tags, long titles, missing files.
"""
import datetime, glob, html, json, os, re, shutil, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://laundering.app"
args = sys.argv[1:]
def arg(n, d=None): return args[args.index(n) + 1] if n in args else d
CHECK = "--check" in args
DATE = arg("--date", datetime.date.today().isoformat())
SHOTS = arg("--shots")
os.chdir(ROOT)

def text(s): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()
def attr(s): return html.escape(html.unescape(s), quote=True)
def size(p):
    o = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", p], capture_output=True, text=True).stdout
    w, h = re.search(r"pixelWidth: (\d+)", o), re.search(r"pixelHeight: (\d+)", o)
    return (int(w[1]), int(h[1])) if w and h else (0, 0)

shots = {}
if SHOTS:
    for j in sorted(glob.glob(os.path.join(SHOTS, "shots-*.json"))):
        for s in json.load(open(j, encoding="utf-8")): shots[s["file"]] = s

def bring(name):
    src, dst = os.path.join(SHOTS or "", name), os.path.join("img/wiki", name)
    if SHOTS and os.path.isfile(src) and not CHECK:
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copyfile(src, dst)
    return os.path.isfile(dst)

def tag(name, lazy=True):
    s = shots.get(name)
    if not s or not bring(name): return None
    alt = attr(s["alt"])
    if name.endswith(".mp4"):
        poster = s.get("poster") or name[:-4] + ".jpg"
        bring(poster)
        w, h = s["w"], s["h"]
        return f'<video data-loop muted loop playsinline preload="none" width="{w}" height="{h}" poster="/img/wiki/{poster}" aria-label="{alt}"><source src="/img/wiki/{name}" type="video/mp4"></video>'
    w, h = size(os.path.join("img/wiki", name))
    return f'<img src="/img/wiki/{name}" width="{w}" height="{h}"' + (' loading="lazy"' if lazy else "") + f' alt="{alt}">'

def fill(page, s):
    left = []
    def pic(m):
        name, cap = m[2].strip(), m[3].strip()
        t = tag(name)
        if not t: left.append(name); return m[0]
        sh = shots[name]
        r = sh["h"] / sh["w"]
        tall = ' class="tall"' if r > 1.2 else ' class="square"' if r > 0.72 else ""
        return f'{m[1]}<figure{tall}>{t}<figcaption>{cap}</figcaption></figure>'
    def hero(m):
        t = tag(m[1].strip(), lazy=False)
        if not t: left.append(m[1].strip()); return m[0]
        return t
    s = re.sub(r"([ \t]*)<!--\s*pic:\s*([^|]+?)\s*\|\s*(.*?)\s*-->", pic, s)
    s = re.sub(r"<!--\s*hero:\s*(.+?)\s*-->", hero, s)
    if "data-loop" in s and "/wiki-page.js" not in s:
        s = s.replace('  <script src="/header.js" defer></script>', '  <script src="/header.js" defer></script>\n  <script src="/wiki-page.js" defer></script>', 1)
    return s, left

def data(slug, s):
    url = f"{SITE}/wiki/{slug}"
    h1 = text(re.search(r"<h1[^>]*>(.*?)</h1>", s, re.S)[1])
    desc = html.unescape(re.search(r'<meta name="description" content="([^"]*)"', s)[1])
    head = re.sub(r"\s*·\s*Money Laundering$", "", text(re.search(r"<title>(.*?)</title>", s, re.S)[1]))
    pics = [SITE + p for p in dict.fromkeys(re.findall(r'(?:src|poster)="(/img/wiki/[^"/]+\.jpg)"', s))]
    old = re.search(r'"datePublished": "([^"]+)"', s)
    first = old[1] if old else (subprocess.run(["git", "log", "--diff-filter=A", "--format=%as", "--", f"wiki/{slug}.html"], capture_output=True, text=True).stdout.split() or [DATE])[-1]
    org = {"@type": "Organization", "name": "Money Laundering", "url": SITE + "/", "logo": SITE + "/icon-512.png"}
    graph = [
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Wiki", "item": SITE + "/wiki"},
            {"@type": "ListItem", "position": 2, "name": h1, "item": url}]},
        {"@type": "Article", "@id": url + "#article", "headline": head[:110], "description": desc, "url": url, "mainEntityOfPage": url,
         "image": pics[:6] or [SITE + "/card.png"], "datePublished": first, "dateModified": DATE, "inLanguage": "en",
         "author": org, "publisher": org, "isPartOf": {"@type": "WebSite", "name": "Money Laundering", "url": SITE + "/"},
         "about": {"@type": "MobileApplication", "name": "Money Laundering", "operatingSystem": "iOS", "applicationCategory": "FinanceApplication", "url": "https://apps.apple.com/app/id6831441351"}}]
    asks = re.search(r'<section class="asks".*?</section>', s, re.S)
    if asks:
        qa = re.findall(r"<summary>(.*?)</summary>(.*?)</details>", asks[0], re.S)
        if qa: graph.append({"@type": "FAQPage", "@id": url + "#questions", "mainEntity": [
            {"@type": "Question", "name": text(q), "acceptedAnswer": {"@type": "Answer", "text": text(a)}} for q, a in qa]})
    block = '<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/") + "</script>"
    s = re.sub(r'<script type="application/ld\+json">.*?</script>', lambda m: block, s, count=1, flags=re.S)
    wide = next((p for p in re.findall(r'<img src="(/img/wiki/[^"/]+\.jpg)" width="(\d+)" height="(\d+)"', s) if int(p[1]) >= 900 and int(p[1]) > int(p[2]) * 1.2), None)
    if wide:
        for k, v in (("og:image", SITE + wide[0]), ("og:image:width", wide[1]), ("og:image:height", wide[2])):
            s = re.sub(rf'(<meta property="{k}" content=")[^"]*', lambda m: m[1] + v, s)
        s = re.sub(r'(<meta name="twitter:image" content=")[^"]*', lambda m: m[1] + SITE + wide[0], s)
    return s, pics

def sitemap(all_pics):
    s = open("sitemap.xml", encoding="utf-8").read()
    s = re.sub(r"  <url><loc>" + re.escape(SITE) + r"/wiki/[^<]*</loc>.*?</url>\n", "", s, flags=re.S)
    if "sitemap-image" not in s:
        s = s.replace('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"', 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"')
    rows = ""
    for slug in sorted(all_pics):
        pics = "".join(f"<image:image><image:loc>{p}</image:loc></image:image>" for p in all_pics[slug])
        rows += f"  <url><loc>{SITE}/wiki/{slug}</loc><lastmod>{DATE}</lastmod><priority>0.6</priority>{pics}</url>\n"
    open("sitemap.xml", "w", encoding="utf-8").write(s.replace("</urlset>", rows + "</urlset>"))

VOID = {"img", "br", "meta", "link", "input", "hr", "source", "path", "circle", "rect", "line"}
def problems(slug, s):
    out, body = [], re.sub(r"<!--.*?-->|<script.*?</script>|<style.*?</style>", "", s, flags=re.S)
    st = []
    for m in re.finditer(r"<(/?)([a-zA-Z0-9]+)[^>]*?(/?)>", body):
        c, t, e = m[1], m[2].lower(), m[3]
        if t in VOID or e: continue
        if not c: st.append(t)
        elif st and st[-1] == t: st.pop()
        else: out.append(f"tag </{t}> does not close <{st[-1] if st else '-'}>"); break
    ids = re.findall(r'\sid="([^"]+)"', body)
    out += [f"id twice: {i}" for i in sorted({i for i in ids if ids.count(i) > 1})]
    for h in set(re.findall(r'href="([^"]+)"', body)):
        if h.startswith("#"):
            if h != "#" and h[1:] not in ids: out.append("no such part: " + h)
        elif h.startswith("/"):
            p, _, frag = h[1:].partition("#")
            if p and not (os.path.isfile(p) or os.path.isfile(p + ".html") or os.path.isdir(p)): out.append("no such page: " + h)
            elif frag and os.path.isfile(p + ".html") and f'id="{frag}"' not in open(p + ".html", encoding="utf-8").read(): out.append("no such part: " + h)
    out += ["no such picture: " + p for p in set(re.findall(r'(?:src|poster)="/(img/[^"]+)"', body)) if not os.path.isfile(p)]
    out += ["picture without words: " + p for p in re.findall(r'<img src="(/img/wiki/[^"/]+)"[^>]*alt=""', body)]
    t, d = text(re.search(r"<title>(.*?)</title>", s, re.S)[1]), html.unescape(re.search(r'<meta name="description" content="([^"]*)"', s)[1])
    if len(t) > 80: out.append(f"title {len(t)} long")
    if not 90 <= len(d) <= 165: out.append(f"description {len(d)} long")
    out += [f"left: {m}" for m in re.findall(r"<!--\s*((?:pic|hero):.*?)-->", s)]
    words = text(re.sub(r'<(nav|header|footer)[ >].*?</\1>', " ", body, flags=re.S))
    for bad in re.findall(r"—|!|\bparachute\b|\bfridge magnet|\bSlush Fund\b|\bTux\b|\bGoldie\b", words): out.append("word: " + bad)
    return out, len(words.split())

pages = [f for f in sorted(glob.glob("wiki/*.html")) if os.path.basename(f) != "index.html"]
all_pics, total = {}, 0
for f in pages:
    slug = os.path.basename(f)[:-5]
    s = open(f, encoding="utf-8").read()
    if not CHECK:
        s, _ = fill(slug, s)
        s, all_pics[slug] = data(slug, s)
        open(f, "w", encoding="utf-8").write(s)
if not CHECK: sitemap(all_pics)
for f in pages:
    s = open(f, encoding="utf-8").read(); out, n = problems(f, s); total += n
    pics = len(re.findall(r'<figure|<aside><(?:img|video)', s))
    if out or "--words" in args: print(f"{os.path.basename(f)[:-5]}: {n} words, {pics} pictures" + ("; " + "; ".join(out[:8]) if out else ""))
print(f"{len(pages)} pages, {total} words")
