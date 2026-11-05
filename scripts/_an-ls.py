"""分析横屏页截图：定位底部股票列表文字带，并与顶部信息条文字对比锐度。"""
import sys
import numpy as np
from PIL import Image

path = sys.argv[1] if len(sys.argv) > 1 else '.tmp-ls-cur.png'
im = Image.open(path).convert('L')
a = np.array(im).astype(float)
print('image', a.shape)

H, W = a.shape


def lapvar(box):
    x0, y0, x1, y1 = box
    g = a[y0:y1, x0:x1]
    if g.shape[0] < 6 or g.shape[1] < 6:
        return None
    k = (g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4 * g[1:-1, 1:-1])
    return round(float((k * k).mean()), 1)


def bands(box, axis='row', thr=140):
    """在指定条带内找文字行带"""
    x0, y0, x1, y1 = box
    g = a[y0:y1, x0:x1]
    prof = (g < thr).sum(axis=1) if axis == 'row' else (g < thr).sum(axis=0)
    out = []
    st = None
    for i, v in enumerate(prof):
        if v > 0 and st is None:
            st = i
        elif v == 0 and st is not None:
            out.append((st, i))
            st = None
    if st is not None:
        out.append((st, len(prof)))
    return out


# 左侧竖条 = 底部股票列表（旋转后）；右侧竖条 = 顶部信息条
left = (0, 0, 150, H)
right = (W - 150, 0, W, H)

print('\n=== 左侧条（底部股票列表）行带 ===')
lb = bands(left)
for (s, e) in lb[:30]:
    box = (0, s, 150, e)
    print(f'  y={s:5d}-{e:<5d} h={e-s:<4d} lapvar={lapvar(box)}')

print('\n=== 右侧条（顶部信息条）行带 ===')
rb = bands(right)
for (s, e) in rb[:30]:
    box = (W - 150, s, W, e)
    print(f'  y={s:5d}-{e:<5d} h={e-s:<4d} lapvar={lapvar(box)}')
