"""python3 import_usda.py path/to/FoodData_Central_sr_legacy_food_csv_2018-04.zip
https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
"""
import csv
import io
import gzip
import json
import re
import sys
import zipfile
from pathlib import Path

destination = Path(__file__).with_name('sr-search.gz')


def write_catalog(keys, records):
    # Mirror catalog.js words() for the ASCII SR Legacy descriptions.
    def normalize(word):
        return re.sub(r'([^s])s$', r'\1', re.sub(r'oes$', 'o', re.sub(r'ies$', 'y', word)))

    def compact(value):
        return int(value) if type(value) is float and value.is_integer() else value

    for record in records:
        tokens = re.findall('[a-z0-9]+', record[1].lower())
        record[4:] = [' ' + ' '.join(map(normalize, tokens)) + ' ']
        for measure in record[3]:
            measure[1] = compact(measure[1])
    ids, names, values, measures, terms = zip(*records)
    columns = [[compact(value) for value in column] for column in zip(*values)]
    payload = json.dumps([keys, ids, names, columns, measures, terms], separators=(',', ':')).encode()
    destination.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))


if sys.argv[1] == '--reindex':
    with gzip.open(destination.with_name('sr-legacy.gz')) as source:
        write_catalog(*json.load(source))
    sys.exit()

archive = zipfile.ZipFile(sys.argv[1])


def rows(name):
    path = next(p for p in archive.namelist() if p.endswith('/' + name + '.csv'))
    with archive.open(path) as src:
        yield from csv.DictReader(io.TextIOWrapper(src, encoding='utf-8-sig'))


nutrients = {
    '1008': 'kcal', '1003': 'protein', '1005': 'carbs', '1004': 'fat',
    '1079': 'Fiber', '2000': 'Sugars', '1258': 'Saturated fat',
    '1093': 'Sodium', '1092': 'Potassium', '1087': 'Calcium',
    '1089': 'Iron', '1090': 'Magnesium', '1162': 'Vitamin C',
    '1114': 'Vitamin D', '1106': 'Vitamin A', '1178': 'Vitamin B12',
}
foods = {}
for row in rows('food'):
    name = re.sub(r" \(Includes foods for USDA's Food Distribution Program\)", '', row['description'])
    foods[row['fdc_id']] = [int(row['fdc_id']), name, {}, []]
for row in rows('food_nutrient'):
    key = nutrients.get(row['nutrient_id'])
    if key and row['amount']:
        foods[row['fdc_id']][2][key] = float(row['amount'])
for row in rows('food_portion'):
    amount = float(row['amount'] or 0)
    grams = float(row['gram_weight'] or 0)
    unit = row['modifier'].strip()
    if amount > 0 and grams > 0 and unit and unit not in ('oz', 'lb', 'g'):
        foods[row['fdc_id']][3].append([unit, round(grams / amount, 5)])

records = [f for f in foods.values() if 'kcal' in f[2]]
print(len(records), 'foods')
for f in records:
    f[2] = [f[2].get(key) for key in nutrients.values()]
write_catalog(list(nutrients.values()), records)
