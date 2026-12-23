import cv2
for a,b in(('floor','floor'),('ceil','ceiling')):cv2.imwrite(f'../site/assets/rock-{b}-normal-4k.webp',cv2.imread(f'../work/out/{a}_normal.ppm'),[64,66])
