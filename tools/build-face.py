"""Builds the live face from his own clips: public/media/face-mouths.webp (mouth shapes) and public/face-track.json (where his face is, frame by frame).
Needs opencv-python-headless and numpy, plus talk.npy / idle.npy (478 MediaPipe face landmarks per frame) in the folder given as the first argument."""
import cv2, json, sys, numpy as np
D, PUB = sys.argv[1], sys.argv[2]
SHAPES = [4, 16, 20, 182, 62, 46, 50, 32, 36, 54, 56, 58, 40, 38, 28, 14]  # frames of jesus-talk.mp4
STILL = [33, 133, 362, 263, 168, 6, 197, 195, 5, 4, 98, 327, 159, 386]     # eyes and nose: they do not move with the lips
W, H, K = 168, 156, 1.5
def frames(n):
    c, o = cv2.VideoCapture(f'{PUB}/media/jesus-{n}.mp4'), []
    while True:
        ok, f = c.read()
        if not ok: return o
        o.append(f)
def fit(a, b):  # similarity a -> b: x' = p*x - q*y + tx, y' = q*x + p*y + ty
    A = np.zeros((len(a) * 2, 4)); A[0::2] = np.c_[a[:, 0], -a[:, 1], np.ones(len(a)), np.zeros(len(a))]; A[1::2] = np.c_[a[:, 1], a[:, 0], np.zeros(len(a)), np.ones(len(a))]
    return np.linalg.lstsq(A, b.reshape(-1), rcond=None)[0]
def smooth(x):
    k = np.array([1, 4, 6, 4, 1]) / 16; return np.stack([np.convolve(np.pad(x[:, i], 2, 'edge'), k, 'valid') for i in range(x.shape[1])], 1)
T, I = np.load(f'{D}/talk.npy'), np.load(f'{D}/idle.npy'); F = frames('talk')
mouth = T[4][[13, 14, 61, 291]].mean(0); org = mouth - [W / 2, H * .43]     # the patch, in the coordinates of frame 4
ref = T[4][STILL] - org
track = {n: smooth(np.array([fit(ref, L[STILL]) for L in X])) for n, X in (('talk', T), ('idle', I))}
yy, xx = np.mgrid[0:int(H * K), 0:int(W * K)]; u = (xx / K - W / 2) / (W * .47); v = (yy / K - H * .49) / (H * .47)
r = (np.abs(u) ** 2.4 + np.abs(v) ** 2.4) ** (1 / 2.4); mask = np.clip((1 - r) / .30, 0, 1); mask = mask * mask * (3 - 2 * mask); ring = (mask > .02) & (mask < .5)
sheet = np.zeros((int(H * K) * 4, int(W * K) * 4, 4), np.uint8); base = None
for n, i in enumerate(SHAPES):
    p, q, tx, ty = fit(ref, T[i][STILL]); M = np.array([[p / K, -q / K, tx], [q / K, p / K, ty]])
    c = cv2.warpAffine(F[i], M, (int(W * K), int(H * K)), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP).astype(float)
    m = c[ring].mean(0); base = m if base is None else base
    c = np.clip(c * np.clip(base / m, .8, 1.25), 0, 255)
    y, x = n // 4 * int(H * K), n % 4 * int(W * K); sheet[y:y + int(H * K), x:x + int(W * K)] = np.dstack([c, mask * 255])
cv2.imwrite(f'{PUB}/media/face-mouths.webp', sheet, [cv2.IMWRITE_WEBP_QUALITY, 88])
json.dump({'w': W, 'h': H, 'k': K, 'fps': 30, 'shapes': len(SHAPES), **{n: [[round(float(a), 4) for a in x[:2]] + [round(float(a), 2) for a in x[2:]] for x in t] for n, t in track.items()}}, open(f'{PUB}/face-track.json', 'w'), separators=(',', ':'))
