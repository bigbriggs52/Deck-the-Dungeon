# Deck the Dungeon

A goofy, phone-first card battler. Tap for coins, spin the Loot Slot for packs, build a 25-card deck,
and battle bots across 3 weird maps. Installable as an app (PWA) and playable offline.

## Play
Once GitHub Pages is on, open the Pages link on your phone and choose **Add to Home Screen**.

## Develop
```bash
npm install
npm run dev      # local dev server
npm test         # game logic tests
npm run build    # production build in dist/
```

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Where things live
- `src/game/` – rules with no UI: card generation (5 rolls of 1-99), match engine, bot, economy, save data
- `src/game/data.ts` – all content: species, 70 creatures, abilities, consumables, maps, managers, story chapters
- `src/content/jokes.json` – every joke and tip, refreshable without touching code
- `src/ui/` – React screens
- `public/art/<creature-id>.webp` – card art (512×512). Missing art falls back to an emoji placeholder.

All characters, names and jokes are original to this game.
