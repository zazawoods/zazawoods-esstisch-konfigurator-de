# Farbmuster für die Interieur-Bilder: mittlerer Farbton je Öl (alte Muster ohne Äste, Ordner 1)
# + Maserung, Äste und schwarze Spachtelstellen echter Kundentische (interior/maserung.jpg,
# entzerrt aus der Galerie „Happy Customers“) -> interior/colors (Ordner 2).
import cv2, numpy as np, glob, os, sys
src, dst = sys.argv[1], sys.argv[2]
g = cv2.imread(os.path.join(os.path.dirname(__file__), '..', 'interior', 'maserung.jpg'), 0).astype(np.float32)
F = (cv2.resize(g, (1024, 960), interpolation=cv2.INTER_AREA) - 170) / 13
fuell = np.clip((-F - 4) / 3.5, 0, 1)[..., None]  # Risse und Astlöcher: schwarz gespachtelt
SPACHTEL = np.array([16, 18, 22], np.float32)
for f in sorted(glob.glob(src + '/*.jpg')):
    n = os.path.basename(f); m = cv2.imread(f).astype(np.float64).reshape(-1, 3).mean(0)
    k = 0.10 if n in ('deep-black.jpg', 'yakisugi.jpg') else 0.065
    out = m * np.exp(np.clip(F, -6, 3) * k)[..., None]; out *= m / out.reshape(-1, 3).mean(0)
    out = out * (1 - fuell) + np.minimum(SPACHTEL, m * .5) * fuell
    cv2.imwrite(f'{dst}/{n}', np.clip(out, 0, 255).astype(np.uint8), [1, 90])
