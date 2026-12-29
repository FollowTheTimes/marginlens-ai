import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.main import app
from backend.query import Plan, run


@pytest.mark.parametrize(
    "metric,first,last",
    [
        ("sales", 102600, 95000),
        ("profit", 26400, 30000),
        ("rate", 25.73, 31.58),
        ("average", 42.75, 47.5),
        ("orders", 2400, 2000),
        ("discount", 17400, 5000),
        ("cost", 76200, 65000),
        ("promo", 1800, 720),
        ("gross", 120000, 100000),
    ],
)
def test_double_entry(metric, first, last):
    assert [r["amount"] for r in run(Plan(metric=metric))["rows"]] == [first, last]


@pytest.mark.parametrize("dim,n", [("region", 3), ("store", 12), ("product", 12), ("category", 4)])
@pytest.mark.parametrize("metric", ["profit", "sales", "stock"])
def test_group_totals(metric, dim, n):
    rows = run(Plan(metric=metric, group=dim, period="current"))["rows"]
    assert len(rows) == n
    assert sum(r["amount"] for r in rows) == pytest.approx(run(Plan(metric=metric))["rows"][0]["amount"])
    assert rows[0]["amount"] >= rows[-1]["amount"]


def test_filter_is_bound():
    data = run(Plan(metric="stock", filters={"region": "华南"}))
    assert data["args"] == ["华南"] and "华南" not in data["sql"]
    assert data["rows"][0]["amount"] == 2150


def test_daily():
    assert len(run(Plan(metric="sales", action="trend"))["rows"]) == 14


@pytest.mark.parametrize(
    "item",
    [
        {"group": "bad"},
        {"metric": "bogus"},
        {"sql": "external"},
        {"filters": {"region": "unknown"}},
        {"period": "invalid"},
    ],
)
def test_unauthorized_fields(item):
    with pytest.raises(ValidationError):
        Plan.model_validate({"metric": "sales", **item})


def test_no_cross_origin():
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/query", json={"metric": "profit"}, headers={"Origin": "https://example.com"}
            ).status_code
            == 403
        )


def test_all_regions():
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/query", json={"metric": "sales", "filters": {"region": "华南", "store": "西单店"}}
            ).json()["rows"]
            == []
        )


def test_ranking_can_start_with_lowest():
    low = run(Plan(metric="profit", group="store", period="previous", ascending=True))
    high = run(Plan(metric="profit", group="store", period="previous"))
    assert low["rows"][0]["amount"] == high["rows"][-1]["amount"]
    assert "3 ASC" in low["sql"]


async def test_model_cannot_rename_amount_or_invent_figures(monkeypatch):
    from backend import cloud, query

    calls = []

    async def model(*args, tool=None, **kwargs):
        if tool and tool["name"] == "retail_analysis":
            calls.append(tool["name"])
            return {
                "supported": True,
                "metric": "profit",
                "action": "bridge",
                "period": "both",
                "group": "all",
                "filters": {},
            }, {"total_tokens": 10}
        if tool and tool["name"] == "choose_action":
            calls.append(tool["name"])
            return {"focus": "discount", "explanation": "销售额为26,400元"}, {"total_tokens": 5}
        return "销售额为26,400元", {}

    monkeypatch.setattr(cloud, "chat", model)
    result = await query.analyze(query.Question(q="为什么销售增长，毛利下降？"))
    assert "销售额 ¥102,600（+8%）" in result["text"]
    assert "毛利 ¥26,400（-12%）" in result["text"]
    assert all(x in result["text"] for x in ["-3,600", "+20,000", "-12,400", "-11,200", "1,800"])
    assert calls == ["retail_analysis", "choose_action"] and result["tokens"] == 15


@pytest.mark.parametrize(
    "params, fact",
    [
        ({"metric": "orders", "period": "current"}, "本周订单量为 2,400 单"),
        ({"metric": "rate"}, "-5.85 个百分点"),
        (
            {"metric": "profit", "group": "store", "period": "previous", "ascending": True},
            "新街口店毛利最低为 1,998.77 元",
        ),
        ({"metric": "sales", "filters": {"product": "旅行水瓶"}, "period": "current"}, "6,241.06 元"),
    ],
)
def test_fact_labels_and_units(params, fact):
    from backend.query import describe

    plan = Plan(**params)
    assert fact in describe(plan, run(plan)["rows"])


def test_daily_inventory_is_not_supported():
    with TestClient(app) as c:
        response = c.post("/api/query", json={"metric": "stock", "action": "trend"})
        assert response.status_code == 422 and "期末" in response.json()["detail"]
