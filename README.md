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
| **Hands-free mode** | Point at any on-screen button and hold still to press it; camera, voice and screen-awake start by themselves |
| **Installable app** | Add to Home Screen for a fullscreen app that opens straight into hands-free mode |
| **TV mode** | Big sofa-readable buttons, sharper camera and extra hand reach for a TV or monitor |
| **Works offline** | After one online visit the app, libraries and hand model are cached on the device |
| **Touch and mouse fallback** | Everything still works without a camera |

## Run it

The camera only works on **https** or **localhost**.

```bash
# locally
python -m http.server 8000
# then open http://localhost:8000
```

Or enable GitHub Pages for this repo (Settings > Pages > Deploy from branch > `main` / root) and open the Pages link on your phone.

## Use it on a phone without touching it

1. Open the Pages link in Chrome, tap **Hands-free** and allow the camera and microphone (the browser insists on this one tap, once).
2. Chrome menu > **Add to Home screen**. The icon opens Holo Lab fullscreen in hands-free mode.
3. Prop the phone up (front camera facing you), stand about an arm's length away.
4. From then on: point at a button and hold still for about a second to press it, use gestures on the hologram, or just talk ("next shape", "gallery mode", "hands-free off").

The screen stays awake while hands-free is on.

## Use it on a TV or monitor

**Laptop or mini PC (recommended):** connect it to the TV with HDMI, put a USB webcam on or under the TV at about chest height, open the Pages link in Chrome, press F11 and say "TV mode on" (or open `.../holo-lab/?tv&handsfree`). Stand 1.5 to 2.5 m back.

**Phone:** open the app on the phone and cast the screen to a Chromecast or Google TV. The phone does the tracking.

**Offline copy (no internet):**

1. Download this repo (Code > Download ZIP) onto the laptop and unzip it. Python must be installed.
2. Connected to the internet once, double-click `start-offline.bat` (Windows) or run `./start-offline.sh` (Mac, Linux, Raspberry Pi). It downloads the hand model (about 7 MB) the first time.
3. After that it runs with no internet at all. It opens `http://localhost:8000` in TV and hands-free mode.

## Speed and accuracy

- Gestures are judged from MediaPipe's 3D world landmarks (real distances in metres), so pinches and fists still register when the hand is turned or far away.
- Hand positions go through a One Euro filter: steady when still, no lag when moving fast.
- A gesture must hold for 2 to 3 camera frames before it counts, so it doesn't flicker.
- A small deadzone stops a held pinch from slowly drifting the hologram.
- The camera runs at 640x480 on phones (fast) and 1280x720 in TV mode (finds small, far hands).
- Holograms draw as 2 draw calls unless exploded, and the render resolution drops automatically if the frame rate dips, then climbs back when it's smooth.
- GPU hand tracking with automatic CPU fallback.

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
- `hands-free on`, `hands-free off`, `TV mode on`, `TV mode off`, `show gestures`, `close`

Voice recognition uses the browser's Web Speech API (Chrome, Edge). Other browsers can use the typed command box.

## Privacy

Camera frames are processed on the device by MediaPipe and are never stored or uploaded. Photos, videos and models you open stay in the browser.

## Tech

- [Three.js](https://threejs.org/) for 3D rendering
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) HandLandmarker for 21-point hand tracking
- Web Speech API for voice in and out
- Plain ES modules, no build step; libraries are vendored in `vendor/` so nothing loads from a CDN
- Service worker (`sw.js`) for offline use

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
sw.js           offline cache
vendor/         three.js (MIT) and MediaPipe Tasks Vision (Apache-2.0)
tools/          model downloader for the offline copy
```

## Ideas inspired by

Open-source hand-tracking projects such as jester, threejs-handtracking-101, jarvis, Handible, HandTrack3D, AR Hand Tracking and IronCoder.

## Licence

MIT
