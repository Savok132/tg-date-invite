"""Запис зі stdin → текст у stdout. Запускає voice.mjs, розпізнає цей компʼютер.

python -I -X utf8 voice.py <папка моделі>
"""

import io
import sys
from pathlib import Path

import av
import numpy as np
import sherpa_onnx

RATE = 16_000


def decode(source):
    """Звук голосового або кружка: один канал, 16 кГц"""
    resampler = av.AudioResampler("flt", "mono", RATE)
    with av.open(source) as media:
        chunks = [out.to_ndarray()[0] for frame in media.decode(audio=0) for out in resampler.resample(frame)]
    chunks += [out.to_ndarray()[0] for out in resampler.resample(None)]
    audio = np.concatenate(chunks)
    # У тихих записах модель пропускає слова
    return audio / (np.abs(audio).max() or 1)


def pieces(audio):
    """Памʼять росте як квадрат довжини, тому довгий запис ріжемо там, де між 15-ю і 25-ю секундою найтихіше"""
    step = RATE // 5
    while len(audio) > 30 * RATE:
        volume = np.abs(audio[15 * RATE : 25 * RATE]).reshape(-1, step).mean(axis=1)
        cut = 15 * RATE + volume.argmin() * step + step // 2
        yield audio[:cut]
        audio = audio[cut:]
    yield audio


def main():
    model = Path(sys.argv[1])
    audio = decode(io.BytesIO(sys.stdin.buffer.read()))
    recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
        **{part: str(model / f"{part}.int8.onnx") for part in ("encoder", "decoder", "joiner")},
        tokens=str(model / "tokens.txt"),
        model_type="nemo_transducer",
        num_threads=2,
    )
    for piece in pieces(audio):
        stream = recognizer.create_stream()
        stream.accept_waveform(RATE, piece)
        recognizer.decode_stream(stream)
        # <unk> модель пише замість літер, яких не знає
        print(stream.result.text.replace("<unk>", "").strip(), end=" ")


main()
