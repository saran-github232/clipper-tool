"""Audio intelligence worker powered by librosa (BPM, beats, energy peaks, silence spans).
Falls back cleanly with a clear error message if librosa is not installed.
"""
import json
import sys

def analyze(audio_path):
    try:
        import librosa
        import numpy as np
    except ImportError:
        print(json.dumps({'ok': False, 'error': 'librosa not installed. Run scripts/setup-media-ai.ps1 to enable audio intelligence.'}))
        return 0

    y, sr = librosa.load(audio_path, sr=16000, mono=True, duration=600)
    duration = float(len(y) / sr)
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    beats = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)][:500]

    rms = librosa.feature.rms(y=y, hop_length=512)[0]
    times = librosa.frames_to_time(range(len(rms)), sr=sr, hop_length=512)
    threshold = float(np.percentile(rms, 85)) if len(rms) else 0
    peaks = []
    for t, val in zip(times, rms):
        if val >= threshold and (not peaks or t - peaks[-1]['time'] >= 4.0):
            peaks.append({'time': round(float(t), 2), 'energy': round(float(val), 4)})
    peaks = sorted(peaks, key=lambda p: p['energy'], reverse=True)[:20]

    non_silent = librosa.effects.split(y, top_db=32)
    silences = []
    prev_end = 0.0
    for s, e in non_silent:
        start_sec = float(s / sr)
        if start_sec - prev_end >= 0.8:
            silences.append({'start': round(prev_end, 2), 'end': round(start_sec, 2)})
        prev_end = float(e / sr)

    print(json.dumps({
        'ok': True,
        'duration': round(duration, 2),
        'bpm': round(bpm, 1),
        'beats': beats,
        'peaks': peaks,
        'silences': silences[:100],
    }))
    return 0

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'ok': False, 'error': 'Provide an audio file path.'}))
        sys.exit(1)
    sys.exit(analyze(sys.argv[1]))
