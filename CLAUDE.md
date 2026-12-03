# CLAUDE.md

## What we are building

A speaker placement calculator that runs in the web browser. The user sets
the size of a rectangular room, places speakers, listener positions and
objects in it, and the app works out how loud each listener position is, what
delay each delay speaker needs, and how much amplifier power is needed to
fill the room. It is for audio crews setting up events. At the end they get a
printed PDF worked sheet that shows the formulas and numbers, so someone else
can check every answer.

## Commands (DONE)

- `npm run dev` starts the app locally.
- `npm test` runs the tests once. `npm run test:watch` re-runs on save.
- `npm run check` runs the type check, the linter and the tests. Run this
  before saying a task is finished.

## Tech choices (DONE)

- React and TypeScript, built with Vite. Tests use Vitest.
- No backend and no database. Everything runs in the browser.
- The room is drawn with SVG.
- The PDF comes from the browser's print dialog and a print stylesheet.
- Icons come from `lucide-react`. Do not add another icon library, and
  do not use emoji as icons.
- The 3D view uses `three` (three.js, added with the user's OK). It is
  loaded only when the 3D view is opened. Use it only for the 3D view.
- Ask before adding any new dependency.

## Where code goes

- All maths lives in `src/acoustics` as pure functions: numbers in, numbers
  out. No React, no DOM, no state, no imports from outside `src/acoustics`.
  Each file has a `.test.ts` beside it. Follow the pattern in `geometry.ts`.
- Components never calculate acoustics themselves. They call a function from
  `src/acoustics` and display the result.
- Why: the maths can be tested against our hand calculations without a
  screen, a person can read each formula in one place, and changing the UI
  cannot quietly break the maths.
- Screen components go in `src/components`. App data and its pure helpers
  (placed speakers, labels, keeping things inside the room) go in
  `src/model`, with tests. Speaker library files go in `data/`.

## Units and conventions

- Distance in metres (m), time in milliseconds (ms), level in dB SPL, power
  in watts (W), temperature in °C, speed in m/s. Put the unit in variable
  names, e.g. `distanceM`, `powerW`, `delayMs`, `splDb`.
- Flat view zoom: scroll or the buttons zoom (1–20×) around the pointer;
  drag the floor to pan. Symbols and text keep the same size on screen
  while the room spreads out. On screen (flat and 3D) there are no level
  numbers above people's heads: the "People by row" panel sums them up
  (count and quietest–loudest per row of seats, people not in a seat last;
  open a row to see each person, click one to select them;
  `model/peopleByRow.ts`). The selected person's label and pointing at a
  person always show the level. The printed sheet is never zoomed and
  shows the numbers above people (ones that would overlap are hidden).
- Copy and paste: Cmd/Ctrl+C copies the last speaker, person, object or
  seat block clicked (clicking an item in the room takes the keyboard from
  any text box); Cmd/Ctrl+V adds a copy 0.5 m right and up (inside the walls),
  with the next free name ("Bar copy" for objects), and selects it. One undo
  step. Kept inside the app only. Helpers in `src/model/copy.ts`.
- Grid lock: L turns it on or off. While on, dragging or nudging puts an
  item's centre on the nearest floor grid point inside the walls (grid step
  1 m, 2 m over 30 m, 5 m over 60 m: `src/model/grid.ts`), and arrows move
  one grid step. A free chair within 0.4 m still wins for a dragged person.
  Heights don't change.
- Save: Cmd/Ctrl+S saves the whole plan and its speaker models in this
  browser (one save slot, `localStorage`); the app opens the last save on
  start. A damaged save is checked in full and rejected (nothing loads
  halfway), and the app starts with the starting plan and says why
  (`model/savedPlan.ts`). Cmd/Ctrl+D deletes every speaker, person, object
  and seat block (room and settings stay), as one undo step; the save is
  only changed by Cmd/Ctrl+S.
- Heights: z is metres above the floor (z = 0 is the floor), up to the
  room's ceiling height. The room drawing stays a top-down view.
- Origin (0, 0) is the room's bottom-left corner seen from above. x runs right
  across the width and y runs up along the length. SVG's y runs down, so flip
  y only in the drawing code, never in the maths.
- Calculations keep full precision. Only the display is rounded: dB 1 decimal
  place, ms 1, metres 2, watts 0. Exception: the short level label above each
  person in the sheet's room drawing is whole dB ("94"), to keep a full room
  readable; the selected person's label, tooltips, panels and the sheet's
  tables use 1 decimal.
- Use Australian spelling in the interface (metre, colour, centre).
- Level map: about 60 squares along the longer wall (never under 0.25 m),
  level at each square's centre. Five fixed 5 dB bands of one blue: under 85,
  85–90, 90–95, 95–100, 100 and over. Colours were checked with the dataviz
  palette validator; don't add bands or change colours without re-checking.
- Sound waves: one clap per speaker, a ball of sound filling the whole room,
  drawn as a ring (the ball seen from above) growing at c from the moment it
  fires (mains at 0 ms, delay speakers after their delay for the selected
  listener). Ring thickness and opacity show the level at the ring, from
  70 dB (faintest) to 120 dB (strongest). Slowed down 50–400×. In the 3D
  view the same clap is a see-through bubble (more see-through when quieter)
  cut off at the walls, floor and ceiling; both views share one clock
  (`useWaveClock`) and the maths in `waves.ts`. No numbers ride on the
  rings: while the waves play, a "Sound waves report" in the right sidebar
  sums up each person's level, first sound and timing (fine, delay first,
  echo), loudest and quietest, and how many the sound has reached
  (`model/wavesReport.ts`). People light up (a flash ring) when a clap reaches
  them; W turns that flash off or on (flat and 3D).

## The acoustics rules

Use only these formulas. Do not substitute others.

- **Speed of sound:** `c = 331.3 + 0.606 × T` (m/s, T in °C). Default
  T = 20 °C. Sound travels faster in warm air.
- **SPL from one speaker:** `SPL = sensitivity + 10·log10(powerW) − 20·log10(distanceM)`.
  Inverse square law: the level drops 6 dB per doubling of distance.
- **Combining speakers:** `total = 10·log10(Σ 10^(Li/10))`. Incoherent sum:
  two equal levels give +3 dB. Never add decibels directly.
- **Delay time:** `delayMs = (dMain − dDelay) / c × 1000 + offsetMs`, with
  both distances to the same listener. `dMain` is the distance to the
  *nearest* main speaker, because its sound arrives first. Air temperature
  (default 20 °C) and the offset are set once for the whole room. Default
  precedence (Haas) offset is
  **15 ms**, adjustable by the user. The delay is never negative: if the
  result is below 0 ms, use 0 ms, and the UI warns that the delay speaker is
  further from the listener than the main speakers.
- **Delay settings and alignment:** each delay speaker stores its own delay
  setting (`delayMs`, starts at 0). At a listener, its sound arrives
  `gap = setting + dDelay/c×1000 − dMain/c×1000` ms after the stage sound.
  Gap below 0: arrives first (wrong). 0 to 30 ms: fine (precedence window).
  Over 30 ms: echo. "Align" moves the speaker the shortest way onto the line
  from the nearest main to the listener (never closer than 1 m to the
  listener), then sets the delay. Waves, the listening test and the sheet use
  the stored setting.
- **Linked delay speakers:** a delay speaker can be linked to one main
  speaker (`linkedMainId`). Its delay is then kept in time automatically:
  `delay = distance(main, delay speaker) ÷ c × 1000 + offset` (the delay
  formula for a listener in line behind it). It is recalculated after every
  change; the link is dropped if the main is deleted or stops being a main.
  Delay checks for a linked speaker use its linked main instead of the
  nearest. "Auto-align delay" (or double-clicking a delay speaker) links it
  to the nearest main speaker.
- **Heights:** every distance between a speaker and a listener (or two
  speakers) is through the air: `√(dx² + dy² + dz²)` (`distance3d` in
  `geometry.ts`). The level, delay and power formulas are unchanged; they
  just get that distance. Defaults: ceiling 8 m, main speakers 4 m, delay
  speakers 3 m, listeners' ears 1.2 m (seated). Nothing goes below the floor
  or above the ceiling. The level map is worked out at one "map ear height"
  (default 1.2 m). Align moves a delay speaker across the floor plan onto the
  line from main to listener and keeps its height; the delay uses 3D
  distances.
- **People and seats:** listeners are shown as people (P1, P2, ...), each
  with the combined level they hear in the People by row panel and their
  level band colour (disc behind them) in the flat view. Sitting = ears 1.2 m, standing = 1.7 m. Seats are blocks of
  straight rows facing the stage (row A nearest y = 0, seat 1 on the left);
  each chair's level is worked out like a person sitting there (ears
  1.2 m). A person dragged within 0.4 m of a chair sits in it. "Sit
  everyone down" seats everyone not yet seated (closest person-and-free-chair
  pair first, no sharing); "Fill seats with people" adds a person to every
  empty chair. Each is one undo step. Seats are
  drawn only: they don't block sound. The sheet works out the loudest and
  quietest seat of each block.
- **Speaker types:** "Add speaker" offers main or delay speakers on a
  stand or hung from the ceiling, and foldback monitors. Names say the type:
  M1, M2, ... (main), D1, ... (delay), F1, ... (foldback), each counted
  separately and never reused after a delete; changing the role gives the
  next free name for the new role. Hung (`mount:
  "hung"`) only changes the drawing and the starting height (ceiling −
  0.5 m); the maths is the same. Foldback (`role: "foldback"`) starts on the
  stage at 0.3 m and is left out of every audience calculation (levels, map,
  seats, power, delays, waves, sheet): real wedges face the performers, and
  our speakers radiate equally in all directions, so counting them would
  wrongly raise audience levels. Use `audienceSpeakers()` for audience maths.
  Instead each wedge shows the performer's level: `SPL` at its
  `performerDistanceM` (default 1.5 m).
- **Muted speakers:** a speaker can be muted (`muted`, starts false). It
  stays in the room with its settings, but every calculation (levels, level
  map, delays, waves, power check, listening test, worked sheet) leaves it
  out, exactly as if it were deleted. A muted main can't be the nearest main;
  a delay speaker linked to a muted main is checked against the nearest main
  that is on.
- **Amplifier power:** `powerW = 10^((targetSpl + headroom − sensitivity + 20·log10(distanceM)) / 10)`.
  Default headroom is **6 dB** (4× the power), shown separately on the sheet.
  **Power check:** each listener is covered by their nearest speaker; a
  speaker needs `amplifierPower(target, …, furthest covered listener)` on its
  own (other speakers ignored, so it errs safe). Default target **95 dB**.
- **"Twice as loud"** means **+10 dB** (10× the power).
- **Edge cases:** distance ≤ 0 or power ≤ 0 throws a `RangeError` with a
  clear message. The UI catches it and shows a readable message (e.g. "too
  close to speaker"). Never return `Infinity` or `NaN`.

## Assumptions and what is out of scope

- No walls, reflections or reverb. It is a free-field model, so real levels at
  the back will be a little higher than predicted.
- Speakers radiate equally in all directions. The coverage angle fields are
  kept for information only.
- The room is a box: a rectangle seen from above plus a ceiling height.
  Speakers and listeners have a height (z), and distances are straight
  lines through the air in 3D. The floor is flat. (In scope since the user
  chose "real 3D sound"; see "Heights" in the acoustics rules.)
- Objects in the room (stage, bar and so on), seats and people are drawn
  only. They do not block or absorb sound. An object's height is only used
  to draw the 3D view.
- The printed sheet lists these assumptions.
- If asked to build anything on this list, say it is out of scope under
  CLAUDE.md and stop. Only build it if I explicitly change the scope and
  CLAUDE.md is updated first.

## Speaker data

- **Model** (library, from `data/*.json`, format as in
  `data/speakers.example.json`): `id`, `manufacturer`, `model`,
  `description`, `sensitivityDb`, `powerContinuousW`, `maxSplDb`,
  `impedanceOhms`, `coverageHorizontalDeg`, `coverageVerticalDeg`.
- **Placed speaker** (in the room): `id`, `label`, `modelId`, `x`, `y`,
  `z` (m), `powerW`, `role` (`"main"`, `"delay"` or `"foldback"`), `mount`
  (`"stand"` or `"hung"`), `delayMs` and `linkedMainId` (delay speakers),
  `performerDistanceM` (foldback), `muted`. `powerW` must be > 0 and ≤ the
  model's `powerContinuousW`.
- **Import validation:** if any speaker has a missing field, a wrong type or
  an impossible value, reject the whole file and list every problem with
  the speaker id and field. Nothing loads halfway, and the app never
  crashes. Sane ranges: sensitivity 70–120 dB, continuous power 1–20000 W,
  max SPL 80–160 dB, impedance 2–32 Ω, coverage 1–360°.

## How we work

- Show a short plan first and wait for my OK before writing code.
- Work on one milestone from `docs/milestones.md` at a time. Keep changes
  small, with no extra features.
- Explain changes in plain language. I'm learning.
- Commit after each completed change, with a short message. Run
  `npm run check` first for code changes.
- Push to GitHub when a milestone is complete (it meets the Definition of
  done). Don't push in between.
- `src/acoustics/hand-calculations.json` is test data owned by people. The
  AI may read it but must **never edit it**. Tests read every expected
  value from that file. Never type an expected number directly into a test.
- If a test fails, fix the code, never the data. Never loosen tolerances.
- If you think one of my hand numbers is wrong, stop and show your working.
  I decide.
- If you want a new test case, propose the inputs in chat and stop. I work
  it out on paper and add it to the file myself.

## Definition of done

- `npm run check` passes (type check, lint, tests), and you show the
  result.
- You tell me what to look at in `npm run dev`, and I have confirmed it
  works in the browser.
