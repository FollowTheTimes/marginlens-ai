"""Rebuild the deterministic two-week, 12-store teaching dataset. Amounts in fen."""

import csv
from pathlib import Path
from random import Random

rng = Random(241129)
stores = {
    "华南": ["天河城店", "正佳广场店", "万象城店", "海岸城店"],
    "华东": ["静安寺店", "湖滨店", "新街口店", "淮海路店"],
    "华北": ["国贸店", "三里屯店", "大悦城店", "西单店"],
}
products = {
    "香氛": ["山茶香薰", "雪松香氛", "琥珀蜡烛"],
    "餐厨": ["陶瓷杯", "旅行水瓶", "手冲壶"],
    "家居": ["棉麻靠垫", "收纳篮", "阅读灯"],
    "出行": ["帆布袋", "折叠伞", "旅行套装"],
}
items = [(r, s, c, p) for r, ss in stores.items() for s in ss for c, ps in products.items() for p in ps]


def split(total, weights):
    running = last = 0
    den = sum(weights)
    for w in weights:
        running += w
        now = round(total * running / den)
        yield now - last
        last = now


rows = []
for week, (n, gross, discount, cost, promo) in enumerate(
    [(2000, 100000, 5000, 65000, 720), (2400, 120000, 17400, 76200, 1800)]
):
    sample = items + rng.choices(
        items,
        weights=[
            (1.9 if r == "华南" else 1.1) * (1.7 if c == "香氛" else 1) * (0.66 + rng.random())
            for r, s, c, p in items
        ],
        k=n - len(items),
    )
    rng.shuffle(sample)
    days = rng.choices(
        range(7), weights=[[11, 12, 14, 13, 15, 19, 16], [10, 14, 11, 17, 13, 21, 18]][week], k=n
    )
    tickets = list(
        split(
            gross * 100,
            [
                {"香氛": 65, "家居": 57, "餐厨": 44, "出行": 40}[c] + rng.randrange(-8, 10)
                for r, s, c, p in sample
            ],
        )
    )
    costs = list(
        split(
            cost * 100,
            [
                v * ({"香氛": 0.69, "家居": 0.75, "餐厨": 0.56, "出行": 0.53}[sample[i][2]])
                for i, v in enumerate(tickets)
            ],
        )
    )
    picks = sorted(
        range(n),
        key=lambda i: (
            rng.random()
            + (0.28 if sample[i][0] == "华南" else 0)
            + (0.14 if sample[i][2] == "香氛" else 0)
        ),
        reverse=True,
    )
    eligible = set(picks[:promo])
    coupons = list(
        split(
            discount * 100,
            [
                ((10 if sample[i][0] == "华南" else 7) + rng.randint(0, 3)) if i in eligible else 1
                for i in range(n)
            ],
        )
    )
    if week:
        assert min(coupons[i] for i in eligible) >= 400
    positions = {}
    start = len(rows)
    for i in sorted(range(n), key=lambda i: days[i]):
        r, s, c, p = sample[i]
        positions[s, p] = len(rows)
        rows.append(
            [
                f"R{len(rows) + 17001}",
                week,
                16 + 7 * week + days[i],
                r,
                s,
                c,
                p,
                tickets[i],
                coupons[i],
                costs[i],
                int(i in eligible),
                0,
            ]
        )
    for idx in positions.values():
        rows[idx][-1] = rng.randint(9, 77)
file = Path(__file__).resolve().parents[1] / "data/orders.csv"
file.parent.mkdir(exist_ok=True)
with file.open("w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "order_id period day_no region store category product tagged discount cogs eligible stock".split()
    )
    w.writerows(rows)
