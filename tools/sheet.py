"""Contact sheet: python3 tools/sheet.py out.png cols width img..."""
import sys
from PIL import Image
o, c, w, *f = sys.argv[1:]; c = int(c); w = int(w); im = [Image.open(x).convert('RGB') for x in f]; im = [i.resize((w, i.height * w // i.width)) for i in im]; h = max(i.height for i in im)
s = Image.new('RGB', (c * w, h * -(-len(im) // c)))
for k, i in enumerate(im): s.paste(i, (k % c * w, k // c * h))
s.save(o)
