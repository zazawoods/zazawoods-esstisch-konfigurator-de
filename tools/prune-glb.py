#!/usr/bin/env python3
"""Entfernt aus den Form-GLBs alle Beine, die der Konfigurator nirgends anbietet.
Die übrigen Meshes bleiben Byte für Byte gleich (keine Neukompression).
Aufruf: python3 tools/prune-glb.py <Audit-JSON mit allen legObjects> <Ordner>
Round.glb bleibt unverändert: klein, und die Start-Auswahl hängt dort an der Reihenfolge.
Behalten wird, was ZW_LEG_MODEL_MAP in app.js benutzt, dazu die Tischplatten."""
import json, re, struct, sys, os
root = os.path.join(os.path.dirname(__file__), '..')
app = open(os.path.join(root, 'configurator/js/app.js'), encoding='utf8').read()
block = app[app.index('const ZW_LEG_MODEL_MAP'):app.index('const EXTERNAL_LEG_FILES')]
keep = {(n, w == 'true') for n, w in re.findall(r"\{ name: '([^']+)',\s*isWood: (true|false)\s*\}", block)}
keep |= {(n, not w) for n, w in keep if n in ('Lara', 'Konische Spider')}  # werden im Code Holz <-> Metall geklont
audit = json.load(open(sys.argv[1])); folder = sys.argv[2]
FILES = {'rectangle': 'rectangle.glb', 'oval': 'Oval.glb', 'danish-oval': 'DanishOval.glb',
         'organic': 'Organic.glb', 'bootsform': 'Bootsform.glb', 'halfrond': 'Halfrond.glb'}
clean = lambda s: re.sub(r'[\[\].:/]', '', re.sub(r'\s', '_', s))
for shape, name in FILES.items():
    drop = set()
    for e in audit[shape]['all']:
        raw, rest = e.split(' > '); disp, wood = rest[:-2], rest[-1] == 'W'
        if not raw.startswith('__external__') and (disp, wood) not in keep: drop.add(raw)
    p = os.path.join(folder, name); b = open(p, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); binary = b[20 + n + 8:]
    nodes = j['nodes']
    def names(i):
        out = [nodes[i].get('name', '')]
        if 'mesh' in nodes[i]: out.append(j['meshes'][nodes[i]['mesh']].get('name', ''))
        for c in nodes[i].get('children', []): out += names(c)
        return [clean(x) for x in out]
    scene = j['scenes'][j.get('scene', 0)]
    # Wurzel kann ein gemeinsamer Elternknoten sein: eine Ebene, in der die Beine liegen
    gone = [i for i in scene['nodes'] if any(x in drop for x in names(i))]
    scene['nodes'] = [i for i in scene['nodes'] if i not in gone]
    # Verweise neu nummerieren
    order = []
    def walk(i):
        order.append(i)
        for c in nodes[i].get('children', []): walk(c)
    for i in scene['nodes']: walk(i)
    mi = {o: k for k, o in enumerate(order)}
    j['nodes'] = [dict(nodes[o], **({'children': [mi[c] for c in nodes[o]['children']]} if 'children' in nodes[o] else {})) for o in order]
    scene['nodes'] = [mi[i] for i in scene['nodes']]
    um = sorted({x['mesh'] for x in j['nodes'] if 'mesh' in x}); mm = {o: k for k, o in enumerate(um)}
    for x in j['nodes']:
        if 'mesh' in x: x['mesh'] = mm[x['mesh']]
    j['meshes'] = [j['meshes'][o] for o in um]
    prims = [p2 for m in j['meshes'] for p2 in m['primitives']]
    ua = sorted({a for q in prims for a in [*q['attributes'].values(), *([q['indices']] if 'indices' in q else [])]}); am = {o: k for k, o in enumerate(ua)}
    for q in prims:
        q['attributes'] = {k: am[v] for k, v in q['attributes'].items()}
        if 'indices' in q: q['indices'] = am[q['indices']]
    j['accessors'] = [j['accessors'][o] for o in ua]
    assert not j.get('animations') and not j.get('skins') and not j.get('images')
    refs = [q['extensions']['KHR_draco_mesh_compression'] for q in prims if 'KHR_draco_mesh_compression' in q.get('extensions', {})] + [a for a in j['accessors'] if 'bufferView' in a]
    ub = sorted({r['bufferView'] for r in refs}); bm = {o: k for k, o in enumerate(ub)}
    blob = bytearray(); views = []
    for o in ub:
        v = dict(j['bufferViews'][o]); s = v.get('byteOffset', 0)
        while len(blob) % 4: blob.append(0)
        v['byteOffset'] = len(blob); blob += binary[s:s + v['byteLength']]; views.append(v)
    for r in refs: r['bufferView'] = bm[r['bufferView']]
    while len(blob) % 4: blob.append(0)
    j['bufferViews'] = views; j['buffers'] = [{'byteLength': len(blob)}]
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); js += b' ' * (-len(js) % 4)
    out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob
    open(p, 'wb').write(out)
    print(f'{name}: {len(b)//1024} -> {len(out)//1024} KB, {len(gone)} von {len(gone)+len(scene["nodes"])} Teilen entfernt')
