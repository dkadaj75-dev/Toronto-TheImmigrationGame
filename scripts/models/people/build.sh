#!/bin/bash
# npm run people [-- id …] — rebuilds the townsfolk in public/models/people from people.json. See README.md here.
# JOBS = Python processes side by side (default 4), PYTHON = a Python with numpy, Pillow and fonttools.
set -e
cd "$(dirname "$0")/../../.."
here=scripts/models; cache=${CONDO_CACHE:-$PWD/$here/.cache}; py=${PYTHON:-python3}; jobs=${JOBS:-4}; data=ara3d-data-1.4.0
export CONDO_CACHE=$cache CONDO_FONTS=$cache/fonts CONDO_HUMANS=${CONDO_HUMANS:-$cache/humans/package/assets} CONDO_OUT=$cache/people
[ -d $here/node_modules ] || (cd $here && npm install --silent)
[ -d "$CONDO_FONTS" ] || PYTHON=$py node $here/prepare.mjs
if [ ! -d "$CONDO_HUMANS" ]; then # MakeHuman's body, clothes and hair (CC0), repacked. Data only: nothing in there is run.
  mkdir -p "$cache/humans"
  curl -sSf --retry 3 -o "$cache/humans/data.tgz" "https://registry.npmjs.org/ara3d-data/-/$data.tgz"
  tar xzf "$cache/humans/data.tgz" -C "$cache/humans" package/assets
fi
mkdir -p "$CONDO_OUT"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($("$py" -c "import json;print(*(p['id'] for p in json.load(open('$here/people/people.json'))['people']))"))
for ((j = 0; j < jobs; j++)); do
  part=(); for ((i = j; i < ${#names[@]}; i += jobs)); do part+=("${names[i]}"); done
  [ ${#part[@]} -eq 0 ] || "$py" $here/people/build.py "${part[@]}" &
done; wait
files=(); for name in "${names[@]}"; do files+=("$CONDO_OUT/$name.glb"); done
node $here/people/post.mjs "${files[@]}" --out=public/models/people
[ -f public/models/people/clips.glb ] || node $here/people/clips.mjs public/models/Natalia.glb public/models/people/clips.glb
