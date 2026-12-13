# Daily Puzzles

A small private puzzle site: Spider, Forty Thieves, Scorpion, KenKen and Sudoku.
Each game has a new puzzle every day, and it's the same for anyone who opens it that day. Practice games are random and don't count toward streaks.

## How the daily puzzles work
- The date (in her local time) is the random seed. Card deals and grid puzzles are generated in the browser from it, so there's nothing to update and no server.
- KenKen grows through the week: 4×4 on Monday, 5×5 Tue–Wed, 6×6 Thu–Fri, 7×7 Sat–Sun.
- Sudoku is easy on Mon–Tue (solvable with simple logic), medium on Wed–Thu, and hard on Fri–Sun.
- Progress, streaks and best times are saved in her browser, so each device keeps its own.

## Files
- `index.html`: home page
- `spider.html`, `fortythieves.html`, `scorpion.html`, `kenken.html`, `sudoku.html`: one page per game
- `js/common.js`: dates, seeded randomness, saving and stats
- `js/shell.js`: shared game frame (daily/practice, undo, timer, win dialog)
- `js/cards.js` + `css/cards.css`: card drawing and dragging for the solitaire games
- `js/grid.js` + `css/grid.css`: number board, notes and number pad for KenKen and Sudoku
- `js/kenken-gen.js`, `js/sudoku-gen.js`: puzzle generators, which check that every puzzle has exactly one solution
- `css/common.css`: shared colors, buttons and dialogs

## Run locally
From this folder: `python3 -m http.server`, then open http://localhost:8000.

## Hosting
GitHub Pages, deployed from the `main` branch's `/docs` folder.

## Credits
Card faces come from SVG-cards by David Bellot and Huub de Beer (LGPL-2.1). The license is in `img/cards/`.
