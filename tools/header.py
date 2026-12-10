#!/usr/bin/env python3
"""Stamps the site's header bar into every page. Change a link here, then run:  python3 tools/header.py
Not on the hand-over pages (get, join, friend, r, u, links, duo-test): those have one job each."""
import glob, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
ROW = [('/wiki', 'Wiki', ''), ('/updates', 'Updates', ''), ('/games', 'Games', 'site-wide'), ('/private-by-design', 'Privacy', 'site-wide'), ('/creators', 'Creators', 'site-wide')]
MENU = [('/games', 'Games in iMessage', 'site-narrow'), ('/private-by-design', 'Private by design', 'site-narrow'), ('/creators', 'Creators', 'site-narrow'),
        ('/budget-app-privacy', 'Budget app privacy', ''), ('/diy', 'Use your own keys', ''), ('/press', 'Press', ''), ('mailto:support@laundering.app', 'Support', '')]
PAGES = ['index', 'wiki', 'updates', 'games', 'private-by-design', 'creators', 'budget-app-privacy', 'diy', 'press', 'privacy', 'terms', 'mint-alternative', 'ynab-alternative']
SOLID = {'diy', 'privacy', 'terms'}

def link(item, here):
    href, text, cls = item
    return '<a%s href="%s"%s>%s</a>' % (' class="%s"' % cls if cls else '', href, ' aria-current="page"' if href == here else '', text)

def bar(name):
    here = '/' if name == 'index' else '/' + name
    if name.startswith('wiki/'): here = ''
    out = ['<!-- site header: tools/header.py -->', '<a class="site-skip" href="#main">Skip to the page</a>',
           '<nav class="site-top%s" aria-label="Site"><div class="site-row">' % (' solid' if name in SOLID else ''),
           '  <a class="site-home" href="/"%s><img src="/icon-192.png" width="30" height="30" alt="Money Laundering home"><span aria-hidden="true">Money Laundering</span></a>' % (' aria-current="page"' if here == '/' else '')]
    out += ['  ' + link(i, here) for i in ROW]
    out += ['  <details class="site-more">', '    <summary>More</summary>', '    <div class="site-menu">']
    out += ['      ' + link(i, here) for i in MENU]
    out += ['    </div>', '  </details>', '  <a class="site-get" href="https://apps.apple.com/app/id6831441351">Get</a>', '</div></nav>', '<!-- /site header -->']
    return '\n'.join('  ' + l for l in out) + '\n'

names = PAGES + sorted(f[:-5] for f in glob.glob('wiki/*.html') if f != 'wiki/index.html')
for name in names:
    f = name + '.html'; s = open(f).read()
    s = re.sub(r'  <!-- site header: tools/header.py -->.*?<!-- /site header -->\n', '', s, flags=re.S)
    s = re.sub(r'(<body[^>]*>\n)', lambda m: m.group(1) + bar(name), s, count=1)
    if 'href="/header.css"' not in s:
        s = s.replace('</head>', '  <link rel="stylesheet" href="/header.css">\n  <script src="/header.js" defer></script>\n</head>', 1)
    if 'id="main"' not in s:
        s = re.sub(r'<main>', '<main id="main">', s, count=1)
    assert 'id="main"' in s and s.count('class="site-top') == 1, f
    open(f, 'w').write(s)
print(len(names), 'pages')
