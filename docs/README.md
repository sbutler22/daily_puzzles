# Daily Puzzles

A small private puzzle site. Every game gets one new puzzle each day, and it's the same for anyone who opens it that day.

## Files
- `index.html`: home page that lists the games and shows what's solved today
- `spider.html` + `js/spider.js`: Spider Solitaire (two suits)
- `js/common.js`: dates, daily seeds, saving and stats (shared by every game)
- `js/cards.js` + `css/cards.css`: card drawing, drag/tap and dialogs (shared by the solitaire games)
- `css/common.css`: overall look

## Run it locally
From this folder: `python3 -m http.server`, then open http://localhost:8000. Double-clicking `index.html` also works.

## Put it on GitHub Pages
1. Create a new repository on GitHub, for example `daily-puzzles`. It can be private if your plan allows Pages on private repos; otherwise make it public.
2. Upload all of these files to the top level of the repository, keeping the folders.
3. In the repository, go to Settings → Pages → "Deploy from a branch", choose `main` and `/ (root)`, and save.
4. After a minute, the site is live at `https://<your-username>.github.io/daily-puzzles/`.

## Notes
- Progress, streaks and best times are saved in the browser on her device, so stats on her iPad and her laptop are kept separately.
- The daily deal changes at local midnight.
