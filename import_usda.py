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
with gzip.open(Path(__file__).with_name('sr-legacy.gz'), 'wt') as out:
    json.dump([list(nutrients.values()), records], out, separators=(',', ':'))
