#!/usr/bin/env python3
"""v42.6 — 캐릭터 PNG의 닫힌 배경 흰색(다리 사이·쇼핑백 손잡이 안쪽)을 투명 처리.

사용: cd assets && python3 ../tools/fix-char-alpha.py char-muse.png char-weneed.png
(이미 처리한 파일에 다시 돌리면 씨앗이 투명 픽셀이라 건너뛴다. 원본은 backups/v42-6-char-orig/.)

- 완전 불투명·순백 픽셀의 연결 요소 중, 지정한 씨앗(seed)이 속한 요소만 지운다.
- 요소 경계의 흰색-검정 안티앨리어스 1px도 함께 지워 흰 테가 남지 않게 한다.
- 지운 픽셀의 RGB는 이웃 불투명 픽셀의 평균색으로 바꿔, 브라우저 리샘플링 때
  흰 후광(white halo)이 생기지 않게 한다.
"""
import sys
from collections import deque
import numpy as np
from PIL import Image

# 파일별로 지울 배경 흰색 씨앗 좌표(x, y)
TARGETS = {
    "char-muse.png": [(130, 340), (36, 232), (34, 140), (215, 102)],
    "char-weneed.png": [(100, 360), (17, 124), (129, 148)],
}


def components(white):
    h, w = white.shape
    lbl = np.zeros((h, w), np.int32)
    cur = 0
    comps = {}
    for y in range(h):
        for x in range(w):
            if white[y, x] and lbl[y, x] == 0:
                cur += 1
                q = deque([(y, x)])
                lbl[y, x] = cur
                pts = []
                while q:
                    cy, cx = q.popleft()
                    pts.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and white[ny, nx] and lbl[ny, nx] == 0:
                            lbl[ny, nx] = cur
                            q.append((ny, nx))
                comps[cur] = pts
    return lbl, comps


def grow(mask, a, steps=1):
    """경계 1px: 흰색과 검은 테두리 사이의 안티앨리어스 중 밝은 픽셀까지 확장."""
    rgb = a[:, :, :3].astype(int)
    al = a[:, :, 3]
    h, w = mask.shape
    m = mask.copy()
    for _ in range(steps):
        add = np.zeros_like(m)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            shifted = np.zeros_like(m)
            ys = slice(max(0, dy), h + min(0, dy))
            yd = slice(max(0, -dy), h + min(0, -dy))
            xs = slice(max(0, dx), w + min(0, dx))
            xd = slice(max(0, -dx), w + min(0, -dx))
            shifted[yd, xd] = m[ys, xs]
            add |= shifted
        light = (rgb.min(axis=2) >= 165) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 35) & (al >= 200)
        m = m | (add & light)
    return m


def repair(path):
    im = Image.open(path).convert("RGBA")
    a = np.array(im)
    rgb = a[:, :, :3].astype(int)
    al = a[:, :, 3]
    white = (rgb.min(axis=2) >= 200) & (al >= 200) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 16)
    lbl, comps = components(white)

    mask = np.zeros_like(white)
    for (sx, sy) in TARGETS[path]:
        cid = lbl[sy, sx]
        if cid == 0:
            raise SystemExit(f"seed ({sx},{sy}) is not on a white component in {path}")
        mask |= lbl == cid
        print(f"  {path}: seed ({sx},{sy}) -> comp {cid}, {len(comps[cid])}px")
    mask = grow(mask, a, steps=1)

    h, w = mask.shape
    # 지운 픽셀 주변(불투명·비마스크) 평균색으로 RGB 교체
    out = a.copy()
    ys, xs = np.where(mask)
    for y, x in zip(ys, xs):
        acc = np.zeros(3)
        n = 0
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and not mask[ny, nx] and a[ny, nx, 3] > 200:
                    acc += a[ny, nx, :3]
                    n += 1
        if n:
            out[y, x, :3] = (acc / n).astype(np.uint8)
        out[y, x, 3] = 0

    Image.fromarray(out).save(path, optimize=True)
    print(f"  {path}: cleared {int(mask.sum())}px -> saved")


if __name__ == "__main__":
    for p in sys.argv[1:] or TARGETS:
        print(p)
        repair(p)
