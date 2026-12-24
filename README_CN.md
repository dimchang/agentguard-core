# AgentGuard Core（开源基础版 · MIT）

[English](./README.md) | **简体中文**

**零第三方依赖的 Node.js（`>=22.0.0`）本地 AI 编程安全扫描 CLI 与原生 `stdio` MCP Server。**

在本地 100% 离线检测 AI 编程常见的密钥泄露、命令/代码注入、`.gitignore` 缺失与工程规范短板——**`"dependencies": {}` 零外部运行时依赖、零遥测、源码不上传任何服务器**。

---

## 为什么选择 AgentGuard？

高频使用 Cursor、Claude Code、Windsurf 或 Cline 编写代码时，AI 偶尔会顺手写入硬编码凭据、`child_process.exec` 命令拼接、通配符依赖，或遗漏 `.gitignore` 与项目护栏文件。

- **零供应链风险**：100% 基于 Node.js 原生内置 `node:*` 模块构建（`package.json` 中 `"dependencies": {}`），无需 `npm install`，每一行源码都可在本地自审。
- **100% 本地离线**：代码与扫描结果完全留在本地，不向任何第三方接口发送数据。
- **原生 `stdio` MCP Server**：直接接入 Cursor、Claude Desktop、Windsurf 等 AI IDE，让 AI 在写入或提交代码前自动调用规则引擎自检。
- **即插即用 CI 门禁**：通过 `--fail-on critical|high|medium` 在 GitHub Actions 或本地钩子中自动拦截高危问题。

---

## 快速上手

仅需 **Node.js `>=22.0.0`**，无需执行 `npm install`：

```bash
# 1. 克隆仓库
git clone https://github.com/dimchang/agentguard-core.git
cd agentguard-core

# 2. 运行自带自动化测试
npm test

# 3. 扫描当前仓库或任意本地项目目录
node src/cli.mjs scan .
node src/cli.mjs scan /path/to/your-project

# 4. 导出 Markdown / JSON 报告并启用高危 CI 门禁
node src/cli.mjs scan . --format md --out agentguard-report.md
node src/cli.mjs scan . --format json --fail-on high
```

---

## 开源基础版内置规则（10 条确定性核心规则）

| 规则 ID | 分类 | 严重度 | 检测内容 |
| :--- | :--- | :---: | :--- |
| `SEC-001` | 凭据安全 | Critical | OpenAI API Key 字面量泄露 |
| `SEC-002` | 凭据安全 | Critical | Anthropic Claude API Key 字面量泄露 |
| `SEC-003` | 凭据安全 | Critical | GitHub PAT / OAuth Token 泄露 |
| `SEC-004` | 凭据安全 | Critical | AWS IAM Access Key ID 泄露 |
| `SEC-007` | 凭据安全 | High | 代码中硬编码的 API Key / Secret / 密码赋值 |
| `INJ-001` | 代码安全 | High | `eval` / `Function` 动态代码执行风险 |
| `INJ-002` | 代码安全 | High | `child_process.exec` / `execSync` 变量拼接命令注入风险 |
| `REL-001` | 供应链健壮性 | Medium | `package.json` 中未锁定版本的 `*` / `latest` / `x` 依赖 |
| `REL-002` | 供应链健壮性 | High | 缺失 `.gitignore` 或未忽略 `.env` / `node_modules/` |
| `AI-001` | AI 工程就绪度 | Medium | 缺失 AI 编码护栏文件（`AGENTS.md`、`CLAUDE.md`、`.cursorrules`、`.cursor/rules`） |

每次扫描自动输出 **0–100 加权健康评分**、**A–F 评级**，以及精确到 `file:line:column` 的定位与修复建议。

---

## 接入 MCP 客户端（原生 `stdio`）

AgentGuard Core 内置标准 **JSON-RPC 2.0 over `stdio` MCP 服务端**：
- 自动识别并对称回复 `NDJSON` 与严格按 UTF-8 字节计数的 `Content-Length` 帧协议
- 严格保持 `stdout` 纯净（无 `id` 通知静默处理，诊断日志仅输出到 `stderr`）
- 暴露 **4 个工具**（`scan_repo`、`audit_file_snippet`、`check_ci_gate`、`list_rules`）、**2 个资源**（`agentguard://rules/catalog`、`agentguard://templates/ci-gate`）与 **2 个 Prompt 模板**（`security-review`、`ai-readiness-fix`）

将以下配置添加到 **Cursor**（`.cursor/mcp.json`）、**Claude Desktop**（`claude_desktop_config.json`）或 **Windsurf**（`mcp_config.json`），并将路径替换为你的本地目录：

```json
{
  "mcpServers": {
    "agentguard": {
      "command": "node",
      "args": [
        "/ABS/PATH/TO/agentguard-core/src/cli.mjs",
        "mcp"
      ]
    }
  }
}
```

---

## CLI 参数说明

```text
用法:
  node src/cli.mjs scan [dir] [options]
  node src/cli.mjs mcp

常用选项:
  --format <text|json|md>               输出格式（默认: text）
  --out <file>                          将报告写入指定文件
  --fail-on <critical|high|medium|none> 命中 >= 指定严重度时返回退出码 1（默认: none）
  --ignore <csv>                        额外忽略的目录/路径（逗号分隔）
  -h, --help                            查看帮助
  -v, --version                         查看版本
```

---

## 开源基础版 vs 商业完整版（AgentGuard Pro）

| 功能项 | AgentGuard Core（MIT 开源版） | AgentGuard Pro（商业完整版） |
| :--- | :---: | :---: |
| 零外部运行时依赖（`"dependencies": {}`） | 支持 | 支持 |
| 确定性静态审计规则 | 10 条核心规则 | **29 条全量规则**（新增 Stripe/PEM 私钥/JWT/SQL 拼接/DOM XSS/TLS 禁用/原型污染/弱哈希/AI 就绪度等） |
| 终端 / JSON / Markdown 报告与 CI 门禁 | 支持 | 支持 |
| 原生 `stdio` MCP Server | 4 个工具 | **5 个工具**（新增 `generate_guardrails`） |
| **SARIF 2.1.0** 标准输出（对接 GitHub Security / VS Code） | — | **支持** |
| **零外链单文件交互式 HTML 看板** + `serve-report` 本地预览 | — | **支持** |
| **4 类技术栈动态护栏生成器**（`.cursor/rules`、`AGENTS.md`、`CLAUDE.md`、CI、`.env.example`） | — | **支持**（`node-backend`、`react-next-frontend`、`cli-mcp-tool`、`general-web`） |
| 授权协议 | MIT | 个人商业版 / 团队源码商业授权 |

### 升级至 AgentGuard Pro
如果你需要完整的 **29 条规则库**、**SARIF 2.1.0**、**零外链交互式 HTML 看板**与 **4 类技术栈动态护栏生成器**：
- 可关注本仓库 **Releases** 或提交 **Issue** 获取个人版 / 团队源码授权版直购地址与技术支持。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
