"""build.py [--list] [names...] - builds the Blender models. Run through `npm run models` (see README.md)."""
import sys, os, importlib, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
want = [a for a in sys.argv[1:] if not a.startswith('-')]
for name in ('home', 'food', 'town', 'office', 'critters', 'handy'):
    mod = importlib.import_module(name)
    for f in mod.MODELS:
        if '--list' in sys.argv: print('NAME', f.__name__); continue
        if want and f.__name__ not in want: continue
        try: kit.start(f.__name__); f()
        except Exception: print('FAILED', f.__name__); traceback.print_exc()
