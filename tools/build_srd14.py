#!/usr/bin/env python3
"""One-time builder for the 2014 rules in the Rules library (data/srd14/*.json).

Not part of the app. Run it again only to rebuild the library data:

  python3 -I tools/build_srd14.py <work-dir> <app-dir>

<work-dir> must hold json/: the 2014 English JSON files from github.com/5e-bits/5e-srd-api
(packages/5e-database/src/2014/en), named without the "5e-SRD-" prefix.

Content: System Reference Document 5.1 by Wizards of the Coast LLC, CC-BY-4.0.
Structured data: 5e-bits (MIT). See the "About this content" note in the app.
The files use the same entry format as the 2024 builder (tools/build_srd.py).
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import srd_common  # noqa: E402
from srd_common import *  # noqa: E402,F401,F403

WORK, APP = sys.argv[1], sys.argv[2]
srd_common.init(WORK, os.path.join(APP, 'data', 'srd14'))


def lc(h, skip=None):
    return link_conditions(h, skip=skip, ci=True)


def runin(name, d):
    """Bold-italic name run into the first paragraph, as in a stat block."""
    return d.replace('<p>', f'<p><strong><em>{esc(name)}.</em></strong> ', 1) if d.startswith('<p>') else f'<p><strong><em>{esc(name)}.</em></strong></p>' + d


def heading_anchors(h, levels='34'):
    return [[m.group(2), plain(m.group(3))] for m in re.finditer(r'<h([' + levels + r']) id="([^"]+)">(.*?)</h\1>', h)]


def bonuses(lst):
    return ', '.join(f'{ABIL[b["ability_score"]["index"]]} +{b["bonus"]}' for b in lst or [])


def unique_ids(h):
    """Headings repeat inside a section (three "Spellcasting Ability" headings): number the repeats."""
    seen = {}

    def fix(m):
        i = m.group(1)
        seen[i] = seen.get(i, 0) + 1
        return f' id="{i}-{seen[i]}"' if seen[i] > 1 else m.group(0)
    return re.sub(r' id="([^"]+)"', fix, h)


# ---------- Rules (from the SRD's own sections) ----------
RULES = {r['index']: r for r in load('Rules')}
rules = []
for chapter in [r for r in load('Rules') if not r.get('parent')]:
    for ref in chapter.get('children', []):
        sec = RULES[ref['index']]
        body = md(sec.get('desc', ''))

        def add_children(node, depth):
            out = ''
            for ch in node.get('children', []):
                c = RULES.get(ch['index'])
                if not c:
                    continue
                tag = 'h3' if depth == 0 else 'h4'
                out += f'<{tag} id="{c["index"]}">{esc(c["name"])}</{tag}>' + md(c.get('desc', '')) + add_children(c, depth + 1)
            return out
        body += add_children(sec, 0)
        body = lc(unique_ids(body))
        rules.append(entry(sec['index'], sec['name'], chapter['name'], chapter['name'], body, a=heading_anchors(body)))
write('rules', rules)

# ---------- Conditions ----------
write('conditions', [entry(c['index'], c['name'], 'Conditions', 'Condition', lc(md(c['desc']), skip=c['name'])) for c in load('Conditions')])

# ---------- Spells ----------
spells = []
for s in sorted(load('Spells'), key=lambda s: (s['level'], s['name'])):
    lvl, school = s['level'], s['school']['name']
    classes = [c['name'] for c in s.get('classes', [])]
    sub = f'{school} cantrip' if lvl == 0 else f'{ordinal(lvl)}-level {school.lower()}'
    sub += ' (ritual)' if s.get('ritual') else ''
    sub += f' ({", ".join(classes)})' if classes else ''
    comps = ', '.join(s.get('components', []))
    if s.get('material'):
        comps += f' ({s["material"]})'
    dur = s['duration']
    if s.get('concentration') and not dur.lower().startswith('concentration'):
        dur = f'Concentration, {dur[0].lower() + dur[1:]}'
    body = stats([('Casting Time', esc(s['casting_time'])), ('Range', esc(s['range'])), ('Components', esc(comps)), ('Duration', esc(dur))])
    body += md(s.get('desc', ''))
    if s.get('higher_level'):
        hl = md(s['higher_level'])
        body += hl.replace('<p>', '<p><strong><em>At Higher Levels.</em></strong> ', 1) if hl.startswith('<p>') else hl
    spells.append(entry(s['index'], s['name'], 'Cantrips' if lvl == 0 else f'Level {lvl}', sub, lc(body),
                        f={'lvl': lvl, 'sch': school, 'cls': classes, 'c': 1 if s.get('concentration') else 0, 'r': 1 if s.get('ritual') else 0}))
write('spells', spells)

# ---------- Monsters ----------
monsters = []
for m in sorted(load('Monsters'), key=lambda m: (m['challenge_rating'], m['name'])):
    typ = m['type']
    sub = f'{m["size"]} {typ}' + (f' ({m["subtype"]})' if m.get('subtype') else '') + f', {m["alignment"]}'
    ac = m['armor_class'][0]
    ac_txt = f'{ac["value"]}' + (f' ({ac["type"]} armor)' if ac.get('type') in ('natural',) else '') + \
        (f' ({", ".join(a["name"].lower() for a in ac.get("armor", []))})' if ac.get('armor') else '')
    hp = f'{m["hit_points"]} ({m.get("hit_points_roll") or m["hit_dice"]})'
    speed = ', '.join((f'{v}' if k == 'walk' else f'{k} {v}') for k, v in m['speed'].items() if isinstance(v, str))
    if m['speed'].get('hover'):
        speed += ' (hover)'
    saves = {p['proficiency']['index'].split('-')[-1]: p['value'] for p in m.get('proficiencies', []) if p['proficiency']['index'].startswith('saving-throw-')}
    skills = [f'{p["proficiency"]["name"].replace("Skill: ", "")} {signed(p["value"])}' for p in m.get('proficiencies', []) if p['proficiency']['index'].startswith('skill-')]
    ab = '<table class="srd-abil"><thead><tr><th></th><th>Score</th><th>Mod</th><th>Save</th></tr></thead><tbody>'
    for key, full in [('str', 'strength'), ('dex', 'dexterity'), ('con', 'constitution'), ('int', 'intelligence'), ('wis', 'wisdom'), ('cha', 'charisma')]:
        sc = m[full]
        ab += f'<tr><th>{key.upper()}</th><td>{sc}</td><td>{mod(sc)}</td><td>{signed(saves[key]) if key in saves else mod(sc)}</td></tr>'
    ab += '</tbody></table>'
    senses = ', '.join(f'{k.replace("_", " ")} {v}' for k, v in m['senses'].items() if k != 'passive_perception')
    senses = (senses + ', ' if senses else '') + f'passive Perception {m["senses"].get("passive_perception", "")}'

    def names(lst):
        return ', '.join((x['name'] if isinstance(x, dict) else x) for x in lst)
    body = ''
    if m.get('desc'):
        body += md(m['desc'])
    body += stats([('Armor Class', esc(ac_txt)), ('Hit Points', esc(hp)), ('Speed', esc(speed))])
    body += ab
    body += stats([('Saving Throws', esc(', '.join(f'{k.capitalize()} {signed(v)}' for k, v in saves.items()))),
                   ('Skills', esc(', '.join(skills))), ('Damage Vulnerabilities', esc(names(m.get('damage_vulnerabilities', [])))),
                   ('Damage Resistances', esc(names(m.get('damage_resistances', [])))), ('Damage Immunities', esc(names(m.get('damage_immunities', [])))),
                   ('Condition Immunities', esc(names(m.get('condition_immunities', [])))),
                   ('Senses', esc(senses)), ('Languages', esc(m.get('languages') or '—')),
                   ('Challenge', esc(f'{cr_text(m["challenge_rating"])} ({m["xp"]:,} XP)')), ('Proficiency Bonus', esc(signed(m.get('proficiency_bonus', 2))))])
    for title, key in [('Traits', 'special_abilities'), ('Actions', 'actions'), ('Reactions', 'reactions'), ('Legendary Actions', 'legendary_actions')]:
        acts = m.get(key) or []
        if not acts:
            continue
        body += f'<h3>{title}</h3>'
        for a in acts:
            name = a['name']
            u = a.get('usage') or {}
            if u.get('type') == 'per day':
                name += f' ({u.get("times")}/Day)'
            elif u.get('type') == 'recharge on roll':
                name += f' (Recharge {u.get("min_value")}–6)' if u.get('min_value', 6) < 6 else ' (Recharge 6)'
            elif u.get('type') == 'recharge after rest':
                name += ' (Recharges after a Short or Long Rest)'
            body += runin(name, md(a.get('desc', '')))
    if m.get('forms'):
        body += '<p class="muted">Other forms: ' + ', '.join(f'<a data-go="monsters/{f["index"]}">{esc(f["name"])}</a>' for f in m['forms']) + '</p>'
    cr = cr_text(m['challenge_rating'])
    monsters.append(entry(m['index'], m['name'], f'CR {cr}', sub + f' · CR {cr}', lc(body),
                          f={'cr': m['challenge_rating'], 'type': typ.split(' ')[0].capitalize(), 'size': m['size']}))
write('monsters', monsters)

# ---------- Magic items ----------
RARITY = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies']
ALL_ITEMS = load('Magic-Items')
items = []
for it in ALL_ITEMS:
    if it.get('variant'):
        continue
    desc = list(it.get('desc') or [])
    kind = desc.pop(0) if desc and len(desc[0]) < 140 and not desc[0].endswith('.') else it['equipment_category']['name']
    rar = it['rarity']['name']
    body = md(desc)
    if it.get('variants'):
        body += '<p class="muted">Versions: ' + esc(', '.join(v['name'] for v in it['variants'])) + '</p>'
    items.append(entry(it['index'], it['name'], rar, kind[0].upper() + kind[1:], lc(body),
                       f={'rar': rar, 'cat': it['equipment_category']['name'], 'att': 1 if 'attunement' in kind.lower() else 0}))
items.sort(key=lambda e: (RARITY.index(e['g']) if e['g'] in RARITY else 99, e['n']))
write('magic-items', items)


# ---------- Equipment ----------
def cost(c):
    return f'{c["quantity"]:,} {c["unit"]}' if c else ''


def weight(w):
    return f'{w:g} lb.' if w else '—'


equip = []
for e in load('Equipment'):
    cats = [c['name'] for c in e['equipment_categories']]
    gear = (e.get('gear_category') or {}).get('name', '')
    if e.get('category_range'):
        g = e['category_range'] + ' Weapons'
    elif e.get('armor_category'):
        g = 'Armor'
    elif 'Tools' in cats:
        g = 'Tools'
    elif gear == 'Ammunition':
        g = 'Ammunition'
    elif gear == 'Equipment Packs':
        g = 'Equipment Packs'
    elif gear in ('Arcane Foci', 'Druidic Foci', 'Holy Symbols'):
        g = 'Spellcasting Foci'
    elif 'Mounts and Vehicles' in cats:
        g = 'Mounts and Vehicles'
    else:
        g = 'Adventuring Gear'
    sub = gear or (e.get('tool_category') or e.get('vehicle_category') or g)
    pairs = [('Cost', esc(cost(e.get('cost')))), ('Weight', esc(weight(e.get('weight'))))]
    if e.get('damage'):
        dmg = f'{e["damage"]["damage_dice"]} {e["damage"]["damage_type"]["name"].lower()}'
        props = []
        for p in e.get('properties', []):
            t = f'<a data-go="equipment/prop-{p["index"]}">{esc(p["name"])}</a>'
            if p['index'] == 'thrown' and e.get('throw_range'):
                t += f' (range {e["throw_range"]["normal"]}/{e["throw_range"]["long"]})'
            elif p['index'] == 'ammunition' and e.get('range', {}).get('long'):
                t += f' (range {e["range"]["normal"]}/{e["range"]["long"]})'
            elif p['index'] == 'versatile' and e.get('two_handed_damage'):
                t += f' ({e["two_handed_damage"]["damage_dice"]})'
            props.append(t)
        pairs = [('Damage', esc(dmg)), ('Properties', ', '.join(props) or '—'), ('Weight', esc(weight(e.get('weight')))), ('Cost', esc(cost(e.get('cost'))))]
        sub = f'{e["category_range"]} weapon'
    if e.get('armor_class'):
        a = e['armor_class']
        shield = e.get('armor_category') == 'Shield'
        acs = f'+{a["base"]}' if shield else str(a['base']) + (' + Dex modifier' if a.get('dex_bonus') else '') + (f' (max {a["max_bonus"]})' if a.get('max_bonus') else '')
        sub = 'Shield' if shield else f'{e["armor_category"]} armor'
        pairs = [('Armor Class', esc(acs)), ('Strength', esc(f'Str {e["str_minimum"]}' if e.get('str_minimum') else '—')),
                 ('Stealth', 'Disadvantage' if e.get('stealth_disadvantage') else '—'), ('Weight', esc(weight(e.get('weight')))), ('Cost', esc(cost(e.get('cost'))))]
    if e.get('speed'):
        pairs.append(('Speed', esc(f'{e["speed"]["quantity"]} {e["speed"]["unit"]}')))
    if e.get('capacity'):
        pairs.append(('Carrying Capacity', esc(e['capacity'])))
    body = stats(pairs)
    if e.get('contents'):
        body += '<p><strong>Contains:</strong> ' + ', '.join(
            (f'{c["quantity"]} × ' if c.get('quantity', 1) > 1 else '') + f'<a data-go="equipment/{c["item"]["index"]}">{esc(c["item"]["name"])}</a>' for c in e['contents']) + '</p>'
    body += md(e.get('desc') or '') + md(e.get('special') or '')
    equip.append(entry(e['index'], e['name'], g, sub, lc(body)))
for p in load('Weapon-Properties'):
    equip.append(entry('prop-' + p['index'], p['name'], 'Weapon Properties', 'Weapon property', lc(md(p['desc']))))
EQ_ORDER = ['Simple Melee Weapons', 'Simple Ranged Weapons', 'Martial Melee Weapons', 'Martial Ranged Weapons', 'Weapon Properties',
            'Armor', 'Adventuring Gear', 'Ammunition', 'Spellcasting Foci', 'Equipment Packs', 'Tools', 'Mounts and Vehicles']
equip.sort(key=lambda e: (EQ_ORDER.index(e['g']), e['n']))
write('equipment', equip)

# ---------- Classes ----------
LEVELS = load('Levels')
FEATURES = load('Features')
FEAT_BY = {f['index']: f for f in FEATURES}
CHILDREN = {}
for f in FEATURES:
    if f.get('parent'):
        CHILDREN.setdefault(f['parent']['index'], []).append(f)
SUBCLASSES = {s['index']: s for s in load('Subclasses')}
SPELLS = load('Spells')
COLS = {'rage_count': 'Rages', 'rage_damage_bonus': 'Rage Damage', 'brutal_critical_dice': 'Brutal Critical',
        'bardic_inspiration_die': 'Bardic Die', 'song_of_rest_die': 'Song of Rest', 'channel_divinity_charges': 'Channel Divinity',
        'destroy_undead_cr': 'Destroy Undead', 'wild_shape_max_cr': 'Wild Shape CR', 'action_surges': 'Action Surges',
        'indomitable_uses': 'Indomitable', 'extra_attacks': 'Extra Attacks', 'martial_arts': 'Martial Arts', 'ki_points': 'Ki Points',
        'unarmored_movement': 'Unarmored Movement', 'aura_range': 'Aura', 'favored_enemies': 'Favored Enemies',
        'favored_terrain': 'Favored Terrain', 'sneak_attack': 'Sneak Attack', 'sorcery_points': 'Sorcery Points',
        'metamagic_known': 'Metamagic', 'invocations_known': 'Invocations', 'arcane_recovery_levels': 'Arcane Recovery'}


def colval(k, v):
    if v in (None, '—'):
        return '—'
    if isinstance(v, dict):
        return f'{v["dice_count"]}d{v["dice_value"]}'
    if k in ('bardic_inspiration_die', 'song_of_rest_die'):
        return f'd{v}' if v else '—'
    if k == 'rage_damage_bonus':
        return f'+{v}'
    if k in ('unarmored_movement', 'aura_range'):
        return f'{"+" if k == "unarmored_movement" else ""}{v} ft.' if v else '—'
    if k in ('destroy_undead_cr', 'wild_shape_max_cr'):
        return f'CR {cr_text(v)}' if v else '—'
    if k == 'rage_count':
        return '∞' if v == 9999 else str(v)
    return str(v) if v else '—'


def feature_html(f, tag, prefix='', seen=None):
    out = f'<{tag} id="f-{f["index"]}">{prefix}{esc(f["name"])}</{tag}>' + md(f.get('desc', ''))
    anchors = [[f'f-{f["index"]}', f['name']]]
    for ch in CHILDREN.get(f['index'], []):
        if seen is not None:
            seen.add(ch['index'])
        out += runin(ch['name'], md(ch.get('desc', '')))
    return out, anchors


def proficiency_text(c):
    return ', '.join(p['name'] for p in c.get('proficiencies', []) if not p['index'].startswith('saving-throw'))


classes = []
for c in load('Classes'):
    cid = c['index']
    lv = sorted([l for l in LEVELS if l['class']['index'] == cid and not l.get('subclass')], key=lambda l: l['level'])
    pairs = [('Hit Dice', f'1d{c["hit_die"]} per {esc(c["name"].lower())} level'),
             ('Hit Points at 1st Level', f'{c["hit_die"]} + your Constitution modifier'),
             ('Hit Points at Higher Levels', f'1d{c["hit_die"]} (or {c["hit_die"] // 2 + 1}) + your Constitution modifier per {esc(c["name"].lower())} level after 1st'),
             ('Proficiencies', esc(proficiency_text(c))),
             ('Saving Throws', esc(', '.join(ABIL[s['index']] for s in c.get('saving_throws', [])))),
             ('Skills', esc('; '.join(p.get('desc', '') for p in c.get('proficiency_choices', [])))),
             ('Starting Equipment', esc('; '.join([f'{x["quantity"]} × {x["equipment"]["name"]}' if x['quantity'] > 1 else x['equipment']['name'] for x in c.get('starting_equipment', [])] +
                                                  [o.get('desc', '') for o in c.get('starting_equipment_options', []) if o.get('desc')])))]
    mc = c.get('multi_classing', {})
    if mc.get('prerequisites'):
        pairs.append(('Multiclass Requires', esc(', '.join(f'{ABIL[p["ability_score"]["index"]]} {p["minimum_score"]}' for p in mc['prerequisites']))))
    elif mc.get('prerequisite_options'):
        po = mc['prerequisite_options']
        pairs.append(('Multiclass Requires', esc(' or '.join(f'{ABIL[o["ability_score"]["index"]]} {o["minimum_score"]}' for o in po['from']['options']))))
    body = '<h3 id="traits">Class Features</h3>' + stats(pairs)
    anchors = [['traits', 'Hit points, proficiencies and equipment'], ['table', f'The {c["name"]} table']]
    cols = [k for k in COLS if any(k in (l.get('class_specific') or {}) for l in lv)]
    scs = [l.get('spellcasting') or {} for l in lv]
    slot_levels = [i for i in range(1, 10) if any(s.get(f'spell_slots_level_{i}') for s in scs)]
    head = ['Level', 'Proficiency Bonus', 'Features'] + [COLS[k] for k in cols]
    has_cantrips = any(s.get('cantrips_known') for s in scs)
    has_known = any(s.get('spells_known') for s in scs)
    head += (['Cantrips Known'] if has_cantrips else []) + (['Spells Known'] if has_known else []) + [ordinal(i) for i in slot_levels]
    # Repeated features (Ability Score Improvement at 4th, 8th, ...) are written out once: link to that one.
    first = {}
    for l in lv:
        for f in l['features']:
            first.setdefault(f['name'], f['index'])
    rows = []
    for l, s in zip(lv, scs):
        feats = ', '.join(f'<a href="#f-{first[f["name"]]}" data-anchor="f-{first[f["name"]]}">{esc(f["name"])}</a>' for f in l['features']) or '—'
        r = [ordinal(l['level']), f'+{l["prof_bonus"]}', feats] + [colval(k, (l.get('class_specific') or {}).get(k)) for k in cols]
        r += ([str(s.get('cantrips_known') or '—')] if has_cantrips else []) + ([str(s.get('spells_known') or '—')] if has_known else [])
        r += [str(s.get(f'spell_slots_level_{i}') or '—') for i in slot_levels]
        rows.append(r)
    body += f'<h3 id="table">The {esc(c["name"])}</h3><div class="srd-tw"><table class="srd-t lvl"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in head) + '</tr></thead><tbody>'
    body += ''.join('<tr>' + ''.join(f'<td>{x}</td>' for x in r) + '</tr>' for r in rows) + '</tbody></table></div>'
    if c.get('spellcasting'):
        body += '<h3 id="spellcasting">Spellcasting</h3>'
        anchors.append(['spellcasting', 'Spellcasting'])
        for info in c['spellcasting'].get('info', []):
            body += f'<h4>{esc(info["name"])}</h4>' + md(info.get('desc', ''))
    body += '<h3 id="features">Features by level</h3>'
    done = set()
    for l in lv:
        for fref in l['features']:
            f = FEAT_BY.get(fref['index'])
            if not f or f['index'] in done or f['name'] in done:
                continue
            done.add(f['index'])
            done.add(f['name'])
            h, a = feature_html(f, 'h4', f'{ordinal(l["level"])} level: ', done)
            body += h
            anchors += a
    for sref in c.get('subclasses', []):
        s = SUBCLASSES.get(sref['index'])
        if not s:
            continue
        body += f'<h3 id="sub-{s["index"]}">{esc(s["subclass_flavor"])}: {esc(s["name"])}</h3>' + md(s.get('desc', ''))
        anchors.append([f'sub-{s["index"]}', s['name']])
        sl = sorted([l for l in LEVELS if (l.get('subclass') or {}).get('index') == s['index']], key=lambda l: l['level'])
        for l in sl:
            for fref in l['features']:
                f = FEAT_BY.get(fref['index'])
                if f:
                    h, a = feature_html(f, 'h4', f'{ordinal(l["level"])} level: ')
                    body += h
                    anchors += a
        if s.get('spells'):
            body += '<h4>Subclass spells</h4><p class="srd-list">' + ', '.join(
                f'<a data-go="spells/{x["spell"]["index"]}">{esc(x["spell"]["name"])}</a>' for x in s['spells']) + '</p>'
    mine = [s for s in SPELLS if any(x['index'] == cid for x in s.get('classes', []))]
    if mine:
        body += f'<h3 id="spells">{esc(c["name"])} Spell List</h3>'
        anchors.append(['spells', f'{c["name"]} spell list'])
        for lvl in range(0, 10):
            sl = sorted([s for s in mine if s['level'] == lvl], key=lambda s: s['name'])
            if sl:
                body += f'<h4>{"Cantrips" if lvl == 0 else f"{ordinal(lvl)} level"}</h4><p class="srd-list">' + ', '.join(
                    f'<a data-go="spells/{s["index"]}">{esc(s["name"])}</a>' for s in sl) + '</p>'
    prim = ', '.join(ABIL[s['index']] for s in c.get('saving_throws', []))
    classes.append(entry(cid, c['name'], 'Classes', f'd{c["hit_die"]} Hit Die · Saves: {prim}', lc(body), a=anchors))
for s in SUBCLASSES.values():
    body = f'<p>Part of the <a data-go="classes/{s["class"]["index"]}~sub-{s["index"]}">{esc(s["class"]["name"])}</a> class.</p>' + md(s.get('desc', ''))
    for l in sorted([l for l in LEVELS if (l.get('subclass') or {}).get('index') == s['index']], key=lambda l: l['level']):
        for fref in l['features']:
            f = FEAT_BY.get(fref['index'])
            if f:
                body += feature_html(f, 'h4', f'{ordinal(l["level"])} level: ')[0]
    classes.append(entry('sub-' + s['index'], s['name'], 'Subclasses', f'{s["class"]["name"]} · {s["subclass_flavor"]}', lc(body)))
write('classes', classes)

# ---------- Species (called races in this edition) ----------
TRAITS = {t['index']: t for t in load('Traits')}
SUBRACES = {s['index']: s for s in load('Subraces')}
species = []
for r in load('Races'):
    body = stats([('Ability Score Increase', esc(bonuses(r.get('ability_bonuses')) + (f'; {r["ability_bonus_options"]["choose"]} other abilities +1' if r.get('ability_bonus_options') else ''))),
                  ('Age', esc(r.get('age', ''))), ('Alignment', esc(r.get('alignment', ''))), ('Size', esc(r.get('size_description', ''))),
                  ('Speed', f'{r["speed"]} feet'), ('Languages', esc(r.get('language_desc', '')))])
    body += f'<h3>{esc(r["name"])} Traits</h3>'
    for tr in r.get('traits', []):
        t = TRAITS.get(tr['index'])
        if t and not t.get('parent'):
            body += runin(t['name'], md(t.get('desc', '')))
    for sr in r.get('subraces', []):
        s = SUBRACES.get(sr['index'])
        if not s:
            continue
        body += f'<h3 id="{s["index"]}">{esc(s["name"])}</h3>' + md(s.get('desc', ''))
        if s.get('ability_bonuses'):
            body += runin('Ability Score Increase', f'<p>{esc(bonuses(s["ability_bonuses"]))}</p>')
        for tr in s.get('racial_traits', []):
            t = TRAITS.get(tr['index'])
            if t:
                body += runin(t['name'], md(t.get('desc', '')))
    species.append(entry(r['index'], r['name'], 'Races', f'{r["size"]} · Speed {r["speed"]} ft. · {bonuses(r.get("ability_bonuses"))}', lc(body)))
write('species', species)


# ---------- Backgrounds ----------
def options_list(o, key='string'):
    opts = (o or {}).get('from', {}).get('options', [])
    return [x.get(key) or x.get('desc') or '' for x in opts]


backgrounds = []
for b in load('Backgrounds'):
    skills = [p['name'].replace('Skill: ', '') for p in b.get('starting_proficiencies', [])]
    eq = [x['equipment']['name'] for x in b.get('starting_equipment', [])]
    eq += [o.get('desc') or 'one item of your choice' for o in b.get('starting_equipment_options', [])]
    if b.get('starting_gold'):
        eq.append(f'{b["starting_gold"]["quantity"]} {b["starting_gold"]["unit"]}')
    body = stats([('Skill Proficiencies', esc(', '.join(skills))),
                  ('Languages', esc(f'{b["language_options"]["choose"]} of your choice' if b.get('language_options') else '')),
                  ('Equipment', esc(', '.join(eq)))])
    if b.get('feature'):
        body += f'<h3>Feature: {esc(b["feature"]["name"])}</h3>' + md(b['feature'].get('desc', ''))
    for title, key in [('Personality Traits', 'personality_traits'), ('Ideals', 'ideals'), ('Bonds', 'bonds'), ('Flaws', 'flaws')]:
        opts = options_list(b.get(key))
        if opts:
            n = len(opts)
            body += f'<h4>{title}</h4><div class="srd-tw"><table class="srd-t"><thead><tr><th>d{n}</th><th>{title[:-1] if title != "Personality Traits" else "Personality Trait"}</th></tr></thead><tbody>' + \
                ''.join(f'<tr><td>{i + 1}</td><td>{esc(o)}</td></tr>' for i, o in enumerate(opts)) + '</tbody></table></div>'
    backgrounds.append(entry(b['index'], b['name'], 'Backgrounds', 'Background · ' + ', '.join(skills), lc(body)))
write('backgrounds', backgrounds)

# ---------- Feats ----------
feats = []
for f in load('Feats'):
    pre = [f'{ABIL[p["ability_score"]["index"]]} {p["minimum_score"]} or higher' for p in f.get('prerequisites', []) if p.get('ability_score')]
    body = (f'<p class="muted"><em>Prerequisite: {esc(", ".join(pre))}</em></p>' if pre else '') + md(f.get('desc', ''))
    feats.append(entry(f['index'], f['name'], 'Feats', 'Feat' + (f' ({", ".join(pre)})' if pre else ''), lc(body)))
write('feats', feats)
