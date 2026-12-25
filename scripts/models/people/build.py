"""build.py [ids…] — people.json → one .glb per person (then `node scripts/models/people/post.mjs`)."""
import io, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import human, rig, glb
from person import Person

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.environ['CONDO_OUT']; ROOT = os.path.join(HERE, '../../..')
people = json.load(open(os.environ.get('CONDO_PEOPLE', os.path.join(HERE, 'people.json'))))['people']
wanted = sys.argv[1:] or [p['id'] for p in people]
lib = human.Library(); skeleton = rig.Skeleton(os.path.join(ROOT, 'public/models/Natalia.glb')); SIZE = int(os.environ.get('CONDO_SIZE', 768))
MATERIALS = [{'name': 'person', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .82}},
             {'name': 'person_hair', 'alphaMode': 'MASK', 'alphaCutoff': .42, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .7}}]
for spec in people:
    if spec['id'] not in wanted: continue
    t = time.time(); parts, sheet, bones = Person(lib, skeleton, spec).finish(SIZE, SIZE)
    data = io.BytesIO(); sheet.save(data, 'PNG'); os.makedirs(OUT, exist_ok=True)
    glb.write(os.path.join(OUT, spec['id'] + '.glb'), parts, MATERIALS, skeleton, bones, [('image/png', data.getvalue())], spec['id'], {'meters': True})
    print(f"{spec['id']}: {sum(len(p['f']) for p in parts)} triangles ({', '.join(p['name'] + ' ' + str(len(p['f'])) for p in parts)}), {time.time() - t:.1f} s", flush=True)
