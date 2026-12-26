# Bobble Bash

3D party games on the TV, with phones as controllers.

**Ready now:** the lobby, 3D bobbleheads, Fight (bumper boats), Race (water slide) and Laser Heist.
**Next:** Shake Tug-of-War.

## Start the party

1. Open the **Terminal** app on your Mac.
2. Go to this folder. Type `cd ` (with a space), drag the `party-games` folder into the window, and press Return.
3. First time only: `npm install`
4. Start it: `npm start`
5. Open **Safari** on the Mac at <http://localhost:3000/tv> and click **Click to start**.
6. On each phone, scan the QR code with the camera. Phones must be on the same Wi-Fi as the Mac.

To stop, press **Control + C** in Terminal. Selfies are forgotten when you stop.

## Join and pick a game

On the phone, each person types their name, then taps their face in the pictures (or takes a selfie).
To change either one later, tap **Edit me**.

The first person to join picks **Fight**, **Race** or **Heist** and taps **Start**. The TV's lobby shows the same choice, and you can also click it there on the Mac.

## Play Fight (bumper boats)

Knock everyone else out of the pool. The last boat afloat wins the round. First to 4 rounds wins (3 rounds with 9 or more players).

1. Everyone joins on their phone. You need at least 2 players.
2. The first person to join taps **Fight**, then **Start Fight**. On the Mac you can press **B**.
3. Hold **Spin** to turn. Hold **Dash** to charge up, then let go to launch.
4. The pool deflates as the round goes on, so the middle is the safest place.

If you're out, tap a face on your phone to heckle. Anyone who joins late plays from the next round.
When a match ends, tap **Play again** or **Lobby**. To stop early, tap **End game** twice.

**If boats launch in the wrong direction,** the TV is showing the picture late. Press **]** a few times on the Mac to allow for more delay, or **[** for less. The Mac remembers it.

## Play Race (water slide)

Race down a giant water slide and dodge what's in the way. There are four races, and the most points wins.
The final race counts double, so almost anyone can still win.

1. The first person to join taps **Race**, then **Start Race**. You can also press **R** on the Mac.
2. Before the start, tap a button. Your boat hops, so you can find yourself.
3. Your boat drives itself. Hold **Up** or **Down** to steer up or down the TV screen.
4. Hit the orange arrows for a boost. Steer around rocks, poles, spinning octopuses, ducks and whirlpools.

First place gets 10 points, then 8, 6, 5, 4, 3 and 2. Everyone else gets 1.
If you fall too far behind, balloons carry you to the back of the group. They never carry you past anyone.
The first starting order is random. After that, whoever has the fewest points starts in front. The course is different every time.

On the podium, everyone who raced gets a funny award, such as "Most octopus hugs". The game counts what really happened, so they're true. You can tap **Play again** at any time.

## Play Laser Heist

Creep through the museum with your phone held flat like a tray. Move gently and your thief moves forward. Jolt it and the alarm goes off.
It has six scenes and takes about 5 minutes if nobody slips. It works best with 5 to 8 players, and 2 is the minimum.
The TV tells the story of the stolen diamond first, then shows how to play while the phones ring. The corner of the screen always says what to do now.

**This game needs the internet.** iPhones only share movement with secure pages, so the Mac opens a private link with ngrok while you play, and closes it afterward. Photos, names and the room code never go through it.

1. Everyone joins as usual. The first person to join taps **Laser Heist**. You can also press **H** on the Mac.
2. Each phone moves to the secure page by itself. If it shows an ngrok page, tap **Visit Site**. That happens about once a week per phone.
3. Tap **Put your gloves on**. If the phone asks to share motion, tap **Allow**.
4. Answer the call. Hold the phone flat, stay still for 2 seconds, then creep for 5. This teaches the game how you move.
5. When the room turns red, freeze.

The crew shares three alarms in each scene. After the third, everyone gets a mugshot and that scene starts again.
If you run out of floor, turn around. The phone only knows that you're moving, not where you are.
The first player can tap **End game** twice between scenes. On the Mac, press **L**.

### Set up the room

- Dim the lights, but leave enough to walk safely.
- Clear the floor, including rugs and cables.
- Hang red yarn with jingle bells at waist height. Tape it lightly, so it pulls away if someone walks into it.
- On every phone: silent mode off, volume up, and **Do Not Disturb on**. A buzzing message could set off the alarm.
- Try it with two people first.

### Before the first game night

1. In Terminal, run `npm run check-tunnel`. It tests the secure link in under a minute, then closes it.
2. Press **M** on the Mac for the phone check. Creep, freeze and jolt with one iPhone and one Android, and move the sliders until it feels fair. The Mac remembers them.

### Vesper's voice

The Mac's own voice plays her for now. To use a friend instead, record each line, name it like `freeze.m4a`, and put it in `voice/recorded`.
The names and the words are in `public/shared/heist/script.js`. If you change the words, run `npm run voices` to make the Mac's version again.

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
Only add friends who said yes. File names are never shown to players, so `IMG_1234.jpg` is fine for a normal face.
To add reactions, the file names must match, such as `Sam.jpg` and `Sam-shocked.jpg`.

For the best head: soft daylight, no flash, camera at eye level, hair off the forehead, mouth closed.

## Head studio

Look at every head up close, and choose each friend's hair and glasses.

1. Start the game with `npm start`.
2. On the Mac, open <http://localhost:3000/tv/studio.html>.
3. Pick a friend (listed by file name). Drag to turn the head, scroll to zoom, double-click to make it spin again.
4. Click **Save this look**. That friend joins the game with it from then on.

Looks are saved in `friends/looks.json`. If you rename a photo, save that friend's look again.
Only this Mac can open the studio.

## Keys on the Mac

| Key | What it does |
|---|---|
| Space | Start the game picked in the lobby, or play the same game again |
| ← and → | Pick a game in the lobby |
| B | Start Fight |
| R | Start Race |
| H | Start Laser Heist |
| M | Phone check: see how each phone moves, and tune Laser Heist |
| L | Back to the lobby |
| [ and ] | Allow for less or more TV delay (Fight) |
| T | Switch between the lobby and the test screen |
| F | Full screen |
| X | Remove players who have left |

## Test without friends

Open a second Terminal tab (Command + T), go to this folder again, then:

- `npm run bots` adds 5 pretend players
- `npm run bots -- 15` adds 15
- `npm run bots -- 6 --careful` adds 6 who never slip up in Laser Heist (`--clumsy` does the opposite)
- `npm test` runs the automatic checks
- `npm run check-tunnel` tests the secure link for Laser Heist
- `node test/balance.js` plays many quick rounds of Fight without pictures and shows how long they last
- `node test/balance-race.js` does the same for Race

Pretend players steer their own boats and do their own sneaking, so you can play with them from one phone.
Press **Control + C** in that tab to remove them.

## If something goes wrong

| Problem | Try this |
|---|---|
| The phone can't open the page | Use the same Wi-Fi as the Mac, not a guest network. Turn off any VPN on the phone and the Mac. |
| "Port 3000 is already in use" | The server is already running in another Terminal tab. |
| "Waiting for the TV page" on phones | Open the TV page on the Mac. |
| The head is a flat photo | No face was found. Use a brighter, closer, front-facing photo. |
| No sound | Click once on the TV page. |
| The picture looks slow or blurry | Close other apps and browser tabs, plug the Mac into power, and turn off Low Power Mode. The game makes its picture simpler when the Mac is busy. |
| Laser Heist says the secure link won't open | Check that the Mac is online, then run `npm run check-tunnel` to see why. |
| Laser Heist says motion is off | On iPhone, close the tab, scan the TV's code again, and tap **Allow**. |
| Alarms go off too easily, or never | Press **M** on the Mac and move the sliders. |
| Buttons feel late | Turn on Game Mode on the TV, and use the HDMI cable instead of AirPlay. |

## What is where

- `server/` keeps track of players and passes messages
- `public/tv/` is the TV page: `engine` (drawing, physics, effects), `character` (bobbleheads), `scenes`, `games`
- `public/tv/games/` has one folder per game. Each game loads when you start it, so a mistake in one can't break the others.
- `public/tv/boats/` has the boats that Fight and Race share
- To change how the boats feel, edit the numbers in `FEEL` at the top of that game's `sim.js`.
- `public/tv/games/boat-race/course.js` decides which obstacles are in a race
- `public/tv/games/boat-race/awards.js` has the funny awards. Change the words to add your own jokes.
- `public/tv/studio.*` is the head studio
- `public/controller/` is the phone page, and `public/heist/` is the secure one for Laser Heist
- `public/shared/heist/` has the Laser Heist rules, the numbers to tune (`settings.js`) and Vesper's lines (`script.js`)
- `server/secure.js` and `server/tunnel.js` run the secure link
- `voice/` has Vesper's lines
- `friends/` holds your photos, which stay on this Mac
- `test/` has the automatic checks and pretend players
