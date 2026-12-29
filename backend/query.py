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
    sql, args = compile_plan(plan)
    with closing(database()) as db:
        result = db.execute(sql, args)
        cols = [d[0] for d in result.description]
        rows = [dict(zip(cols, row)) for row in result.fetchall()]
    return dict(sql=sql, args=args, rows=rows, plan=plan.model_dump())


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
        if plan.metric == "stock" and plan.action == "trend":
            raise HTTPException(422, "库存只提供每周期末快照，无法生成每日趋势")
    except ValidationError:
        raise HTTPException(422, "没有识别到有效的指标或门店，请重新描述问题") from None
    data = run(plan)
    if not data["rows"]:
        raise HTTPException(422, "当前筛选没有匹配的交易记录")
    statement, second = await cloud.chat(
        "你是零售分析师。用简洁中文直接回答问题，控制在150字内，不用 Markdown，不重复问题。"
        "数据源单位为元、单、件或百分数。period=1 本周，0 上周。毛利=标价-优惠-成本。"
        "根据本次查询事实解释，不虚构原因、样本或数字。把建议和事实区分开。不要输出代码。",
        json.dumps(
            {
                "问题": body.q,
                "指标": allowed[plan.metric],
                "筛选": plan.filters,
                "结果": data["rows"]
                if plan.action == "bridge"
                else [{k: r[k] for k in ("period", "segment", "amount")} for r in data["rows"]],
            },
            ensure_ascii=False,
        ),
        limit=520,
    )
    return {
        **data,
        "text": statement,
        "engine": "DuckDB · 千问工具调用",
        "tokens": usage.get("total_tokens", 0) + second.get("total_tokens", 0),
    }
