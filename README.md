# Holo Lab

An Iron Man-style hologram lab that runs in the browser. Grab, throw and explode 3D holograms with your bare hands through a webcam, talk to the JESTER voice assistant, flick through your own photos in a 3D ring, write glowing words in the air, and project it all onto a Pepper's ghost pyramid.

No install, no special hardware: a webcam (or phone camera) and Chrome or Edge.

## Features

| Feature | What it does |
| --- | --- |
| **Hand-tracked hologram** | Pinch to grab and spin; pinch with both hands to resize and twist; hold a fist to reset |
| **Point to recolour** | Touch the hologram with your index finger to change its colour |
| **Explode view** | Spread two open palms apart to pull the model into pieces |
| **Physics** | Gravity, bounces and collisions. Grab a hologram, let go to throw it, knock blocks over |
| **Load your own model** | Open any `.glb`, `.gltf` or `.obj` file and handle it the same way |
| **JESTER assistant** | Voice or typed commands that talk back and change the display |
| **3D gallery** | Your photos and videos in a ring: pinch-drag to scroll, swipe to flip, pinch-tap to open |
| **Floating words** | Open palm spawns a word, point selects, fist grabs, pinch resizes, swipe throws it away |
| **Clutch (safety switch)** | When on, gestures only work while your other hand makes a fist |
| **Pepper's ghost mode** | Four mirrored views for a phone or tablet hologram pyramid |
| **Touch and mouse fallback** | Everything still works without a camera |

## Run it

The camera only works on **https** or **localhost**.

```bash
# locally
python -m http.server 8000
# then open http://localhost:8000
```

Or enable GitHub Pages for this repo (Settings > Pages > Deploy from branch > `main` / root) and open the Pages link on your phone.

## Voice commands

Say (or type in the command box):

- `what can you do`, `hello`
- `next shape`, `knot`, `cube`, `globe`, `crystal`, `reactor`
- `bigger`, `smaller`, `spin`, `stop`, `reset`
- `colour red` (cyan, blue, gold, yellow, red, green, purple, pink, orange, white)
- `explode`, `assemble`
- `physics on`, `add block`, `clear blocks`
- `gallery mode`, `next`, `previous`, `open`, `close`
- `write hello world`, `delete`, `clear`
- `ghost on`, `ghost off`, `clutch on`, `clutch off`

Voice recognition uses the browser's Web Speech API (Chrome, Edge). Other browsers can use the typed command box.

## Privacy

Camera frames are processed on the device by MediaPipe and are never stored or uploaded. Photos, videos and models you open stay in the browser.

## Tech

- [Three.js](https://threejs.org/) for 3D rendering
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) HandLandmarker for 21-point hand tracking
- Web Speech API for voice in and out
- Plain ES modules, no build step

```
index.html
css/style.css
js/main.js      app wiring, gestures per mode, JESTER commands, touch input
js/scene.js     renderer, holograms, explode pieces, model loading, Pepper's ghost
js/hands.js     webcam, hand tracking, smoothing, gesture recognition
js/physics.js   gravity, bounces, collisions, throwing
js/gallery.js   3D photo and video carousel
js/words.js     floating holographic text
js/voice.js     speech recognition and speech synthesis
js/overlay.js   hand skeleton and cursor drawing
```

## Ideas inspired by

Open-source hand-tracking projects such as jester, threejs-handtracking-101, jarvis, Handible, HandTrack3D, AR Hand Tracking and IronCoder.

## Licence

MIT
