# 开源组件与改造记录

## 上游源码

链接固定到调研和适配时的提交。上游许可证仅适用于各自的代码与素材。

| 来源与固定版本 | 许可证 | 使用方式 |
|---|---|---|
| [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template/blob/7578e890e346fad139e34ce8900fd6b72ef7ccb1/frontend/src/components/ui/dialog.tsx) | [MIT](licenses/full-stack-fastapi-template.txt) | 参考前后端分层及测试组织，改写对话框组合逻辑。移除示例项目的账户、容器和数据库前提。 |
| [shadcn/ui](https://github.com/shadcn-ui/ui/tree/00d00f6a6c64c5854dcfa5be1351d9f00c57383c) | [MIT](licenses/shadcn-ui.txt) | [Sheet 组件](src/ui.tsx) 采用 Radix Dialog、插槽标记、焦点管理和 Esc 关闭，重新实现本项目的布局、动效与样式。 |
| [DuckDB Data Agent](https://github.com/cyyeh/duckdb-data-agent/blob/32c2cef08350c467a30717943a55424ee1f84954/backend/app/database.py) | [MIT](licenses/duckdb-data-agent.txt) | 参考 Database 的 DuckDB 连接、数据导入与结果映射。重写为 [受限查询模块](backend/query.py)，只导入内置订单，将用户条件绑定为参数。 |
| [Microsoft Data Formulator](https://github.com/microsoft/data-formulator/tree/5477f0e236426dc8f74a498ec400414fba7fbc0f) | [MIT](licenses/data-formulator.txt) | 参考问题到维度、指标与视图的探索方式。没有引入其应用代码或示例数据。 |

## 运行组件与素材

- 浏览器使用 [DuckDB-Wasm](https://github.com/duckdb/duckdb-wasm) 的单线程 EH 包和 [Apache ECharts](https://github.com/apache/echarts) 的 SVG 渲染器。构建时将官方 WASM 文件 gzip 压缩，浏览器在 Worker 初始化时解压，避免依赖额外的 CDN。
- Python 后端使用 FastAPI、Pydantic、DuckDB 和 httpx。指标、查询、图表和试算逻辑在本仓库中实现。订单为[确定性合成样本](tools/seed.py)，与真实门店经营情况无关。

前端基于 React、Vite、Tailwind CSS、Radix UI、Motion 和 Lucide。字体来自 Fontsource，随站点本地提供。截图和 GIF 均录自本项目的公开演示构建。

- [浏览器组件和字体版权文本](public/third-party.txt) 收录软件包提供的许可证与 NOTICE。
- [package-lock.json](package-lock.json) 和 [uv.lock](uv.lock) 固定实际依赖版本、发行包与校验值。具体依赖的版权及许可条件以对应发行包为准。
- [发布工作流](.github/workflows/pages.yml) 使用固定提交的 GitHub Actions，执行锁定安装、功能测试与 Pages 发布。
