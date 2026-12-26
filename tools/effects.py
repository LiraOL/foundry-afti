"""Efectos de sonido propios de Afti Tools, generados por código (sin grabaciones de terceros).

python tools/effects.py   ->  packages/afti-core/sounds/*.wav y packages/afti-tak/sounds/*.wav  (mono, 16 bits)
"""
import wave
from pathlib import Path
import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / "packages" / "afti-core" / "sounds"
rng = np.random.default_rng(7)


def t(sec):
    return np.arange(int(SR * sec)) / SR


def bell(freq, sec, partials, decay):
    """Suma de parciales inarmónicos; los agudos se apagan antes."""
    x = t(sec)
    y = np.zeros_like(x)
    for mult, amp in partials:
        y += amp * np.sin(2 * np.pi * freq * mult * x + rng.uniform(0, 6.28)) * np.exp(-x * decay * (0.6 + 0.4 * mult))
    y[: int(SR * 0.002)] *= np.linspace(0, 1, int(SR * 0.002))
    return y


def noise(sec, low, high):
    """Ruido limitado en banda (filtro en frecuencia)."""
    n = int(SR * sec)
    spec = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    mask = 1 / (1 + (low / np.maximum(f, 1)) ** 6) / (1 + (f / high) ** 6)
    y = np.fft.irfft(spec * mask, n)
    return y / np.max(np.abs(y))


def mix(sec, *parts):
    out = np.zeros(int(SR * sec))
    for at, y, gain in parts:
        i = int(SR * at)
        n = min(len(y), len(out) - i)
        out[i:i + n] += y[:n] * gain
    return out


SMALL = [(1, 1), (2.76, 0.55), (5.4, 0.28), (8.9, 0.12)]
BIG = [(0.5, 0.7), (1, 1), (1.19, 0.6), (1.5, 0.45), (2, 0.5), (2.6, 0.25), (3.0, 0.2), (4.1, 0.1)]


def shop_bell():
    d = bell(2150, 1.1, SMALL, 4.2)
    return mix(1.6, (0, d, 1), (0.13, bell(2420, 1.1, SMALL, 4.6), 0.75), (0.30, d, 0.45), (0.44, bell(2420, 1.0, SMALL, 5), 0.25))


def big_bell():
    hit = noise(0.05, 300, 4000) * np.exp(-t(0.05) * 70)
    return mix(3.6, (0, bell(330, 3.6, BIG, 1.1), 1), (0, hit, 0.4))


def gong():
    x = t(4)
    y = np.zeros_like(x)
    for k in range(26):
        f = 85 * (1 + k * 0.63 + rng.uniform(-0.1, 0.1))
        attack = 1 - np.exp(-x * (30 / (1 + k * 0.9)))
        y += np.sin(2 * np.pi * f * x + rng.uniform(0, 6.28)) * attack * np.exp(-x * (0.8 + k * 0.11)) / (1 + k * 0.22)
    return y


def click():
    a = noise(0.03, 900, 6000) * np.exp(-t(0.03) * 160)
    thud = np.sin(2 * np.pi * 130 * t(0.16)) * np.exp(-t(0.16) * 32)
    return mix(0.5, (0, a, 1), (0.005, thud, 0.8), (0.13, a, 0.55), (0.135, thud, 0.35))


def stone():
    sec = 2.2
    x = t(sec)
    body = noise(sec, 45, 420)
    grit = noise(sec, 700, 2600)
    shake = 0.6 + 0.4 * np.abs(np.sin(2 * np.pi * 7.3 * x + 1.6 * np.sin(2 * np.pi * 1.7 * x)))
    env = np.minimum(1, x / 0.25) * np.minimum(1, (sec - x) / 0.35)
    thud = np.sin(2 * np.pi * 62 * t(0.4)) * np.exp(-t(0.4) * 12)
    return mix(sec + 0.3, (0, (body + 0.22 * grit) * shake * env, 0.9), (sec - 0.25, thud, 0.9))


def dart():
    sec = 0.4
    x = t(sec)
    swish = noise(sec, 1500, 7000) * np.exp(-((x - 0.12) / 0.06) ** 2)
    hit = noise(0.08, 200, 2400) * np.exp(-t(0.08) * 60)
    return mix(0.6, (0, swish, 0.8), (0.24, hit, 1), (0.24, np.sin(2 * np.pi * 190 * t(0.12)) * np.exp(-t(0.12) * 35), 0.6))


def magic():
    notes = [784, 988, 1175, 1568, 1976]
    parts = [(i * 0.085, bell(f, 1.6, [(1, 1), (2, 0.35), (3.01, 0.15)], 2.6), 0.8 - i * 0.07) for i, f in enumerate(notes)]
    return mix(2.1, *parts)


def alarm():
    d = bell(1650, 0.5, SMALL, 5)
    return mix(1.9, *[(i * 0.105, d, 0.9 if i < 12 else 0.9 - (i - 11) * 0.25) for i in range(14)])


def tak_place():
    """Una ficha de piedra sobre un tablero de madera: golpe seco, cuerpo del tablero y un rebote muy corto."""
    hit = noise(0.05, 900, 5200) * np.exp(-t(0.05) * 130)
    stone = bell(1180, 0.16, [(1, 1), (1.71, 0.5), (2.63, 0.25)], 38)
    board = np.sin(2 * np.pi * 205 * t(0.22)) * np.exp(-t(0.22) * 30) + 0.5 * np.sin(2 * np.pi * 338 * t(0.22)) * np.exp(-t(0.22) * 42)
    return mix(0.36, (0, hit, 0.7), (0, stone, 0.35), (0, board, 0.9), (0.055, hit, 0.16), (0.055, stone, 0.09))


def save(name, y, peak=0.8, out=OUT):
    y = y / np.max(np.abs(y)) * peak
    n = int(SR * 0.04)
    y[-n:] *= np.linspace(1, 0, n)
    out.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((y * 32767).astype("<i2").tobytes())
    print(f"{name}.wav  {len(y) / SR:.1f} s  {(out / f'{name}.wav').stat().st_size // 1024} kB")


if __name__ == "__main__":
    for name, fn in dict(bell=shop_bell, bigbell=big_bell, gong=gong, click=click, stone=stone, dart=dart, magic=magic, alarm=alarm).items():
        save(name, fn())
    save("place", tak_place(), out=OUT.parent.parent / "afti-tak" / "sounds")
