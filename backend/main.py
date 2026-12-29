from . import cloud
from .query import Plan, Question, analyze, run

app = cloud.api("MarginLens")


@app.post("/api/analyze")
async def analyze_query(body: Question):
    return await analyze(body)


@app.post("/api/query")
def query(body: Plan):
    return run(body)


if __name__ == "__main__":
    cloud.serve(app, 8712)
