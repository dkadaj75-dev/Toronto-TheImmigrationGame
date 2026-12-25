"""glb.py — writes a skinned person to a .glb file."""
import json, struct
import numpy as np
from rig import quaternion

def write(path, parts, materials, skeleton, bones, images, name, extras):
    """parts: [{name, v, n, uv, color, j, w, f, material}] in metres; images: [(mime, bytes)]."""
    chunks, views, accessors = [], [], []; size = 0
    def view(data, target=None):
        nonlocal size
        pad = -len(data) % 4; views.append({'buffer': 0, 'byteOffset': size, 'byteLength': len(data), **({'target': target} if target else {})}); chunks.append(data + b'\0' * pad); size += len(data) + pad; return len(views) - 1
    def accessor(a, kind, component, target=None, minmax=False, normalized=False):
        a = np.ascontiguousarray(a); accessors.append({'bufferView': view(a.tobytes(), target), 'componentType': component, 'count': len(a), 'type': kind, **({'normalized': True} if normalized else {}),
            **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if minmax else {})}); return len(accessors) - 1
    names = skeleton.names; index = {n: i for i, n in enumerate(names)}; nodes = [{'name': name, **skeleton.holder, 'children': [1]}]
    top = np.linalg.inv(skeleton.holder_matrix)
    for n in names:
        p = skeleton.parent[n]; local = (np.linalg.inv(world(bones, p, skeleton)) if p in index else top) @ world(bones, n, skeleton)
        scale = np.linalg.norm(local[:3, :3], axis=0); children = [index[c] + 1 for c in names if skeleton.parent[c] == n]
        nodes.append({'name': skeleton.prefix + n, 'translation': np.round(local[:3, 3], 6).tolist(), 'rotation': quaternion(local[:3, :3] / scale).tolist(), **({'children': children} if children else {})})
    ibm = np.stack([np.linalg.inv(world(bones, n, skeleton)).T for n in names]).astype('<f4')
    skin = {'joints': [index[n] + 1 for n in names], 'skeleton': 1, 'inverseBindMatrices': accessor(ibm.reshape(-1, 16), 'MAT4', 5126)}
    meshes = []
    for part in parts:
        at = {'POSITION': accessor(part['v'].astype('<f4'), 'VEC3', 5126, 34962, True), 'NORMAL': accessor(part['n'].astype('<f4'), 'VEC3', 5126, 34962),
              'TEXCOORD_0': accessor(part['uv'].astype('<f4'), 'VEC2', 5126, 34962), 'JOINTS_0': accessor(part['j'].astype('u1'), 'VEC4', 5121, 34962), 'WEIGHTS_0': accessor(part['w'].astype('<f4'), 'VEC4', 5126, 34962)}
        if part.get('color') is not None: at['COLOR_0'] = accessor(np.concatenate([np.repeat(part['color'][:, None], 3, 1), np.ones((len(part['color']), 1))], 1).astype('<f4'), 'VEC4', 5126, 34962)
        meshes.append({'name': part['name'], 'primitives': [{'attributes': at, 'indices': accessor(part['f'].astype('<u4').reshape(-1), 'SCALAR', 5125, 34963), 'material': part['material']}]})
        nodes.append({'name': part['name'], 'mesh': len(meshes) - 1, 'skin': 0})
    first = len(names) + 1
    gltf = {'asset': {'version': '2.0', 'generator': 'condo-life people'}, 'scene': 0, 'scenes': [{'name': name, 'nodes': [0, *range(first, first + len(parts))], 'extras': extras}], 'nodes': nodes, 'skins': [skin], 'meshes': meshes,
            'materials': materials, 'textures': [{'source': i, 'sampler': 0} for i in range(len(images))], 'samplers': [{'wrapS': 33071, 'wrapT': 33071, 'magFilter': 9729, 'minFilter': 9987}],
            'images': [{'mimeType': mime, 'bufferView': view(data)} for mime, data in images], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': size}]}
    text = json.dumps(gltf, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4); body = b''.join(chunks)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(body), b'BIN\0') + body)

def world(bones, name, skeleton):
    """Bone matrix as the clips expect it: below a holder scaled to centimetres."""
    m = bones[name].copy(); m[:3, :3] = m[:3, :3] * np.linalg.norm(skeleton.holder_matrix[:3, 0]); return m
