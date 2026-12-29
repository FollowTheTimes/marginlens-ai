# MarginLens · 利镜

**销售额增长 8%，毛利为什么下降了 12%？** 从一个经营问题出发，查到订单与指标口径，再验证调整优惠能否补回差额。

[打开在线演示](https://followthetimes.github.io/marginlens-ai/) · [查看 4,400 笔模拟订单](data/orders.csv) · [核对指标定义](data/metrics.json)

[![利镜经营周报，销售与毛利指标、利润瀑布图和决策模拟器](docs/cover.png)](https://followthetimes.github.io/marginlens-ai/)

## 90 秒演示

| 时间 | 操作 | 现场核对 |
|---|---|---|
| 0–20 秒 | 点击经营分析师的预设问题 | 本周实收 ¥102,600，毛利 ¥26,400。瀑布图把少赚的 ¥3,600 拆为三项贡献 |
| 20–40 秒 | 点 SQL，查看口径、绑定参数和两行结果 | 每个金额都可以从整数分重算。点击图中柱子可打开订单明细 |
| 40–55 秒 | 问「哪个门店本周毛利最高？」 | 排名切换到门店，首位为海岸城店。点门店名称继续下钻 |
| 55–75 秒 | 重置到全部门店，点「试算减 ¥2」 | 1,800 笔符合条件的订单每笔少优惠 ¥2，预计毛利回到 ¥30,000 |
| 75–90 秒 | 导出周报，下载 Markdown | 检查数据范围、毛利拆解、试算假设与最后一次查询 |

![实录，提问、查看 SQL 结果、调整优惠并预览周报](docs/demo.gif)

## 为什么能复算

12 家模拟门店分布于 3 个区域，覆盖 4 个品类、12 款商品。每行是一笔单品订单，`period=0` 为 2026.11.16–11.22，`period=1` 为 11.23–11.29。金额按分保存，期末库存按门店与商品计一次，不做日度库存趋势。

| 指标 | 上周 | 本周 | 本周减上周 |
|---|---:|---:|---:|
| 商品标价 | ¥100,000 | ¥120,000 | +¥20,000 |
| 优惠 | ¥5,000 | ¥17,400 | +¥12,400 |
| 实际销售额 | ¥95,000 | ¥102,600 | +8% |
| 商品成本 | ¥65,000 | ¥76,200 | +¥11,200 |
| 毛利 | ¥30,000 | ¥26,400 | −12% |

毛利变化为 `20,000 − 12,400 − 11,200 = −3,600` 元。决策模拟器按 `当前毛利 + 活动单数 × 每单少优惠的金额 + 当前成本 × 成本降低比例` 计算。默认案例保持销量与成本不变，`26,400 + 1,800 × 2 = 30,000` 元。这个情景没有估计消费者对价格的反应，不能视为销量预测。

![查询证据，包含查询计划、参数化 SQL 与实际结果](docs/detail.png)

## 从问题到查询

```mermaid
flowchart LR
    A[中文经营问题] --> B{运行模式}
    B -->|公开| C[规则识别指标与筛选]
    B -->|本机| D[千问 retail_analysis 工具]
    D --> E[Pydantic 校验计划]
    C --> F[指标白名单与参数绑定]
    E --> F
    F --> G[DuckDB-Wasm 或 DuckDB]
    H[模拟订单 CSV] --> G
    G --> I[查询证据和 ECharts]
    G --> J[确定性计算与措施选择]
    I --> K[决策模拟与 Markdown 周报]
    J --> K
```

- **演示模式** 使用浏览器内的[规则解析与指标编译](src/data.ts)。[DuckDB-Wasm](src/duck.ts) 在 Worker 中加载随站点发布的引擎，真实执行只读查询。首次问数需下载约 8 MB 压缩引擎，加载期间仍可查看看板并使用模拟器。推荐支持 WebAssembly 和 DecompressionStream 的新版浏览器。
- **本机 AI** 通过 `POST /api/analyze` 获取受约束的工具调用。后端按[指标](data/metrics.json)、[维度](data/scope.json)、周期及真实枚举值校验，组装 SQL 并绑定参数。金额、单位、涨跌幅及各项毛利贡献由程序依据查询结果计算。毛利拆解时，千问通过 `choose_action` 从可执行的核查措施中选择建议，模型没有权限改写指标或金额。`POST /api/query` 也可直接提交相同的结构化计划。
- **权限边界** 仅导入本仓库的 CSV，表名固定为 `orders`。后端关闭外部文件访问及扩展自动加载，拒绝 SQL 字段、未授权维度和虚构筛选值。禁用写入。前端无通用 SQL 编辑器。
- [种子脚本](tools/seed.py) 确定性生成经营样本。[24 个中文问题](tests/ledger.json)由订单独立汇总后确定基准值。[浏览器对账测试](e2e/ledger.spec.ts)实际运行 DuckDB-Wasm，逐一核验 SQL 结果首行的周期、分组与数值。另有分组对账、升降序、无效查询、下钻和报告下载测试。试试「华南本周库存是多少？」或「上周哪个门店毛利最低？」。
- 右上角重置清除本轮问数、筛选和假设，回到全部门店。导出只在本机生成文件，模拟不会修改订单。

## 在 Windows 启动本机 AI

1. 安装 [Node.js 24](https://nodejs.org/) 和 [uv](https://docs.astral.sh/uv/)。首次启动需要联网安装锁定依赖和 Python 3.12，以后会复用缓存。无需 Docker。
2. 将 [配置示例](backend/config.example.txt) **复制到仓库外**的上一级目录，命名为 `apikey.txt`，在副本中填写自己的百炼 Key。已有同名配置时直接使用，避免覆盖。也可用 `DEMO_CONFIG` 指向个人配置文件。
3. 双击 [Start.cmd](Start.cmd)。看到服务启动后访问 [127.0.0.1:8712](http://127.0.0.1:8712/)，右上角应显示「本机 AI」。关闭启动窗口即可停止服务。

Python 进程优先读取 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和 `OPENAI_MODEL`。默认使用百炼 OpenAI 兼容接口及 `qwen4-35b-a3b`。模型请求会计费，服务端将问题、必要的筛选信息和聚合结果发给模型。订单明细由本机 DuckDB 处理。 密钥仅在后端读取。请勿将密钥放入 `VITE_*`、源码、截图或提交记录。

<details>
<summary>命令行、测试和故障排查</summary>

在仓库根目录执行以下命令，使用 PowerShell 或终端均可。

```powershell
npm ci
uv sync --frozen --python 3.12
npm run build -- --mode localai
uv run --frozen python -m backend.main
```

仅开发公开版时运行 `npm ci` 和 `npm run dev`。生产构建分别输出到 `dist/` 与 `dist-local/`。GitHub Actions 只部署 `dist/`。

```powershell
uv run --frozen pytest -q
npm test
npm run build
npx playwright install chromium
npm run e2e
```

自动化测试使用模拟模型返回，不消耗 API 额度。要在公开站点复核浏览器用例，可在 PowerShell 先设置 `$env:E2E_BASE_URL = 'https://followthetimes.github.io/marginlens-ai/'`，再执行 `npm run e2e`。

- 启动后打不开页面时，检查端口 `8712` 是否被占用，以及启动窗口是否提示缺少命令。配置就绪状态见 [health](http://127.0.0.1:8712/api/health)，接口说明见 [本机 OpenAPI](http://127.0.0.1:8712/docs)。`ready` 仅表示已读取密钥。
- 出现 401、403 或 429 时，分别检查密钥、模型权限和可用额度。本机版遇到接口异常会提示重试。公开版无需任何凭据。
- 本机 API 只监听回环地址，适用于单人演示。对公网开放前还需身份认证、权限隔离和资源限制。

</details>

[在线体验](https://followthetimes.github.io/marginlens-ai/) · [构建与测试](https://github.com/FollowTheTimes/marginlens-ai/actions) · [第三方组件与改造说明](THIRD_PARTY.md)
