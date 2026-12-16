"""Shared helpers for the Rules library builders (build_srd.py for the 2024 rules,
build_srd14.py for the 2014 rules). Not part of the app."""
import html
import json
import os
import re
import sys

WORK = OUT = None


def init(work, out):
    """Set where load() reads the 5e-bits JSON and where write() puts the library files."""
    global WORK, OUT
    WORK, OUT = work, out
    os.makedirs(OUT, exist_ok=True)


def load(name):
    with open(os.path.join(WORK, 'json', name + '.json'), encoding='utf-8') as f:
        return json.load(f)


def esc(s):
    return html.escape(str(s), quote=True)


def slug(s):
    s = s.lower().replace('’', '').replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


# The project keeps product names out of the app; the SRD mentions one in passing.
def scrub(s):
    s = s.replace('pillars of D&D play', 'pillars of play').replace('play D&D)', 'play)')
    s = s.replace('D&D players', 'players').replace('D&D', 'the game')
    return s


CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated',
              'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious']
COND_RE = re.compile(r'\b(' + '|'.join(CONDITIONS) + r')\b')


COND_RE_CI = re.compile(r'\b(' + '|'.join(CONDITIONS) + r')\b', re.I)


def link_conditions(h, skip=None, ci=False):
    """Turn condition names in text (not inside tags or links) into library links.
    ci: also match lowercase names (the 2014 text writes "the target is frightened")."""
    rx = COND_RE_CI if ci else COND_RE
    parts = re.split(r'(<[^>]+>)', h)
    out, in_a = [], False
    for p in parts:
        if p.startswith('<'):
            if p.startswith('<a '):
                in_a = True
            elif p.startswith('</a'):
                in_a = False
            out.append(p)
        elif in_a or not p:
            out.append(p)
        else:
            out.append(rx.sub(lambda m: m.group(0) if m.group(1).lower() == (skip or '').lower() else
                                   f'<a data-go="conditions/{m.group(1).lower()}">{m.group(1)}</a>', p))
    return ''.join(out)


# ---------- Markdown-ish text from the JSON data ----------

def inline(s):
    s = esc(scrub(s))
    s = re.sub(r'\*\*\*(.+?)\*\*\*', r'<strong><em>\1</em></strong>', s)
    s = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', s)
    s = re.sub(r'(?<![\w])_(.+?)_(?![\w])', r'<em>\1</em>', s)
    s = re.sub(r'(?<![\w*])\*([^*\n]+?)\*(?![\w*])', r'<em>\1</em>', s)
    return s


def md(text):
    """Small markdown subset: paragraphs, **bold**, _italic_, bullet lists, pipe tables."""
    if isinstance(text, list):
        text = '\n'.join(text)
    lines = [l.rstrip() for l in (text or '').split('\n')]
    out, i = [], 0
    while i < len(lines):
        l = lines[i].strip()
        if not l:
            i += 1
            continue
        if l.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-{2,}:?', c) or c == '' for c in cells):
                    rows.append(cells)
                i += 1
            if rows:
                head, body = rows[0], rows[1:]
                out.append('<div class="srd-tw"><table class="srd-t"><thead><tr>' +
                           ''.join(f'<th>{inline(c)}</th>' for c in head) + '</tr></thead><tbody>' +
                           ''.join('<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>' for r in body) +
                           '</tbody></table></div>')
            continue
        hm = re.match(r'^(#{1,6})\s+(.+)$', l)
        if hm:
            lv = min(6, max(4, len(hm.group(1))))
            out.append(f'<h{lv} id="{slug(hm.group(2))}">{inline(hm.group(2))}</h{lv}>')
            i += 1
            continue
        if re.match(r'^[-*•] ', l):
            items = []
            while i < len(lines) and re.match(r'^\s*[-*•] ', lines[i]):
                items.append(re.sub(r'^\s*[-*•] ', '', lines[i]))
                i += 1
            out.append('<ul>' + ''.join(f'<li>{inline(x)}</li>' for x in items) + '</ul>')
            continue
        out.append(f'<p>{inline(l)}</p>')
        i += 1
    return ''.join(out)


def plain(h):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()


def entry(id_, name, group, sub, body, **extra):
    e = {'id': id_, 'n': name, 'g': group, 's': sub, 'h': body}
    e.update({k: v for k, v in extra.items() if v not in (None, '', [], {})})
    return e


def stats(pairs):
    return '<dl class="srd-stats">' + ''.join(f'<div><dt>{esc(k)}</dt><dd>{v}</dd></div>' for k, v in pairs if v not in (None, '')) + '</dl>'


def unique(entries):
    seen = {}
    for e in entries:
        base = e['id']
        n = seen.get(base, 0)
        if n:
            e['id'] = f'{base}-{n + 1}'
        seen[base] = n + 1
    return entries


def write(cat, entries):
    unique(entries)
    with open(os.path.join(OUT, cat + '.json'), 'w', encoding='utf-8') as f:
        json.dump(entries, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{cat:12} {len(entries):4} entries  {os.path.getsize(os.path.join(OUT, cat + ".json")) // 1024} KB')


ABIL = {'str': 'Strength', 'dex': 'Dexterity', 'con': 'Constitution', 'int': 'Intelligence', 'wis': 'Wisdom', 'cha': 'Charisma'}
ORD = {0: 'Cantrip', 1: '1st', 2: '2nd', 3: '3rd'}


def ordinal(n):
    return ORD.get(n, f'{n}th')


def cr_text(cr):
    return {0.125: '1/8', 0.25: '1/4', 0.5: '1/2'}.get(cr, str(int(cr)) if cr == int(cr) else str(cr))


def mod(score):
    m = (score - 10) // 2
    return f'+{m}' if m >= 0 else f'−{-m}'


def signed(n):
    return f'+{n}' if n >= 0 else f'−{-n}'
