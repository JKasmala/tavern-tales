#!/usr/bin/env python3
"""One-time builder for the Rules library (data/srd/*.json).

Not part of the app. Run it again only to rebuild the library data:

  python3 -I tools/build_srd.py <work-dir> <app-dir>

<work-dir> must hold:
  runs.json  styled text runs from the SRD 5.2.1 PDF (made with tools/pdfruns.swift)
  json/      the 2024 English JSON files from github.com/5e-bits/5e-srd-api
             (packages/5e-database/src/2024/en), named without the "5e-SRD-" prefix

Content: System Reference Document 5.2.1 by Wizards of the Coast LLC, CC-BY-4.0.
Structured data: 5e-bits (MIT). See the "About this content" note in the app.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import srd_common  # noqa: E402
from srd_common import *  # noqa: E402,F401,F403

WORK, APP = sys.argv[1], sys.argv[2]
srd_common.init(WORK, os.path.join(APP, 'data', 'srd'))


# ---------- Conditions ----------
conditions = []
for c in load('Conditions'):
    conditions.append(entry(c['index'], c['name'], 'Conditions', 'Condition',
                            link_conditions(md(c['description']), skip=c['name'])))
write('conditions', conditions)

# ---------- Spells ----------
spells = []
for s in sorted(load('Spells'), key=lambda s: (s['level'], s['name'])):
    lvl, school = s['level'], s['school']['name']
    classes = [c['name'] for c in s.get('classes', [])]
    sub = f'{school} Cantrip' if lvl == 0 else f'Level {lvl} {school}'
    sub += f' ({", ".join(classes)})' if classes else ''
    comps = ', '.join(s.get('components', []))
    if s.get('material'):
        comps += f' ({s["material"]})'
    dur = s['duration']
    if s.get('concentration') and not dur.lower().startswith('concentration'):
        dur = f'Concentration, {dur[0].lower() + dur[1:]}'
    ct = s['casting_time'] + (' or Ritual' if s.get('ritual') else '')
    body = stats([('Casting Time', esc(ct)), ('Range', esc(s['range'])), ('Components', esc(comps)), ('Duration', esc(dur))])
    body += md(s.get('description', ''))
    if s.get('higher_level'):
        label = 'Cantrip Upgrade.' if lvl == 0 else 'Using a Higher-Level Spell Slot.'
        hl = md(s['higher_level'])
        body += hl.replace('<p>', f'<p><strong><em>{label}</em></strong> ', 1) if hl.startswith('<p>') else hl
    spells.append(entry(s['index'], s['name'], 'Cantrips' if lvl == 0 else f'Level {lvl}', sub, link_conditions(body),
                        f={'lvl': lvl, 'sch': school, 'cls': classes, 'c': 1 if s.get('concentration') else 0, 'r': 1 if s.get('ritual') else 0}))
write('spells', spells)

# ---------- Monsters ----------
monsters = []
MON = load('Monsters')
for m in sorted(MON, key=lambda m: (m['challenge_rating'], m['name'])):
    typ = m['type']
    sub = f'{m["size"]} {typ[0].upper() + typ[1:]}, {m["alignment"][0].upper() + m["alignment"][1:]}'
    ac = m['armor_class'][0]
    ac_txt = str(ac['value'])
    hp = f'{m["hit_points"]} ({m.get("hit_points_roll") or m["hit_dice"]})'
    speed = ', '.join((f'{v}' if k == 'walk' else f'{k.capitalize()} {v}') if k != 'hover' else '(hover)'
                      for k, v in m['speed'].items() if v)
    saves = {p['proficiency']['index'].split('-')[-1]: p['value'] for p in m.get('proficiencies', []) if p['proficiency']['index'].startswith('saving-throw-')}
    skills = [f'{p["proficiency"]["name"].replace("Skill: ", "")} {signed(p["value"])}' for p in m.get('proficiencies', []) if p['proficiency']['index'].startswith('skill-')]
    ab = '<table class="srd-abil"><thead><tr><th></th><th>Score</th><th>Mod</th><th>Save</th></tr></thead><tbody>'
    for key, full in [('str', 'strength'), ('dex', 'dexterity'), ('con', 'constitution'), ('int', 'intelligence'), ('wis', 'wisdom'), ('cha', 'charisma')]:
        sc = m[full]
        ab += f'<tr><th>{key.upper()}</th><td>{sc}</td><td>{mod(sc)}</td><td>{signed(saves[key]) if key in saves else mod(sc)}</td></tr>'
    ab += '</tbody></table>'
    senses = ', '.join(f'{k.replace("_", " ").capitalize()} {v}' for k, v in m['senses'].items() if k != 'passive_perception')
    senses = (senses + '; ' if senses else '') + f'Passive Perception {m["senses"].get("passive_perception", "")}'
    def cap(lst):
        return ', '.join((x['name'] if isinstance(x, dict) else x[0].upper() + x[1:]) for x in lst)
    imm = '; '.join(x for x in [cap(m.get('damage_immunities', [])), cap(m.get('condition_immunities', []))] if x)
    xp = f'{m["xp"]:,} XP' + (f', or {m["xp_in_lair"]:,} in lair' if m.get('xp_in_lair') else '')
    body = stats([('Armor Class', esc(ac_txt)), ('Hit Points', esc(hp)), ('Speed', esc(speed)), ('Initiative', esc(mod(m['dexterity'])))])
    body += ab
    body += stats([('Skills', esc(', '.join(skills))), ('Vulnerabilities', esc(cap(m.get('damage_vulnerabilities', [])))),
                   ('Resistances', esc(cap(m.get('damage_resistances', [])))), ('Immunities', esc(imm)),
                   ('Gear', esc(m.get('gear') or '')), ('Senses', esc(senses)), ('Languages', esc(m.get('languages') or 'None')),
                   ('CR', esc(f'{cr_text(m["challenge_rating"])} ({xp}; PB {signed(m.get("proficiency_bonus", 2))})'))])
    for title, key in [('Traits', 'special_abilities'), ('Actions', 'actions'), ('Bonus Actions', 'bonus_actions'),
                       ('Reactions', 'reactions'), ('Legendary Actions', 'legendary_actions')]:
        items = m.get(key) or []
        if not items:
            continue
        body += f'<h3>{title}</h3>'
        for a in items:
            name = a['name']
            if a.get('usage'):
                u = a['usage']
                if u.get('type') == 'per day':
                    name += f' ({u.get("times")}/Day)'
                elif u.get('type') == 'recharge on roll':
                    name += f' (Recharge {u.get("min_value")}–6)' if u.get('min_value', 6) < 6 else ' (Recharge 6)'
                elif u.get('type') == 'recharge after rest':
                    name += ' (Recharges after a Short or Long Rest)'
            d = md(a.get('desc', ''))
            body += d.replace('<p>', f'<p><strong><em>{esc(name)}.</em></strong> ', 1) if d.startswith('<p>') else f'<p><strong><em>{esc(name)}.</em></strong></p>' + d
    if m.get('forms'):
        body += '<p class="muted">Other forms: ' + ', '.join(f'<a data-go="monsters/{f["index"]}">{esc(f["name"])}</a>' for f in m['forms']) + '</p>'
    cr = cr_text(m['challenge_rating'])
    monsters.append(entry(m['index'], m['name'], f'CR {cr}', sub + f' · CR {cr}', link_conditions(body),
                          f={'cr': m['challenge_rating'], 'type': typ.split(' ')[0].capitalize(), 'size': m['size']}))
write('monsters', monsters)

# ---------- Magic items ----------
RARITY = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies']
items = []
for it in load('Magic-Items'):
    desc = list(it.get('desc') or [])
    kind = desc.pop(0) if desc and len(desc[0]) < 120 and not desc[0].endswith('.') else it['equipment_category']['name']
    rar = it['rarity']['name']
    att = it.get('attunement')
    sub = f'{kind}, {rar}' + (' (Requires Attunement)' if att is True else (f' ({att})' if isinstance(att, str) and att else ''))
    items.append(entry(it['index'], it['name'], rar, sub, link_conditions(md(desc)),
                       f={'rar': rar, 'cat': it['equipment_category']['name'], 'att': 1 if att else 0}))
items.sort(key=lambda e: (RARITY.index(e['g']) if e['g'] in RARITY else 99, e['n']))
write('magic-items', items)

# ---------- Equipment ----------
def cost(c):
    if not c:
        return ''
    if isinstance(c, dict):
        return f'{c["quantity"]:,} {c["unit"].upper()}'
    return f'{c} GP'


def weight(w):
    if not w:
        return '—'
    return f'{w:g} lb.'


equip = []
for e in load('Equipment'):
    cats = [c['name'] for c in e['equipment_categories']]
    if 'Weapons' in cats:
        g = next(c for c in cats if c in ('Simple Melee Weapons', 'Simple Ranged Weapons', 'Martial Melee Weapons', 'Martial Ranged Weapons'))
    elif 'Armor' in cats:
        g = 'Armor'
    elif 'Tools' in cats:
        g = 'Tools'
    elif 'Ammunition' in cats:
        g = 'Ammunition'
    elif 'Equipment Packs' in cats:
        g = 'Equipment Packs'
    elif any(c in cats for c in ('Arcane Foci', 'Druidic Foci', 'Holy Symbols')):
        g = 'Spellcasting Foci'
    else:
        g = 'Adventuring Gear'
    pairs = [('Cost', esc(cost(e.get('cost')))), ('Weight', esc(weight(e.get('weight'))))]
    sub = g[:-1] if g.endswith('s') and g not in ('Tools', 'Spellcasting Foci', 'Equipment Packs') else g
    if e.get('damage'):
        dmg = f'{e["damage"]["damage_dice"]} {e["damage"]["damage_type"]["name"]}'
        if e.get('two_handed_damage'):
            dmg += f' ({e["two_handed_damage"]["damage_dice"]} two-handed)'
        props = []
        for p in e.get('properties', []):
            t = f'<a data-go="equipment/prop-{p["index"]}">{esc(p["name"])}</a>'
            if p['index'] in ('ammunition', 'thrown') and e.get('range', {}).get('long') or (p['index'] == 'thrown' and e.get('throw_range')):
                r = e.get('throw_range') if p['index'] == 'thrown' and e.get('throw_range') else e['range']
                t += f' (Range {r["normal"]}/{r["long"]}' + (f'; {esc(e["ammunition"]["name"])}' if p['index'] == 'ammunition' and e.get('ammunition') else '') + ')'
            elif p['index'] == 'versatile' and e.get('two_handed_damage'):
                t += f' ({e["two_handed_damage"]["damage_dice"]})'
            props.append(t)
        pairs = [('Damage', esc(dmg)), ('Properties', ', '.join(props) or '—')]
        if e.get('mastery'):
            pairs.append(('Mastery', f'<a data-go="equipment/mastery-{e["mastery"]["index"]}">{esc(e["mastery"]["name"])}</a>'))
        pairs += [('Weight', esc(weight(e.get('weight')))), ('Cost', esc(cost(e.get('cost'))))]
    if e.get('armor_class'):
        a = e['armor_class']
        acs = f'+{a["base"]}' if 'Shields' in cats else str(a['base']) + (' + Dex modifier' if a.get('dex_bonus') else '') + (f' (max {a["max_bonus"]})' if a.get('max_bonus') else '')
        sub = next((c for c in cats if c != 'Armor'), 'Armor')
        pairs = [('Armor Class', esc(acs)), ('Strength', esc(f'Str {e["str_minimum"]}' if e.get('str_minimum') else '—')),
                 ('Stealth', 'Disadvantage' if e.get('stealth_disadvantage') else '—'),
                 ('Don / Doff', esc(f'{e.get("don_time", "")} / {e.get("doff_time", "")}')), ('Weight', esc(weight(e.get('weight')))), ('Cost', esc(cost(e.get('cost'))))]
    if g == 'Tools':
        sub = next((c for c in cats if c != 'Tools'), 'Tool')
        if e.get('ability'):
            pairs.append(('Ability', esc(ABIL[e['ability']['index']])))
        if e.get('utilize'):
            pairs.append(('Utilize', esc('; '.join(f'{u["name"]} (DC {u["dc"]["dc_value"]})' if u.get('dc') else u['name'] for u in e['utilize']))))
        if e.get('craft'):
            pairs.append(('Craft', ', '.join(f'<a data-go="equipment/{c["index"]}">{esc(c["name"])}</a>' for c in e['craft'])))
    body = stats(pairs)
    if e.get('contents'):
        body += '<p><strong>Contains:</strong> ' + ', '.join(
            (f'{c["quantity"]} × ' if c.get('quantity', 1) > 1 else '') + f'<a data-go="equipment/{c["item"]["index"]}">{esc(c["item"]["name"])}</a>' for c in e['contents']) + '</p>'
    body += md(e.get('description') or '') + md(e.get('notes') or '')
    equip.append(entry(e['index'], e['name'], g, sub, link_conditions(body)))
for p in load('Weapon-Properties'):
    equip.append(entry('prop-' + p['index'], p['name'], 'Weapon Properties', 'Weapon property', link_conditions(md(p['description']))))
for p in load('Weapon-Mastery-Properties'):
    equip.append(entry('mastery-' + p['index'], p['name'], 'Weapon Mastery', 'Weapon mastery property', link_conditions(md(p['description']))))
for p in load('Poisons'):
    body = stats([('Type', esc(p['type'].capitalize())), ('Cost per dose', esc(cost(p['cost'])))]) + md(p['description'])
    equip.append(entry('poison-' + p['index'], p['name'], 'Poisons', f'Poison ({p["type"]})', link_conditions(body)))
EQ_ORDER = ['Simple Melee Weapons', 'Simple Ranged Weapons', 'Martial Melee Weapons', 'Martial Ranged Weapons', 'Weapon Properties',
            'Weapon Mastery', 'Armor', 'Adventuring Gear', 'Ammunition', 'Spellcasting Foci', 'Equipment Packs', 'Tools', 'Poisons']
equip.sort(key=lambda e: (EQ_ORDER.index(e['g']), e['n']))
write('equipment', equip)

# ---------- Classes ----------
CLASSES = load('Classes')
LEVELS = load('Levels')
FEATS_BY = {f['index']: f for f in load('Features')}
SUBCLASSES = {s['index']: s for s in load('Subclasses')}
SPELLS = load('Spells')
COLS = {'rage_count': 'Rages', 'rage_damage_bonus': 'Rage Damage', 'bardic_inspiration_die': 'Bardic Die', 'wild_shape_uses': 'Wild Shape',
        'second_wind_uses': 'Second Wind', 'martial_arts_die': 'Martial Arts', 'focus_points': 'Focus Points',
        'unarmored_movement_bonus': 'Unarmored Movement', 'favored_enemies': 'Favored Enemy', 'sneak_attack': 'Sneak Attack',
        'sorcery_points': 'Sorcery Points', 'eldritch_invocations': 'Invocations', 'weapon_mastery': 'Weapon Mastery',
        'channel_divinity_charges': 'Channel Divinity'}


def colval(k, v):
    if isinstance(v, dict):
        if 'dice_count' in v:
            return f'{v["dice_count"]}d{v["dice_value"]}'
        return ', '.join(f'{x}' for x in v.values())
    if k in ('bardic_inspiration_die', 'martial_arts_die'):
        return f'd{v}'
    if k == 'rage_damage_bonus':
        return f'+{v}'
    if k == 'unarmored_movement_bonus':
        return f'+{v} ft.' if v else '—'
    return '∞' if v == 9999 else str(v)


classes = []
for c in CLASSES:
    cid = c['index']
    lv = sorted([l for l in LEVELS if l.get('class', {}).get('index') == cid and not l.get('subclass')], key=lambda l: l['level'])
    profs = [p['name'] for p in c.get('proficiencies', []) if not p['index'].startswith('saving-throw')]
    pairs = [('Primary Ability', esc(c['primary_ability']['desc'])), ('Hit Point Die', f'd{c["hit_die"]} per {esc(c["name"])} level'),
             ('Saving Throws', esc(' and '.join(ABIL[s['index']] for s in c.get('saving_throws', [])))),
             ('Skills', esc('; '.join(p['desc'] for p in c.get('proficiency_choices', []) if 'skill' in p['desc'].lower() or 'Choose' in p['desc']))),
             ('Weapons and Armor', esc(', '.join(profs))),
             ('Starting Equipment', esc(' '.join(o['desc'] for o in c.get('starting_equipment_options', []))))]
    mc = c.get('multi_classing', {})
    if mc.get('prerequisites'):
        pairs.append(('Multiclass Requires', esc(', '.join(f'{ABIL[p["ability_score"]["index"]]} {p["minimum_score"]}+' for p in mc['prerequisites']))))
    body = '<h3 id="traits">Core Traits</h3>' + stats(pairs)
    # Level table
    cols = [k for k in COLS if any(k in (l.get('class_specific') or {}) for l in lv)]
    sc = any(l.get('spellcasting') for l in lv)
    slot_levels = [i for i in range(1, 10) if any((l.get('spellcasting') or {}).get(f'spell_slots_level_{i}') for l in lv)]
    head = ['Level', 'PB', 'Features'] + [COLS[k] for k in cols]
    if sc:
        if any((l.get('spellcasting') or {}).get('cantrips_known') for l in lv):
            head.append('Cantrips')
        head.append('Prepared')
        head += [ordinal(i) for i in slot_levels]
    rows = []
    for l in lv:
        feats = ', '.join(f'<a href="#f-{f["index"]}" data-anchor="f-{f["index"]}">{esc(f["name"])}</a>' for f in l['features']) or '—'
        r = [str(l['level']), f'+{l["prof_bonus"]}', feats] + [colval(k, (l.get('class_specific') or {}).get(k, '—')) for k in cols]
        if sc:
            s = l.get('spellcasting') or {}
            if 'Cantrips' in head:
                r.append(str(s.get('cantrips_known', '—')))
            r.append(str(s.get('prepared_spells', '—')))
            r += [str(s.get(f'spell_slots_level_{i}') or '—') for i in slot_levels]
        rows.append(r)
    body += f'<h3 id="table">{esc(c["name"])} Features</h3><div class="srd-tw"><table class="srd-t lvl"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in head) + '</tr></thead><tbody>'
    body += ''.join('<tr>' + ''.join(f'<td>{x}</td>' for x in r) + '</tr>' for r in rows) + '</tbody></table></div>'
    # Features in level order
    body += f'<h3 id="features">Class Features</h3>'
    anchors = [['traits', 'Core Traits'], ['table', f'{c["name"]} Features table']]
    done = set()
    for l in lv:
        for fref in l['features']:
            f = FEATS_BY.get(fref['index'])
            if not f or f['index'] in done:
                continue
            done.add(f['index'])
            body += f'<h4 id="f-{f["index"]}">Level {l["level"]}: {esc(f["name"])}</h4>' + md(f['description'])
            anchors.append([f'f-{f["index"]}', f['name']])
    # Subclass
    for sref in c.get('subclasses', []):
        s = SUBCLASSES.get(sref['index'])
        if not s:
            continue
        body += f'<h3 id="sub-{s["index"]}">{esc(s["name"])}</h3><p><em>{esc(s.get("summary", ""))}</em></p>' + md(s.get('description', ''))
        anchors.append([f'sub-{s["index"]}', s['name']])
        for f in sorted(s.get('features', []), key=lambda f: f.get('level', 0)):
            fid = f'sf-{s["index"]}-{slug(f["name"])}'
            body += f'<h4 id="{fid}">Level {f.get("level", "")}: {esc(f["name"])}</h4>' + md(f.get('description', ''))
            anchors.append([fid, f['name']])
    # Spell list
    mine = [s for s in SPELLS if any(x['index'] == cid for x in s.get('classes', []))]
    if mine:
        body += f'<h3 id="spells">{esc(c["name"])} Spell List</h3>'
        anchors.append(['spells', f'{c["name"]} spell list'])
        for lvl in range(0, 10):
            sl = sorted([s for s in mine if s['level'] == lvl], key=lambda s: s['name'])
            if sl:
                body += f'<h4>{"Cantrips" if lvl == 0 else f"Level {lvl}"}</h4><p class="srd-list">' + ', '.join(
                    f'<a data-go="spells/{s["index"]}">{esc(s["name"])}</a>' for s in sl) + '</p>'
    classes.append(entry(cid, c['name'], 'Classes', f'd{c["hit_die"]} Hit Die · {c["primary_ability"]["desc"]}',
                         link_conditions(body), a=anchors))
for s in SUBCLASSES.values():
    classes.append(entry('sub-' + s['index'], s['name'], 'Subclasses', f'{s["class"]["name"]} subclass · {s.get("summary", "")}',
                         f'<p>Part of the <a data-go="classes/{s["class"]["index"]}#sub-{s["index"]}">{esc(s["class"]["name"])}</a> class.</p>' + link_conditions(md(s.get('description', ''))) +
                         ''.join(f'<h4>Level {f.get("level", "")}: {esc(f["name"])}</h4>' + link_conditions(md(f.get("description", ""))) for f in sorted(s.get('features', []), key=lambda f: f.get('level', 0)))))

# ---------- Species ----------
TRAITS = {t['index']: t for t in load('Traits')}
SUBSP = {s['index']: s for s in load('Subspecies')}
species = []
for sp in load('Species'):
    size = sp.get('size') or ' or '.join(sp.get('size_options') or [])
    if not size and sp.get('size_options'):
        size = 'Medium or Small'
    body = stats([('Creature Type', esc(sp.get('type', 'Humanoid'))), ('Size', esc(size or 'Medium or Small')), ('Speed', f'{sp["speed"]} feet')])
    body += f'<h3>{esc(sp["name"])} Traits</h3>'
    for tr in sp.get('traits', []):
        t = TRAITS.get(tr['index'])
        if t:
            d = md(t.get('description', ''))
            body += d.replace('<p>', f'<p><strong><em>{esc(t["name"])}.</em></strong> ', 1) if d.startswith('<p>') else d
    if sp.get('subspecies'):
        body += '<h3>Options</h3>'
        for ss in sp['subspecies']:
            s = SUBSP.get(ss['index'])
            if not s:
                continue
            body += f'<h4>{esc(s["name"])}</h4>'
            if s.get('damage_type'):
                body += f'<p>Damage type: {esc(s["damage_type"]["name"])}</p>'
            for tr in s.get('traits', []):
                t = TRAITS.get(tr['index'])
                if t:
                    d = md(t.get('description', ''))
                    lvl = f' (level {tr["level"]})' if tr.get('level') and tr['level'] > 1 else ''
                    body += d.replace('<p>', f'<p><strong><em>{esc(t["name"])}{lvl}.</em></strong> ', 1) if d.startswith('<p>') else d
    species.append(entry(sp['index'], sp['name'], 'Species', f'{size or "Medium or Small"} {sp.get("type", "Humanoid")} · Speed {sp["speed"]} ft.', link_conditions(body)))

# ---------- Backgrounds ----------
backgrounds = []
for b in load('Backgrounds'):
    profs = [p['name'] for p in b.get('proficiencies', [])]
    skills = [p.replace('Skill: ', '') for p in profs if p.startswith('Skill:')]
    tools = [p.replace('Tool: ', '') for p in profs if not p.startswith('Skill:')]
    tools += [o['desc'] for o in b.get('proficiency_choices', []) if o.get('desc')]
    feat = b.get('feat', {})
    ft = f'<a data-go="feats/{feat.get("index")}">{esc(feat.get("name", ""))}</a>' + (f' ({esc(feat["note"])})' if feat.get('note') else '')
    body = stats([('Ability Scores', esc(', '.join(ABIL[a['index']] for a in b.get('ability_scores', [])))), ('Feat', ft),
                  ('Skill Proficiencies', esc(' and '.join(skills))), ('Tool Proficiency', esc(', '.join(tools))),
                  ('Equipment', esc(' '.join(o.get('desc', '') for o in b.get('equipment_options', []))))])
    backgrounds.append(entry(b['index'], b['name'], 'Backgrounds', 'Background · ' + ', '.join(skills), body))

# ---------- Feats ----------
FEAT_GROUP = {'origin': 'Origin Feats', 'general': 'General Feats', 'fighting-style': 'Fighting Style Feats', 'epic-boon': 'Epic Boon Feats'}
feats = []
for f in load('Feats'):
    pre = []
    p = f.get('prerequisites') or {}
    if isinstance(p, dict):
        if p.get('minimum_level'):
            pre.append(f'Level {p["minimum_level"]}+')
        for k, v in p.items():
            if k != 'minimum_level' and isinstance(v, (str, int)):
                pre.append(str(v))
            elif isinstance(v, dict) and v.get('name'):
                pre.append(v['name'])
    if f.get('prerequisite_options', {}).get('desc'):
        pre.append(f['prerequisite_options']['desc'])
    if f['type'] == 'fighting-style' and not pre:
        pre.append('Fighting Style Feature')
    g = FEAT_GROUP.get(f['type'], 'Feats')
    body = ''
    if pre:
        body += f'<p class="muted"><em>Prerequisite: {esc(", ".join(pre))}</em></p>'
    body += md(f['description'])
    if f.get('repeatable'):
        body += '<p><strong><em>Repeatable.</em></strong> You can take this feat more than once.</p>'
    feats.append(entry(f['index'], f['name'], g, g[:-1] + (f' ({", ".join(pre)})' if pre else ''), link_conditions(body)))
feats.sort(key=lambda e: (list(FEAT_GROUP.values()).index(e['g']), e['n']))

# ---------- Rules text from the PDF ----------
with open(os.path.join(WORK, 'runs.json'), encoding='utf-8') as f:
    RUNS = json.load(f)

TERMINAL = tuple('.:!?”)')
RUNIN = re.compile(r"^((?:[A-Z0-9(][\w’'\-/()+,]*)(?:\s(?:[A-Z0-9(][\w’'\-/()+,]*|of|and|or|the|a|an|to|in|with|on|for|by|at|per|vs\.|from)){0,7}\.)\s(?=\S)")
LOWER_START = re.compile(r'^[a-z(“"]')


def join_lines(lines):
    out = ''
    for l in lines:
        l = l.strip()
        if not l:
            continue
        if not out:
            out = l
        elif re.search(r'[a-z]-$', out) and re.match(r'^[a-z]', l):
            out = out[:-1] + l
        elif out.endswith(('—', '–', '/')):
            out += l
        else:
            out += ' ' + l
    return out


def runin_html(p):
    m = RUNIN.match(p)
    if m and len(m.group(1)) < 70 and (len(m.group(1).split()) >= 3 or not re.match(r'^(A|An|The|If|You|It|This|In|On|When|For|At|As|See)\s', m.group(1))):
        return f'<strong><em>{esc(m.group(1))}</em></strong> {esc(p[m.end():])}'
    return esc(p)


def body_paragraphs(text):
    lines = [l for l in text.split('\n')]
    paras, cur = [], []
    for l in lines:
        s = l.strip()
        if not s:
            continue
        if cur:
            prev = cur[-1].strip()
            if prev.endswith(TERMINAL) and (len(prev) < 46 or RUNIN.match(s)):
                paras.append(cur)
                cur = []
        cur.append(s)
    if cur:
        paras.append(cur)
    return [join_lines(p) for p in paras]


class Doc:
    """Turns styled runs into entries split at a heading level."""

    def __init__(self):
        self.sections = []  # each: dict(name, tag, blocks=[(kind, data)])

    def new(self, name, tag=None):
        self.sections.append({'name': name, 'tag': tag, 'blocks': []})

    @property
    def blocks(self):
        if not self.sections:
            self.new('Introduction')
        return self.sections[-1]['blocks']

    def add_body(self, text, small=False):
        text = scrub(text)
        paras = body_paragraphs(text)
        if not paras:
            return
        # A paragraph interrupted by a table, sidebar or page break continues in lower case.
        if LOWER_START.match(paras[0]):
            for kind, data in reversed(self.blocks):
                if kind == 'p' and not data[-1].endswith(TERMINAL):
                    data[-1] = join_lines([data[-1], paras.pop(0)])
                    break
                if kind in ('h3', 'h4'):
                    break
        if paras:
            last = self.blocks[-1] if self.blocks else None
            if last and last[0] == 'p' and not small:
                last[1].extend(paras)
            else:
                self.blocks.append(('p' if not small else 'small', paras))


def is_footer(r):
    t = r['t'].strip()
    return (r['s'] == 11 and r['f'] == 'GillSans-SemiBold' and re.fullmatch(r'\d+', t)) or \
           (r['s'] == 11 and r['f'] == 'GillSans' and t.startswith('System Reference Document'))


def build_doc(p0, p1, entry_sizes=(18,), start=None, stop=None, chapter_name=None):
    runs = [r for r in RUNS if p0 <= r['p'] <= p1 and not is_footer(r)]
    if start:
        i = next(i for i, r in enumerate(runs) if r['t'].strip() == start and r['f'].startswith('GillSans-SemiBold'))
        runs = runs[i:]
    if stop:
        i = next((i for i, r in enumerate(runs) if r['t'].strip() == stop and r['f'].startswith('GillSans-SemiBold') and r['s'] >= 12), len(runs))
        runs = runs[:i]
    doc = Doc()
    i = 0
    side_title, table = None, None
    while i < len(runs):
        r = runs[i]
        f, s, t = r['f'], r['s'], r['t']
        semi = f == 'GillSans-SemiBold'
        if semi and s >= 12 and s != 26 or (semi and s == 26):
            parts = [x.strip() for x in t.split('\n') if x.strip()]
            # Two headings can arrive in one run; a wrapped heading has a one-word tail.
            if s in (12, 14) and len(parts) > 1 and all(len(x.split()) >= 2 for x in parts[1:]):
                for k, x in enumerate(parts):
                    runs.insert(i + 1 + k, dict(r, t=x))
                i += 1
                continue
            name = re.sub(r'\s+', ' ', t).strip()
            if s == 26:
                if chapter_name is None:
                    pass
                i += 1
                continue
            if s in entry_sizes:
                tag = None
                m = re.match(r'^(.*?)\s*\[(.+?)\]$', name)
                if m:
                    name, tag = m.group(1), m.group(2)
                doc.new(name, tag)
            else:
                doc.blocks.append(('h3' if s >= 14 else 'h4', name))
            i += 1
            continue
        if semi and s == 10.5:
            doc.blocks.append(('table', {'title': t.strip(), 'head': '', 'rows': []}))
            i += 1
            continue
        if (semi and s in (9.3, 9.5)) or (f in ('GillSans', 'GillSans-Italic') and s == 9.5):
            tb = doc.blocks[-1] if doc.blocks and doc.blocks[-1][0] == 'table' else None
            if not tb:
                tb = ('table', {'title': '', 'head': '', 'rows': []})
                doc.blocks.append(tb)
            d = tb[1]
            if semi:
                if d['rows']:
                    d['rows'].append(('h', t.strip()))
                else:
                    d['head'] = (d['head'] + ' ' + t.strip()).strip()
            elif f == 'GillSans-Italic':
                txt = t.strip()
                if len(txt) <= 3 and d['rows'] and d['rows'][-1][0] == 'r':
                    d['rows'][-1] = ('r', d['rows'][-1][1] + txt)
                else:
                    d['rows'].append(('sub', txt))
            else:
                for ln in t.split('\n'):
                    ln = ln.strip()
                    if not ln:
                        continue
                    if d['rows'] and d['rows'][-1][0] == 'r' and (LOWER_START.match(ln) or d['rows'][-1][1].endswith((',', '-', '—'))):
                        d['rows'][-1] = ('r', join_lines([d['rows'][-1][1], ln]))
                    else:
                        d['rows'].append(('r', ln))
            i += 1
            continue
        if f == 'Helvetica' and s in (11, 7.7):
            title = ''
            while i < len(runs) and runs[i]['f'] == 'Helvetica' and runs[i]['s'] in (11, 7.7):
                title += runs[i]['t']
                i += 1
            doc.blocks.append(('aside', {'title': re.sub(r'\s+', ' ', title).strip(), 'html': ''}))
            continue
        if f in ('GillSans', 'GillSans-BoldItalic', 'GillSans-Italic') and s == 9:
            ab = next((b for b in reversed(doc.blocks) if b[0] == 'aside'), None)
            if ab is None:
                ab = ('aside', {'title': '', 'html': ''})
                doc.blocks.append(ab)
            txt = scrub(t)
            if f == 'GillSans-BoldItalic':
                ab[1]['html'] += f'</p><p><strong><em>{esc(txt.strip())}</em></strong> '
            else:
                ps = body_paragraphs(txt)
                for k, p in enumerate(ps):
                    if k > 0 or not ab[1]['html'] or ab[1]['html'].endswith(('.', '?', '!', '”')):
                        ab[1]['html'] += '</p><p>' + esc(p)
                    else:
                        ab[1]['html'] += ' ' + esc(p) if not ab[1]['html'].endswith('</em></strong> ') else esc(p)
            i += 1
            continue
        if f.startswith('GillSans') and s == 10:
            # Lists and small formula lines.
            html_ = ''
            while i < len(runs) and runs[i]['f'].startswith('GillSans') and runs[i]['s'] == 10:
                rr = runs[i]
                txt = esc(scrub(rr['t'])).replace('•', '')
                html_ += f'<strong>{txt}</strong>' if rr['f'] == 'GillSans-SemiBold' else txt
                i += 1
            items = []
            for ln in html_.split('\n'):
                ln = ln.strip()
                if not ln:
                    continue
                if items and (LOWER_START.match(ln) or items[-1].endswith('</strong>')):
                    items[-1] += ' ' + ln
                else:
                    items.append(ln)
            doc.blocks.append(('list', items))
            continue
        if f == 'Helvetica' and s == 9.5:
            lines = [l.strip() for l in scrub(t).split('\n') if l.strip()]
            doc.blocks.append(('raw', ''.join(
                f'<p class="srd-kv">{("<strong>" + esc(l.split(":", 1)[0]) + ":</strong>" + esc(l.split(":", 1)[1])) if ":" in l[:24] else esc(l)}</p>' for l in lines)))
            i += 1
            continue
        if f == 'GillSans' and s in (8, 5.5, 4.7):
            doc.add_body(t, small=True)
            i += 1
            continue
        doc.add_body(t)
        i += 1
    return doc


VALUE = re.compile(r'^(?:[−+\-–]?\d[\d,./–\-]*%?|\(\d+d\d+(?:\s*[+−-]\s*\d+)?\)|\d*d\d+(?:\s*[+−-]\s*\d+)?|—|–|×\d+|[−+]\d+)$')
UNIT = re.compile(r'(\d) (lb\.|GP|SP|CP|EP|PP|ft\.|feet|miles?|hours?|minutes?|days?|XP)\b')


def split_row(txt):
    return UNIT.sub('\\1\u00a0\\2', txt).split(' ')


def peel_columns(rows, limit=6):
    """How many trailing value columns every row shares (numbers, dice, costs)."""
    if len(rows) < 2:
        return 1
    n = 0
    while n < limit:
        k = n + 1
        if all(len(r) > k and VALUE.match(r[-k].replace('\u00a0', ' ').split(' ')[0]) for r in rows):
            n = k
        else:
            break
    return n + 1


def row_cells(txt, ncol):
    toks = split_row(txt)
    if ncol == 2 and len(toks) >= 2 and not VALUE.match(toks[-1].split('\u00a0')[0]):
        first, rest = txt.split(' ', 1)
        return [first, rest]
    if ncol > 1 and len(toks) >= ncol:
        return [' '.join(toks[:len(toks) - ncol + 1]).replace('\u00a0', ' ')] + [t.replace('\u00a0', ' ') for t in toks[len(toks) - ncol + 1:]]
    return [txt] + [''] * (ncol - 1)


# This table's two columns interleave in the PDF text, so it is laid out by hand from the same words.
ABILITY_SCORES_ROWS = [
    ('r', '1 This is the lowest a score can normally go. If an effect reduces a score to 0, that effect explains what happens.'),
    ('r', '2–9 This represents a weak capability.'),
    ('r', '10–11 This represents the human average.'),
    ('r', '12–19 This represents a strong capability.'),
    ('r', '20 This is the highest an adventurer’s score can go unless a feature says otherwise.'),
    ('r', '21–29 This represents an extraordinary capability.'),
    ('r', '30 This is the highest a score can go.'),
]


# Multi-line cells that interleave in the PDF text, laid out by hand from the same words.
FIXED_TABLES = {
    ('Cover', 'Degree'): (['Degree', 'Benefit to Target', 'Offered By …'], [
        ['Half', '+2 bonus to AC and Dexterity saving throws', 'Another creature or an object that covers at least half of the target'],
        ['Three-Quarters', '+5 bonus to AC and Dexterity saving throws', 'An object that covers at least three-quarters of the target'],
        ['Total', 'Can’t be targeted directly', 'An object that covers the whole target'],
    ]),
}


def render_blocks(blocks):
    out, anchors = '', []
    for kind, data in blocks:
        if kind == 'p':
            step, in_ul = 0, False
            for p in data:
                if p.startswith('•'):
                    if not in_ul:
                        out += '<ul>'
                        in_ul = True
                    out += f'<li>{runin_html(p.lstrip("• ").strip())}</li>'
                    continue
                if in_ul:
                    out += '</ul>'
                    in_ul = False
                m = re.match(r'^(\d+): (.*)$', p)
                if m:
                    # The PDF's list numbers sometimes continue from an earlier list.
                    step += 1
                    out += f'<p class="srd-step"><span class="n">{step}</span> {runin_html(m.group(2))}</p>'
                else:
                    out += f'<p>{runin_html(p)}</p>'
            if in_ul:
                out += '</ul>'
        elif kind == 'small':
            out += ''.join(f'<p class="srd-note">{esc(p)}</p>' for p in data)
        elif kind in ('h3', 'h4'):
            aid = 'h-' + slug(data)
            n = 2
            while any(a[0] == aid for a in anchors):
                aid = f'h-{slug(data)}-{n}'
                n += 1
            out += f'<{kind} id="{aid}">{esc(data)}</{kind}>'
            anchors.append([aid, data])
        elif kind == 'list':
            out += '<ul>' + ''.join(f'<li>{x}</li>' for x in data) + '</ul>'
        elif kind == 'raw':
            out += data
        elif kind == 'aside':
            h = data['html']
            h = re.sub(r'^</p>', '', h)
            h = (h if h.startswith('<p>') else '<p>' + h) + '</p>'
            h = h.replace('<p></p>', '')
            out += '<aside class="srd-side">' + (f'<div class="srd-side-t">{esc(data["title"])}</div>' if data['title'] else '') + h + '</aside>'
        elif kind == 'table':
            head = data['head']
            fixed = FIXED_TABLES.get((data['title'], head.split(' ')[0]))
            if fixed:
                hc, rows_ = fixed
                out += '<div class="srd-tw">' + (f'<div class="srd-tt">{esc(data["title"])}</div>' if data['title'] else '') + '<table class="srd-t"><thead><tr>' + \
                       ''.join(f'<th>{esc(c)}</th>' for c in hc) + '</tr></thead><tbody>' + \
                       ''.join('<tr>' + ''.join(f'<td>{esc(c)}</td>' for c in r) + '</tr>' for r in rows_) + '</tbody></table></div>'
                continue
            if data['title'] == 'Ability Scores' and head == 'Score Meaning':
                data = dict(data, rows=ABILITY_SCORES_ROWS)
            if any(k == 'h' and t == head for k, t in data['rows']):
                # Two copies of the table side by side: drop the second header and sort by the first number.
                rows_ = [(k, t) for k, t in data['rows'] if not (k == 'h' and t == head)]
                lead = lambda t: re.match(r'[−\-]?\d+', t.replace('−', '-'))
                if all(k == 'r' and lead(t) for k, t in rows_):
                    rows_.sort(key=lambda kt: int(lead(kt[1]).group(0)))
                data = dict(data, rows=rows_)
            body_rows = [split_row(txt) for k, txt in data['rows'] if k == 'r']
            ncol = peel_columns(body_rows)
            hw = head.split(' ')
            if ncol > 1:
                hcells = hw[:len(hw) - ncol + 1] and [' '.join(hw[:len(hw) - ncol + 1])] + hw[len(hw) - ncol + 1:] if len(hw) >= ncol else [head]
                if len(hcells) != ncol:
                    hcells = [head]
            elif len(hw) == 2:
                ncol, hcells = 2, hw
                data = dict(data, rows=[(k, t) for k, t in data['rows'] if not (k == 'h' and t == head)])
                keyed = [k == 'r' and VALUE.match(txt.split(' ')[0]) for k, txt in data['rows']]
                if sum(1 for x in keyed if x) > 0.3 * max(1, len(body_rows)):
                    # Rows start with a number; other lines continue the row above.
                    merged = []
                    for (k, txt), key in zip(data['rows'], keyed):
                        if k == 'r' and not key and merged and merged[-1][0] == 'r':
                            merged[-1] = ('r', merged[-1][1] + ' ' + txt)
                        else:
                            merged.append((k, txt))
                    if all(k == 'r' for k, _ in merged):
                        num = lambda t: float(re.match(r'[−\-]?\d+', t.replace('−', '-')).group(0)) if re.match(r'[−\-]?\d+', t.replace('−', '-')) else 0
                        merged.sort(key=lambda kt: num(kt[1]))
                    data = dict(data, rows=merged)
            else:
                hcells = [head] if head else []
            rows = ''
            for k, txt in data['rows']:
                if k in ('sub', 'h'):
                    if k == 'h' and txt == head:
                        continue  # a side-by-side copy of the header
                    rows += f'<tr class="sub"><td colspan="{ncol}">{esc(txt)}</td></tr>'
                else:
                    cells = row_cells(txt, ncol)
                    rows += '<tr>' + ''.join(f'<td>{esc(c)}</td>' for c in cells) + '</tr>'
            if len(hcells) == 1 and ncol > 1:
                hcells = [head] + [''] * (ncol - 1) if False else hcells
            out += '<div class="srd-tw">' + (f'<div class="srd-tt">{esc(data["title"])}</div>' if data['title'] else '') + \
                   '<table class="srd-t' + (' one' if ncol < 2 else '') + '">' + \
                   (('<thead><tr>' + (''.join(f'<th>{esc(c)}</th>' for c in hcells) if len(hcells) == ncol else f'<th colspan="{ncol}">{esc(head)}</th>') + '</tr></thead>') if head else '') + \
                   f'<tbody>{rows}</tbody></table></div>'
    return out, anchors


def doc_entries(doc, group, chapter, intro_name=None, skip_tags=(), sub_fn=None):
    res = []
    for sec in doc.sections:
        if sec['tag'] in skip_tags:
            continue
        h, anchors = render_blocks(sec['blocks'])
        if not plain(h):
            continue
        name = sec['name'] if sec['name'] != 'Introduction' else (intro_name or chapter)
        sub = sub_fn(sec) if sub_fn else chapter
        res.append(entry(slug(name), name, group, sub, link_conditions(h, skip=name), a=anchors, t=sec['tag']))
    return res


rules = []
CHAPTERS = [
    ('Playing the Game', 5, 18, {}),
    ('Character Creation', 19, 27, {}),
    ('Equipment', 89, 103, {}),
    ('Spellcasting', 104, 107, {'stop': 'Spell Descriptions'}),
    ('Gameplay Toolbox', 192, 203, {}),
    ('Magic Items', 204, 209, {'stop': 'Magic Items A–Z'}),
    ('Monsters', 254, 258, {'stop': 'Monsters A–Z'}),
]
for name, a, b, kw in CHAPTERS:
    doc = build_doc(a, b, **kw)
    rules += doc_entries(doc, name, name, intro_name=f'{name}: Overview')

for name, a, b, start, stop in [('Metamagic Options', 66, 67, 'Metamagic Options', 'Sorcerer Spell List'),
                                ('Eldritch Invocation Options', 72, 74, 'Eldritch Invocation Options', 'Warlock Spell List')]:
    doc = build_doc(a, b, entry_sizes=(14, 18), start=start, stop=stop)
    for sec in doc.sections:
        h, anchors = render_blocks(sec['blocks'])
        # Each option is a 12-pt heading inside; index them as anchors for search.
        classes.append(entry(slug(name), name, 'Class Options', 'Sorcerer options' if 'Meta' in name else 'Warlock options',
                             link_conditions(h), a=anchors))
        break

glossary_doc = build_doc(176, 191, entry_sizes=(18, 12))
glossary = doc_entries(glossary_doc, 'Rules Glossary', 'Rules Glossary', skip_tags=('Condition',),
                       sub_fn=lambda sec: (sec['tag'] or 'Rule') if sec['name'] != 'Glossary Conventions' else 'Rules Glossary')
for g in glossary:
    g['g'] = g['n'][0].upper() if g['n'] not in ('Glossary Conventions',) else 'About'
glossary.sort(key=lambda e: ('' if e['g'] == 'About' else e['g'], e['n']))

write('rules', rules)
write('glossary', glossary)
write('classes', classes)
write('species', species)
write('backgrounds', backgrounds)
write('feats', feats)
