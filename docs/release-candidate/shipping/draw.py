"""Draw order for the final live product test.

Usage: python3 -I draw.py <course-pool.json> <exercism-python-config.json>

The course pool file is private and stays outside the repository; only unit ids are printed.
The general pool is every active practice exercise of the Exercism Python track at the pinned
commit recorded in POOLS.md. Each pool is shuffled once with a fixed seed; questions are taken
from the front of that order, and a fresh draw after a fix takes the next unused one.
"""
import json
import random
import sys

SEED = "explainit-shipping-2026-11-29"

course = [unit["id"] for unit in json.load(open(sys.argv[1])) if unit["eligible"]]
track = json.load(open(sys.argv[2]))["exercises"]["practice"]
general = sorted(e["slug"] for e in track if e.get("status", "active") != "deprecated")

for name, pool in (("course", course), ("general", general)):
    order = list(pool)
    random.Random(f"{SEED}:{name}").shuffle(order)
    print(f"{name}: {len(pool)} eligible; order: {', '.join(order[:8])}")
