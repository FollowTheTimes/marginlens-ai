"""Only compile whitelisted metrics. All user values are bound parameters."""

import json
from contextlib import closing
from typing import Literal

import duckdb
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from . import cloud

DATA = cloud.ROOT / "data"
METRICS = json.loads((DATA / "metrics.json").read_text(encoding="utf-8"))
DIMS = json.loads((DATA / "scope.json").read_text(encoding="utf-8"))
Metric = Literal[
    "sales", "profit", "rate", "average", "orders", "discount", "cost", "stock", "promo", "gross"
]
Dimension = Literal["region", "store", "category", "product"]


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    metric: Metric
    ascending: bool = False
    group: Dimension | Literal["all"] = "all"
    period: Literal["current", "previous", "both"] = "both"
    action: Literal["value", "rank", "bridge", "trend"] = "value"
    filters: dict[Dimension, str] = Field(default_factory=dict)

    @field_validator("filters")
    @classmethod
    def validate_filters(cls, values):
        if any(v not in CHOICES[k] for k, v in values.items()):
            raise ValueError("不支持的筛选值")
        return values


class Question(BaseModel):
    q: str = Field(min_length=1, max_length=400, pattern=r"\S")
    filters: dict[Dimension, str] = Field(default_factory=dict)
    previous: str = Field(default="", max_length=400)


def database():
    # Adapted from DuckDB Data Agent. Only the trusted local seed is ever imported.
    db = duckdb.connect(":memory:")
    db.execute(
        "CREATE TABLE orders AS SELECT * FROM read_csv_auto(?, header=true)", [str(DATA / "orders.csv")]
    )
    db.execute("SET enable_external_access=false")
    db.execute("SET autoload_known_extensions=false")
    return db


def choices():
    with closing(database()) as db:
        return {
            d: [r[0] for r in db.execute(f"SELECT DISTINCT {d} FROM orders ORDER BY 1").fetchall()]
            for d in DIMS
        }


CHOICES = choices()


def compile_plan(plan):
    label = (
        "CAST(day_no AS VARCHAR)"
        if plan.action == "trend"
        else ("'全部'" if plan.group == "all" else plan.group)
    )
    terms = []
    args = []
    for dim, value in plan.filters.items():
        terms.append(f"{dim} = ?")
        args.append(value)
    if plan.period != "both":
        terms.append("period = ?")
        args.append(int(plan.period == "current"))
    where = " AND ".join(terms) or "TRUE"
    expr = METRICS[plan.metric]["expr"]
    sql = (
        f"SELECT period, {label} AS segment, {expr} AS amount,\n"
        "  sum(tagged)/100.0 AS gross, sum(discount)/100.0 AS discount_total,\n"
        "  sum(cogs)/100.0 AS costs, sum(eligible) AS promo_count\n"
        f"FROM orders WHERE {where}\nGROUP BY 1, 2 ORDER BY 1 DESC, "
        + ("2" if plan.action == "trend" else ("3 ASC, 2" if plan.ascending else "3 DESC, 2"))
    )
    return sql, args


def run(plan):
    if plan.metric == "stock" and plan.action == "trend":
        raise HTTPException(422, "库存只提供每周期末快照，无法生成每日趋势")
    sql, args = compile_plan(plan)
    with closing(database()) as db:
        result = db.execute(sql, args)
        cols = [d[0] for d in result.description]
        rows = [dict(zip(cols, row)) for row in result.fetchall()]
    return dict(sql=sql, args=args, rows=rows, plan=plan.model_dump())


def number(value, signed=False):
    return (f"{value:+,.2f}" if signed else f"{value:,.2f}").rstrip("0").rstrip(".")


def growth(now, prior):
    return number((now - prior) * 100 / abs(prior), True) + "%" if prior else "无上周基数"


async def bridge(rows):
    if len(rows) != 2 or [r["period"] for r in rows] != [1, 0]:
        raise HTTPException(422, "该范围缺少可比的两周数据")
    current, previous = rows
    sales = current["gross"] - current["discount_total"]
    base = previous["gross"] - previous["discount_total"]
    profit, prior = current["amount"], previous["amount"]
    effects = {
        "标价": current["gross"] - previous["gross"],
        "优惠": previous["discount_total"] - current["discount_total"],
        "成本": previous["costs"] - current["costs"],
    }
    fact = (
        f"销售额 ¥{number(sales)}（{growth(sales, base)}），毛利 ¥{number(profit)}（{growth(profit, prior)}）。"
        f"毛利变动 {number(profit - prior, True)} 元。分项贡献为"
        + "、".join(f"{k} {number(v, True)}" for k, v in effects.items())
        + " 元。"
    )
    actions = {
        "cost": "建议按品类核对单位成本及采购变化。",
        "mix": "建议下钻门店，对比商品结构和销量变化。",
    }
    if current["promo_count"]:
        actions["discount"] = f"建议先对 {current['promo_count']:,} 笔活动订单试算减少优惠的影响。"
    # The model selects a permitted next step. Numeric claims always come from the ledger.
    obj, usage = await cloud.chat(
        "根据毛利贡献选择一项最优先验证的经营措施。负贡献表示拖累毛利。仅从候选措施中选择。",
        json.dumps({"毛利贡献（元）": effects, "候选措施": actions}, ensure_ascii=False),
        tool={
            "name": "choose_action",
            "description": "选择一项后续分析",
            "parameters": {
                "type": "object",
                "properties": {"focus": {"type": "string", "enum": list(actions)}},
                "required": ["focus"],
            },
        },
    )
    focus = obj.get("focus") if isinstance(obj, dict) else None
    if not isinstance(focus, str) or focus not in actions:
        raise HTTPException(502, "模型未返回可用的经营措施，请重试")
    return fact + actions[focus], usage


def describe(plan, rows):
    metric = METRICS[plan.metric]
    title, unit = metric["name"], metric["unit"]
    extreme = "最低" if plan.ascending else "最高"
    if plan.action == "trend":
        best = (min if plan.ascending else max)(rows, key=lambda r: r["amount"])
        return f"所选周期内，11 月 {best['segment']} 日的{title}{extreme}，为 {number(best['amount'])} {unit}。"
    results = []
    for period, when in ((1, "本周"), (0, "上周")):
        part = [r for r in rows if r["period"] == period]
        if not part:
            continue
        first = part[0]
        label = "" if plan.group == "all" else first["segment"]
        qualifier = extreme if len(part) > 1 else ""
        results.append(f"{when}{label}{title}{qualifier}为 {number(first['amount'])} {unit}")
    if len(rows) == 2 and plan.group == "all":
        current, prior = [r["amount"] for r in rows]
        change = (
            number(current - prior, True) + " 个百分点"
            if plan.metric == "rate"
            else growth(current, prior)
        )
        results.append("环比 " + change)
    return "，".join(results) + "。"


async def analyze(body):
    allowed = {k: m["name"] for k, m in METRICS.items()}
    tool = {
        "name": "retail_analysis",
        "description": "查询两周的模拟门店经营指标。仅返回一个分析计划。",
        "parameters": {
            "type": "object",
            "properties": {
                "metric": {"type": "string", "enum": list(METRICS)},
                "group": {"type": "string", "enum": ["all", *DIMS]},
                "period": {"type": "string", "enum": ["both", "current", "previous"]},
                "action": {"type": "string", "enum": ["bridge", "rank", "trend", "value"]},
                "filters": {
                    "type": "object",
                    "properties": {k: {"type": "string", "enum": v} for k, v in CHOICES.items()},
                    "additionalProperties": False,
                },
                "ascending": {"type": "boolean", "description": "仅在要求最低、最少或升序时为 true"},
                "supported": {"type": "boolean"},
            },
            "required": ["metric", "group", "period", "action", "filters", "ascending", "supported"],
        },
    }
    if any(v not in CHOICES[k] for k, v in body.filters.items()):
        raise HTTPException(422, "筛选条件不存在")
    context = json.dumps(
        {
            "指标": allowed,
            "维度": DIMS,
            "上个问题": body.previous,
            "当前筛选": body.filters,
            "问题": body.q,
        },
        ensure_ascii=False,
    )
    obj, usage = await cloud.chat(
        "你是分析计划器。调用工具。默认 both 对比两周。毛利下降原因分析必须使用 profit、bridge、both、all。"
        "趋势用 trend，分组排名用 rank，最低用升序。按问题提取筛选值。库存仅期末快照。对非经营、越权、写入、外部或虚构数据请求，supported=false。",
        context,
        tool=tool,
    )
    if not isinstance(obj, dict) or obj.pop("supported", False) is not True:
        raise HTTPException(422, "只能分析样例企业的两周经营数据，请换一个问题")
    try:
        plan = Plan.model_validate(obj)
        plan.filters = {**body.filters, **plan.filters}
        if plan.action == "bridge":
            plan.metric, plan.period, plan.group = "profit", "both", "all"
    except ValidationError:
        raise HTTPException(422, "没有识别到有效的指标或门店，请重新描述问题") from None
    data = run(plan)
    if not data["rows"]:
        raise HTTPException(422, "当前筛选没有匹配的交易记录")
    if plan.action == "bridge":
        statement, second = await bridge(data["rows"])
    else:
        statement, second = describe(plan, data["rows"]), {}
    return {
        **data,
        "text": statement,
        "engine": "DuckDB · 千问工具调用",
        "tokens": usage.get("total_tokens", 0) + second.get("total_tokens", 0),
    }
