# How the townsfolk are made

`public/models/people/*.glb` is generated: one entry in `people.json` = one person. Change the entry and rebuild.

```bash
npm run people -- deepa walt
npm run icons -- deepa walt
```

The first line builds the bodies (about 10 seconds each), the second photographs their faces for the phone (dev server on
5173 needed). Without names, `npm run people` rebuilds everybody. It needs Node, `curl`, and a Python with
`numpy`, `Pillow` and `fonttools`.

| File | What it does |
|---|---|
| `people.json` | who they are: body (`sex`, `age`, `weight`, features; 0–1), `tall` in metres, skin, outfit and colours, shirt text, shoes, hair, hat, glasses, beard, mood |
| `human.py` | reads the MakeHuman body and shapes it |
| `rig.py` | puts the player's skeleton inside: same bones, same axes, so everybody can borrow the player's movements |
| `person.py` | assembles body, clothes, hair and accessories, and leaves out the skin nobody sees |
| `face.py`, `wear.py` | paint faces, prints, stripes, plaids, name tags; model hats, scarves, vests |
| `post.mjs` | packs the result: about 9,000 triangles (most of them in the face), small vertices, WebP |
| `clips.mjs` | takes the movements out of the player's file into `clips.glb`, which all of them share |

**Somebody new**: add an entry here, build it, then add the person in the Social Editor with the model
`/models/people/<id>.glb`. Put them into a place in the Map Editor ("Public place" → crowd), or leave a place's list empty
to let everybody in.

Bodies, clothes and hair are CC0; who made them is in [CREDITS.md](../../../CREDITS.md).
