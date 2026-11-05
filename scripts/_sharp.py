import sys
from PIL import Image
import math

def lap_var(gray):
    w, h = gray.size
    px = gray.load()
    tot = 0.0
    cnt = 0
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            v = (px[x-1,y] + px[x+1,y] + px[x,y-1] + px[x,y+1] - 4*px[x,y])
            tot += v * v
            cnt += 1
    return tot / max(1, cnt)

def region(path, box, label):
    im = Image.open(path).convert('L')
    g = im.crop(box)
    print(f"{label:28s} box={box} lapvar={lap_var(g):.1f}")

if __name__ == '__main__':
    path = sys.argv[1]
    for spec in sys.argv[2:]:
        label, box = spec.split('=')
        x,y,w,h = [int(v) for v in box.split(',')]
        region(path, (x,y,x+w,y+h), label)
