# CrazyGames upload: Knight of Merrowdale

Everything needed for the CrazyGames developer portal submission.

| File | What it is |
| --- | --- |
| `knight-of-merrowdale.zip` | The game. The zip holds a single `index.html` with the code, styles and fonts all inside it. The only thing it loads from outside is the CrazyGames SDK script, which CrazyGames requires. |
| `preview-landscape-1920x1080.mp4` | Landscape preview video: 1920×1080 (16:9), 19 seconds, no sound. |
| `preview-portrait-1080x1620.mp4` | Portrait preview video: 1080×1620 (2:3), 19 seconds, no sound. |
| `description.txt` | Text for the game description field. |
| `controls.txt` | Text for the controls field. |

## Submission settings

- **Game files:** upload `knight-of-merrowdale.zip` as an HTML5 game.
- **Progress Save:** choose **"Yes, using the Data Module from the CrazyGames
  SDK"**. CrazyGames turns the data module off if this isn't selected. The
  game still runs then, but it only saves in the browser and progress doesn't
  sync to the player's account.
- **Orientation:** landscape.
- **Devices:** desktop and mobile. Touch controls appear automatically on
  phones and tablets, using CrazyGames' own device detection.
- **Covers:** the portal also asks for three cover images (1920×1080,
  800×1200 and 800×800). They are not in this folder yet.

## What the game does with the SDK

- `loadingStart` / `loadingStop` around world generation.
- `gameplayStart` / `gameplayStop` around play. Gameplay stops while menus,
  the map, dialogue or the death screen are open.
- `happytime` on level-ups, chests, Sunstones, beacons and boss kills.
- Midgame ads only at natural breaks, at least 3 minutes apart. Rewarded ads
  are optional: revive where you fell, or free draughts from the merchant.
  The game pauses and mutes while an ad plays.
- **Saving.** All progress and settings go through `SDK.data`. Guests are
  saved in the SDK's own local store. Logged-in players are cloud-synced
  across devices. Saves happen every 15 seconds, on quest progress and
  purchases, and when the tab is hidden.
- **Mute.** The platform mute setting is followed live.

## Rebuilding

From the repository root:

```bash
npm install
npm run build:cg   # rebuilds crazygames-upload/knight-of-merrowdale.zip
```
