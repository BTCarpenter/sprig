# Sprig

[Open Sprig](https://btcarpenter.github.io/sprig/) · A mobile food diary with local search and on-device storage.

On iPhone, open in Safari, tap Share → Add to Home Screen, then launch from the new icon before logging food. Allow the catalog to load once online. Entries and targets are stored in IndexedDB and do not sync between devices or browser profiles. Clearing site data removes them.

Search for `3 eggs` or `1 cup rice`. Tap the calorie ring to adjust targets, or any nutrient to see its sources.

For packaged foods, enter a product name and tap **Brands**, or scan a UPC/EAN barcode. A typed barcode also works with Return. These lookups send only the requested search text or code to [Open Food Facts](https://world.openfoodfacts.org/data) (ODbL). Camera frames are decoded on-device. Check the serving against the label before logging. Logged products are available in local search offline.

`barcode.js` is a lazy-loaded esbuild bundle of the UPC/EAN reader, RGB luminance source, binary bitmap and hybrid binarizer from `@zxing/library` 0.23.0, licensed under [Apache 2.0](ZXing-LICENSE.txt).

## Development

Run `python3 -m http.server 8147 --bind 127.0.0.1` in this directory and visit `http://127.0.0.1:8147/?live`. No build step. Increment the shell version in `sw.js` when updating offline assets.

The catalog uses USDA FoodData Central [SR Legacy](https://fdc.nal.usda.gov/download-datasets/). To regenerate it, download the CSV archive linked in `import_usda.py` and run `python3 import_usda.py path/to/archive.zip`.
