"""CPU procedural illustration generator inspired by cloveric/claude-drawing-skill.
Produces stylized abstract/editorial scene frames using Pillow + NumPy with zero GPU/API cost.
"""
import hashlib
import json
import math
import sys

def render_scene(out_path, width, height, prompt, style='editorial'):
    try:
        from PIL import Image, ImageDraw
        import numpy as np
    except ImportError as exc:
        print(json.dumps({'error': f'Install Pillow and numpy in .venv-media: {exc}'}))
        return 1

    seed = int(hashlib.sha256((prompt + style).encode('utf-8')).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)

    palettes = {
        'editorial': [(18, 22, 28), (38, 48, 62), (244, 211, 94), (240, 244, 248)],
        'watercolor': [(24, 20, 30), (96, 62, 102), (235, 134, 152), (250, 236, 230)],
        'ink': [(14, 14, 16), (48, 48, 54), (160, 160, 170), (244, 244, 246)],
        'bauhaus': [(14, 16, 22), (220, 62, 52), (242, 193, 78), (54, 118, 214)],
    }
    colors = palettes.get(style, palettes['editorial'])

    # Layered soft gradient background
    y = np.linspace(0, 1, height, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, width, dtype=np.float32)[None, :]
    c0, c1 = np.array(colors[0], dtype=np.float32), np.array(colors[1], dtype=np.float32)
    mix = np.clip(0.6 * y + 0.4 * x, 0, 1)[..., None]
    bg = (c0 * (1 - mix) + c1 * mix).astype(np.uint8)
    # Subtle paper/film grain
    grain = rng.normal(0, 6, size=(height, width, 1))
    bg = np.clip(bg + grain, 0, 255).astype(np.uint8)

    img = Image.fromarray(bg, mode='RGB').convert('RGBA')
    overlay = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Organic/geometric strokes seeded from prompt
    count = 14 if style == 'bauhaus' else 22
    for i in range(count):
        col = colors[2 if i % 3 == 0 else 3]
        alpha = int(rng.integers(24, 95))
        cx = int(rng.integers(0, width))
        cy = int(rng.integers(0, height))
        r = int(rng.integers(max(40, width // 16), max(80, width // 3)))
        if style == 'bauhaus':
            if i % 2 == 0:
                draw.rectangle([cx - r, cy - r // 2, cx + r, cy + r // 2], fill=(*col, alpha))
            else:
                draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*col, alpha))
        elif style == 'ink':
            pts = [(cx + int(math.cos(a) * r), cy + int(math.sin(a) * r * 0.4)) for a in np.linspace(0, 2 * math.pi, 16)]
            draw.line(pts, fill=(*col, alpha), width=max(2, width // 260))
        else:
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*col, alpha))

    composed = Image.alpha_composite(img, overlay).convert('RGB')
    composed.save(out_path, format='PNG', optimize=True)
    print(json.dumps({'ok': True, 'outPath': out_path, 'style': style}))
    return 0

if __name__ == '__main__':
    if len(sys.argv) < 5:
        print(json.dumps({'error': 'Usage: procedural-art.py <out.png> <width> <height> <prompt> [style]'}))
        sys.exit(1)
    sys.exit(render_scene(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], sys.argv[5] if len(sys.argv) > 5 else 'editorial'))
