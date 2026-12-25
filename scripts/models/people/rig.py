"""rig.py — hangs a MakeHuman body on the game's skeleton, so everybody moves with the same clips.

The clips turn bones; how far a bone is turned only makes sense from the rest pose they were recorded
in. So every bone keeps the axes it has in the reference character, turned by exactly the difference
between that rest pose (arms out) and the way the MakeHuman body stands (arms hanging, knees apart).
"""
import json, struct
import numpy as np

def read_glb(path):
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]

def matrix(node):
    m = np.eye(4); x, y, z, w = node.get('rotation', (0, 0, 0, 1)); s = node.get('scale', (1, 1, 1))
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(s)
    m[:3, 3] = node.get('translation', (0, 0, 0)); return m

def quaternion(r):
    w = np.sqrt(max(0, 1 + r[0, 0] + r[1, 1] + r[2, 2])) / 2; x = np.sqrt(max(0, 1 + r[0, 0] - r[1, 1] - r[2, 2])) / 2
    y = np.sqrt(max(0, 1 - r[0, 0] + r[1, 1] - r[2, 2])) / 2; z = np.sqrt(max(0, 1 - r[0, 0] - r[1, 1] + r[2, 2])) / 2
    k = int(np.argmax([w, x, y, z]))
    if k == 0: q = ((r[2, 1] - r[1, 2]) / (4 * w), (r[0, 2] - r[2, 0]) / (4 * w), (r[1, 0] - r[0, 1]) / (4 * w), w)
    elif k == 1: q = (x, (r[0, 1] + r[1, 0]) / (4 * x), (r[0, 2] + r[2, 0]) / (4 * x), (r[2, 1] - r[1, 2]) / (4 * x))
    elif k == 2: q = ((r[0, 1] + r[1, 0]) / (4 * y), y, (r[1, 2] + r[2, 1]) / (4 * y), (r[0, 2] - r[2, 0]) / (4 * y))
    else: q = ((r[0, 2] + r[2, 0]) / (4 * z), (r[1, 2] + r[2, 1]) / (4 * z), z, (r[1, 0] - r[0, 1]) / (4 * z))
    q = np.array(q); return q / np.linalg.norm(q)

def turn_between(a, b):
    """Shortest rotation taking direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c) if c > -.9999 else -np.eye(3)

SIDES = (('Left', 'L'), ('Right', 'R')); FINGERS = (('Thumb', 1), ('Index', 2), ('Middle', 3), ('Ring', 4), ('Pinky', 5))
# game bone → MakeHuman joint it turns around
JOINTS = {'Hips': ('upperleg01.L', 'upperleg01.R'), 'Spine': 'spine05', 'Spine1': 'spine03', 'Spine2': 'spine02', 'Neck': ('neck01', 'neck01', 'spine01'), 'Head': 'neck02', 'HeadTop_End': 'head>'}  # the reference's head turns low, at the height of the lips
AIM = {}  # game bone → the bone it points at
OWNERS = {'root': 'Hips', 'pelvis.L': 'Hips', 'pelvis.R': 'Hips', 'spine05': 'Hips', 'spine04': 'Spine', 'spine03': 'Spine1', 'spine02': 'Spine2', 'spine01': 'Spine2',
          'breast.L': 'Spine2', 'breast.R': 'Spine2', 'neck01': 'Neck', 'neck02': 'Neck'}
for S, s in SIDES:
    for g, m in (('Shoulder', 'clavicle'), ('Arm', 'upperarm01'), ('ForeArm', 'lowerarm01'), ('Hand', 'wrist'), ('UpLeg', 'upperleg01'), ('Leg', 'lowerleg01'), ('Foot', 'foot'), ('ToeBase', 'toe2-1'), ('Toe_End', 'toe2-3')):
        JOINTS[S + g] = f'{m}.{s}' + ('>' if g == 'Toe_End' else '')
    AIM.update({S + 'Shoulder': S + 'Arm', S + 'Arm': S + 'ForeArm', S + 'ForeArm': S + 'Hand', S + 'Hand': S + 'HandMiddle1', S + 'UpLeg': S + 'Leg', S + 'Leg': S + 'Foot'})
    for f, k in FINGERS:
        for i in (1, 2, 3): JOINTS[f'{S}Hand{f}{i}'] = f'finger{k}-{i}.{s}'; OWNERS[f'finger{k}-{i}.{s}'] = f'{S}Hand{f}{i}'
        JOINTS[f'{S}Hand{f}4'] = f'finger{k}-3.{s}>'
        for i in (1, 2, 3): AIM[f'{S}Hand{f}{i}'] = f'{S}Hand{f}{i + 1}'
    for m, g in (('clavicle', 'Shoulder'), ('shoulder01', 'Shoulder'), ('upperarm01', 'Arm'), ('upperarm02', 'Arm'), ('lowerarm01', 'ForeArm'), ('lowerarm02', 'ForeArm'), ('wrist', 'Hand'),
                 *((f'metacarpal{i}', 'Hand') for i in (1, 2, 3, 4)), ('upperleg01', 'UpLeg'), ('upperleg02', 'UpLeg'), ('lowerleg01', 'Leg'), ('lowerleg02', 'Leg'), ('foot', 'Foot')):
        OWNERS[f'{m}.{s}'] = S + g
    for t in range(1, 6):
        for i in (1, 2, 3): OWNERS[f'toe{t}-{i}.{s}'] = S + 'ToeBase'

class Skeleton:
    """The reference character's bones, and the same bones placed in a person."""
    def __init__(self, reference):
        g, _ = read_glb(reference); nodes = g['nodes']; parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
        joints = g['skins'][0]['joints']; self.prefix = nodes[joints[0]]['name'].split('Hips')[0]
        def world(i):
            m = matrix(nodes[i])
            while i in parent: i = parent[i]; m = matrix(nodes[i]) @ m
            return m
        short = lambda i: nodes[i]['name'].removeprefix(self.prefix)
        self.names = [short(i) for i in joints if short(i) in JOINTS or short(i) == 'Hips']
        self.parent = {short(i): (short(parent[i]) if parent.get(i) in joints else None) for i in joints}
        rest = {short(i): world(i) for i in joints}
        self.rest = {n: rest[n][:3, 3] for n in self.names}
        self.axes = {n: rest[n][:3, :3] / np.linalg.norm(rest[n][:3, :3], axis=0) for n in self.names}
        holder = next(i for i, n in enumerate(nodes) if joints[0] in n.get('children', [])); self.holder = {k: nodes[holder][k] for k in ('rotation', 'scale') if k in nodes[holder]}
        self.holder_matrix = matrix(self.holder)

    def place(self, lib, v):
        """Bones of the body `v` (MakeHuman units): name → 4×4 matrix in metres, and the hip height."""
        J = lib.meta['joints']; bone = {b['name']: b for b in lib.meta['bones']}
        def joint(key):
            if isinstance(key, tuple): return np.mean([joint(k) for k in key], 0)
            end = 'tail' if key.endswith('>') else 'head'; return v[J[bone[key.rstrip('>')][end]]].mean(0) * .1
        at = {n: joint(JOINTS[n]) for n in self.names}
        # The hip joint of the clips sits a little above the legs, on the centre line.
        legs = (self.rest['LeftUpLeg'] + self.rest['RightUpLeg']) / 2; ratio = (at['Hips'][1]) / legs[1]
        at['Hips'] = at['Hips'] + (self.rest['Hips'] - legs) * ratio
        out = {}
        for n in self.names:
            r = np.eye(3)
            if n in AIM and AIM[n] in at: r = turn_between(self.rest[AIM[n]] - self.rest[n], at[AIM[n]] - at[n])
            elif n.endswith('Foot') or n.endswith('ToeBase'): # soles stay flat: only the heading differs
                toe = n.replace('ToeBase', 'Foot'); a = self.rest[toe.replace('Foot', 'ToeBase')] - self.rest[toe]; b = at[toe.replace('Foot', 'ToeBase')] - at[toe]
                a[1] = b[1] = 0; r = turn_between(a, b)
            elif n[-1] == '4' and n[:-1] + '3' in at: r = turn_between(self.rest[n] - self.rest[n[:-1] + '3'], at[n] - at[n[:-1] + '3'])
            m = np.eye(4); m[:3, :3] = r @ self.axes[n]; m[:3, 3] = at[n]; out[n] = m
        return out

    def owners(self, lib):
        """MakeHuman bone index → game bone index (what is not listed, all in the face, is the head)."""
        index = {n: i for i, n in enumerate(self.names)}
        return np.array([index[OWNERS.get(b, 'Head')] for b in lib.bones])
