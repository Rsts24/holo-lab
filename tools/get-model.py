"""Download the MediaPipe hand model once so Holo Lab can run with no internet."""
import os, urllib.request
URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
OUT = os.path.join(os.path.dirname(__file__), "..", "vendor", "mediapipe", "hand_landmarker.task")
if os.path.exists(OUT) and os.path.getsize(OUT) > 1_000_000:
    print("Hand model already downloaded.")
else:
    print("Downloading hand model (about 7 MB)...")
    urllib.request.urlretrieve(URL, OUT)
    print("Done.")
