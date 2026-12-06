# Knight of Merrowdale

An original first-person medieval adventure for the browser, built for
CrazyGames. You play a knight who walks down from Highwold Ridge into the Vale
of Merrowdale and fights to relight the Sun Wardens' beacons. Everything is
rendered by a custom three.js "pixel-realism" engine. The world draws into a
low-resolution buffer with a painterly sky, dithered lighting, outlines and
crisp upscaling. All models, textures, sounds and music are generated in code.

The game starts in gameplay as soon as it loads. There is no title menu.

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move / look | WASD or arrow keys (ZQSD on AZERTY) / mouse | left stick / drag |
| Sprint, jump | Shift, Space | buttons |
| Attack (tap for a 3-hit combo, hold to charge a heavy blow) | Left click | ⚔ |
| Block (raise just before a hit to parry) | Right click | shield |
| Shield bash | Left click while blocking | ⚔ while blocking |
| Dodge roll | C / Q | ↯ |
| Drink a healing draught | R / F | ♥ |
| Talk, open, interact | E | E |
| Map and journal | M / Tab | ⌖ |
| Pause and settings | P / Esc | II |

## What's in the game

- **Training dummy.** New players get a quick hands-on tutorial on the ridge:
  a straw dummy and seven one-word steps (look, walk, jump, strike, smash,
  block, roll). Each step pays a coin and a cheer. Enter (or "skip" on touch)
  skips it, and the pause menu's "Training dummy" replays it.
- **Yellow waypoint arrow.** A bobbing yellow arrow floats over wherever the
  current quest sends you: a person, a place or the nearest Sunstone. When the
  target is off screen, the arrow sits at the screen edge and points the way.
- **Story.** 12 quest steps that take you from the road into the village to
  the Hollow Keep. Along the way you meet the reeve, the smith, the priest and
  the bandit camp of Gorran the Red, and you finish by fighting the Hollow
  Warlord. After the ending you can keep exploring or start New Game+.
- **Combat.**
  - Light and heavy attacks, combos and charged blows.
  - Blocking, parrying (with slow-motion ripostes), shield bashes and dodge
    i-frames.
  - Hitstop, poise and stagger.
  - Enemies take turns to attack.
  - Enemies: wolves and their alpha, bandits, archers, skeletons, hollow
    knights and two bosses.
- **Progression.**
  - XP, levels and 11 perks.
  - 5 swords, 4 shields and 4 armours from the smith.
  - Draughts, a bigger potion bandolier and treasure maps from the merchant.
  - Bounties from the notice board.
  - 12 hidden chests and 10 Sunstones that raise your maximum health.
- **A living vale.**
  - Day/night cycle with painterly golden-hour skies.
  - Villagers on schedules who go home at night.
  - Livestock, ambient life and night raids on the village.
  - Procedural music that shifts between explore, night, combat and boss
    themes, plus spatial sound effects.

## CrazyGames SDK v3

`src/platform/crazygames.js` wraps the SDK. It also runs standalone: if the
SDK is missing it falls back to localStorage and skips ads.

- **Loading and gameplay events.** `loadingStart`/`loadingStop` run around
  world generation. `gameplayStart`/`gameplayStop` run around real gameplay and
  pause when menus, the map, dialogue or death screens are open.
- **`happytime()`.** Called on level-ups, chests, Sunstones, beacons and boss
  kills.
- **Midgame ads.** Shown only at natural breaks: after respawning at the chapel
  and after finishing a story chapter. They are spaced at least 3 minutes
  apart.
- **Rewarded ads.** Always optional and clearly labelled. One revives you where
  you fell; another gives free merchant draughts on a 4-minute cooldown.
- **Ad safety.** While any ad runs, the game is paused and all audio is muted.
- **Saving.** Progress and settings go only through the `SDK.data` module:
  cloud-synced for logged-in players, and in the SDK's own store for guests.
  Plain localStorage is used only when the SDK is not there.
- **Mute setting.** The platform's `muteAudio` setting is honoured live.

## Develop and build

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
npm run build:cg # one self-contained index.html, zipped into
                 # crazygames-upload/knight-of-merrowdale.zip
npm run build:page  # standalone web-page build into dist-page/ (three.js and
                    # fonts from public CDNs, no CrazyGames SDK)
```

`crazygames-upload/` holds everything for the CrazyGames submission:
- the zip, which contains only `index.html`
- the landscape and portrait preview videos
- the description and controls text
- a checklist of the portal settings

See `crazygames-upload/README.md`.
