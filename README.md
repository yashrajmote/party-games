# Bobble Bash

3D party games on the TV, with phones as controllers.

**Ready now:** the lobby, 3D bobbleheads, reactions, and the button test screen.
**Next:** Game 1, Bumper Boats.

## Start the party

1. Open the **Terminal** app on your Mac.
2. Go to this folder. Type `cd ` (with a space), drag the `party-games` folder into the window, and press Return.
3. First time only: `npm install`
4. Start it: `npm start`
5. Open **Safari** on the Mac at <http://localhost:3000/tv> and click **Click to start**.
6. On each phone, scan the QR code with the camera. Phones must be on the same Wi-Fi as the Mac.

To stop, press **Control + C** in Terminal. Selfies are forgotten when you stop.

## Connect the TV

1. Unplug any other monitor. This Mac runs one external screen by cable.
2. Plug in the USB-C to HDMI adapter and the HDMI cable.
3. Pick that input on the TV, and turn on **Game Mode** in the TV's picture settings.
4. Drag the Safari window to the TV, then press **F** for full screen.

## Friends' photos

Put them in the `friends` folder. New photos appear without a restart.

| File name | What it does |
|---|---|
| `Sam.jpg` | Sam's normal face (needed) |
| `Sam-shocked.jpg`, `Sam-angry.jpg`, `Sam-laughing.jpg` | Sam's real reactions (optional) |

One person per photo, facing the camera, whole face visible. iPhone photos (HEIC) are fine.
Only add friends who said yes.

## Keys on the Mac

| Key | What it does |
|---|---|
| T | Switch between the lobby and the test screen |
| F | Full screen |
| X | Remove players who have left |

## Test without friends

Open a second Terminal tab (Command + T), go to this folder again, then:

- `npm run bots` adds 5 pretend players
- `npm run bots -- 15` adds 15
- `npm test` runs the automatic checks

## If something goes wrong

| Problem | Try this |
|---|---|
| The phone can't open the page | Use the same Wi-Fi as the Mac, not a guest network. Turn off any VPN on the phone and the Mac. |
| "Port 3000 is already in use" | The server is already running in another Terminal tab. |
| "Waiting for the TV page" on phones | Open the TV page on the Mac. |
| The head is a flat photo | No face was found. Use a brighter, closer, front-facing photo. |
| No sound | Click once on the TV page. |
| The picture looks slow | Close other apps and browser tabs, and plug the Mac into power. |

## What is where

- `server/` keeps track of players and passes messages
- `public/tv/` is the TV page: `engine` (drawing, physics, effects), `character` (bobbleheads), `scenes`
- `public/controller/` is the phone page
- `friends/` holds your photos, which stay on this Mac
- `test/` has the automatic checks and pretend players
