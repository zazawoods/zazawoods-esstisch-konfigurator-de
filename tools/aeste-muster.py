# Farbmuster für die Interieur-Bilder: mittlerer Farbton je Öl (aus den alten Mustern, Ordner 1)
# + Maserung und Äste der echten Platten (interior/maserung.jpg) -> interior/colors (Ordner 2).
import cv2, numpy as np, glob, os, sys
src, dst = sys.argv[1], sys.argv[2]
g = cv2.imread(os.path.join(os.path.dirname(__file__), '..', 'interior', 'maserung.jpg'), 0).astype(np.float32)
norm = lambda x: (lambda y: y / y.std())(x - cv2.GaussianBlur(x, (0, 0), 90))
A, B = norm(g[0:505]), norm(g[505:])
F = cv2.resize(np.vstack([A[:300], B[60:360], A[300:505][:, ::-1], B[200:440][:, ::-1]]), (1024, 930), interpolation=cv2.INTER_AREA)
F = np.clip(F, -6, 6); F = F + np.where(F < -1.8, (F + 1.8) * 3.2, 0)  # Äste kräftiger als die Maserung
for f in sorted(glob.glob(src + '/*.jpg')):
    n = os.path.basename(f); m = cv2.imread(f).astype(np.float64).reshape(-1, 3).mean(0)
    k = 0.16 if n in ('deep-black.jpg', 'yakisugi.jpg') else 0.08
    out = m * np.exp(F * k)[..., None]; out *= m / out.reshape(-1, 3).mean(0)
    cv2.imwrite(f'{dst}/{n}', np.clip(out, 0, 255).astype(np.uint8), [1, 88])
