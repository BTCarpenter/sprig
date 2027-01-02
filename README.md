# Sprig

[Open Sprig](https://btcarpenter.github.io/sprig/) · A mobile food diary with local search and on-device storage.

On iPhone, open in Safari, tap Share → Add to Home Screen, then launch from the new icon before logging food. Allow the catalog to load once online. Entries and targets are stored in IndexedDB and do not sync between devices or browser profiles. Clearing site data removes them.

Search for `3 eggs` or `1 cup rice`. Tap the calorie ring to adjust targets, or any nutrient to see its sources.

Tap **+** to log a result immediately, or tap its name to adjust the portion. **Back** returns to the same spot in search. Tap a food icon to select several foods to add, or several diary entries to delete. **Undo** restores the whole batch.

To change meals, hold a diary entry and drag it, or tap its name and choose a meal. A quick swipe scrolls, even over a food icon.

Search checks local foods first. When no local food matches, Sprig automatically sends the search text or typed product code to [Open Food Facts](https://world.openfoodfacts.org/data) (ODbL) after a short pause. Logged products are available in local search offline.

After the first online load, Sprig opens from its local cache. Updates install in the background and take effect on the next launch.

## Backups and spreadsheets

Tap the calorie ring to open **Settings → Data**. Use the same Home Screen app or browser profile where you log meals.

- **Export backup** creates a versioned JSON file with all saved dates, food details, recent foods, saved targets and preferences. Choose **Share or save → Save to Files** on supported devices or **Download**. Last backup records when sharing completes or a download starts, not whether the file is still in Files.
- **Import backup** checks a Sprig JSON file and previews its dates and counts. **Merge** adds missing entries by entry ID, keeps local edits and targets, and fills available recent-food slots. **Replace existing data** requires confirmation and replaces the entire diary, including dates outside the backup. Changes to the diary are written in one transaction.
- **Export spreadsheet** produces a UTF-8 CSV with one row per entry and nutrients scaled to the logged portion. Missing values are blank. Ranges use local diary dates and include both endpoints. CSV files are for analysis, not restoring a diary.

Files are created locally and contain readable personal data. Only your chosen download or share destination receives an export.

## Development

Startup reads today’s diary, recents and targets from IndexedDB. Other dates load on demand. The add tray summarizes past days by month, keeping the latest portion per food and the last 15 per meal. New days extend `foodIndex`; historical edits and merges invalidate just the affected monthly summaries and the combined index. Today’s changes are applied in memory. These disposable indexes are excluded from backups.

`catalog.js` loads compressed, pre-indexed USDA columns in a worker after the diary renders, with a main-thread fallback. Data and performance panels are created on demand. Their modules are cached for offline use.

For a device check, open **Settings → Performance → Start measuring**. Fully close and reopen Sprig, open the tray, search, log a food and switch dates. Return to Performance for the most recent times to the next animation frame. Scroll or drag continuously for at least a quarter second to sample frame rate. These are browser timings, not measurements of OS launch time or GPU presentation. Only the 30-minute expiry is persisted; results stay in memory for the current launch.

Run `python3 -m http.server 8147 --bind 127.0.0.1` in this directory and visit `http://127.0.0.1:8147/?live`. No build step. Increment the shell version in `sw.js` when updating offline assets.

The catalog uses USDA FoodData Central [SR Legacy](https://fdc.nal.usda.gov/download-datasets/). Generate `sr-search.gz` with `python3 import_usda.py --reindex` from the original `sr-legacy.gz`, or run `python3 import_usda.py path/to/archive.zip` with the CSV archive linked in `import_usda.py`. The original file supports older clients. Increment the catalog cache URL for data changes.
