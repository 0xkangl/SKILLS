# SKILLS

一组可独立装载的 **Agent / Claude Code Skills**，涵盖编码规范、项目脚手架、文档维护、代码审计与修复。每个 skill 自包含、可单独启用，彼此**只做 skill 级引用，不做内容级引用**。

原 `engineering-guidelines` 已迁移至 [0xkangl/agents](https://github.com/0xkangl/agents)，安装全局工程准则请参阅该仓库的说明。

## Skills 一览

| Skill | 性质 | 触发时机 | 作用 |
|---|---|---|---|
| [`code-conventions`](skills/code-conventions/) | 规范索引 + 文档库 | 编码、文档维护、Git 与部署任务中按需 | 横切规范的统一入口：编码风格、设计模式、安全基线、HTTP API、可观测性、测试、项目文档、仓库工作流、提交信息、部署及多语言专项规范（Go/Python/TypeScript/Rust/C#/React/Flutter，见 `references/`） |
| [`agents-scaffold`](skills/agents-scaffold/) | 结构性操作 | 偶发、一次性 | 按 server、web、client 或 local 模板原地初始化单仓库，生成项目规则和开发流程文档 |
| [`docs-maintain`](skills/docs-maintain/) | 文档维护 | 自动按场景 / 手动 `/docs-maintain` | 依据代码和验证证据校准 README、Agent 指令、工作流与路线图；区分实现事实、规范和计划，清理过时描述及冗长已完成记录，保留有效约束与未完成事项 |
| [`codebase-audit`](skills/codebase-audit/) | 多 agent 审计 | 手动 `/codebase-audit`（偶发、一次性） | 多 agent 并行审计代码库（架构/性能/代码质量/安全/测试/依赖/可维护性/构建部署基建/规范符合性；条件维度：前端 a11y/i18n 仅 web 栈、接口审计仅 HTTP 项目、业务流程审计凡识别出重要流程即激活），对抗式验证去伪后产出**两份文档**（审计报告 + 按严重度问题汇总）；按宿主子 agent 能力编排，共享范围说明、独立复核后一次合成两份报告 |
| [`remediate-suggest`](skills/remediate-suggest/) | 审计后处理 | 手动 `/remediate-suggest <issues-report>`（偶发、一次性） | 接收 `codebase-audit` 的 issues-report，按问题根因/维度分组**并行**派 subagent——加载 `code-conventions` 作规范基准，对每条 finding 复核存在性（含「关联问题修复后是否仍存在」）后产出标准推荐方案结构的 `suggest` 字段，合并为与输入同目录的 \<issues 文档名\>-remediation.md（带推荐方案的镜像）。**只分析不修复**：不改被审代码、不跑测试、不提交 |
| [`remediate-apply`](skills/remediate-apply/) | 审计后处理 | 手动 `/remediate-apply <remediation 文档>`（偶发、一次性） | 接收 remediation 文档（典型为 `remediate-suggest` 产物），按原顺序**逐条串行**派 subagent——每个先复核 finding 是否已被修复，再按选定方案改码、测试、修复验证、提交（一问题一 commit），并在文档回写状态标签。多方案无明确的方案选择表达时不臆测推荐项、标「待人工选定」跳过。**代码提交；remediation 文档只写不提交** |
| [`diagnose-and-fix`](skills/diagnose-and-fix/) | 单问题诊断修复 | 自动按场景 / 手动 `/diagnose-and-fix` | 「理解优先于修改」：先侦察项目、追踪代码、验证问题真实存在，产出结构化诊断报告，用户选定方案后再修复→测试→修复后验证→提交。输入为问题列表时只标记 resolved、不提交 |
| [`test-and-fix`](skills/test-and-fix/) | 测试修复 | 手动 `/test-and-fix [项目路径…] [--all] [--push]` | 当前或多个项目：默认运行 CI 测试，`全部` / `--all` 扩展到全部测试；先评估失败测试价值，再修复或有据删测，完整回归后仅在全部改动属于本次修复时提交，明确要求且代码全部已提交才推送 |

## Skill 之间的关系

```
  agents-scaffold 生成单仓库骨架
        └─ 生成的 AGENTS.md 引用 code-conventions，详细开发流程见 WORKFLOW.md

  codebase-audit  ——  手动 /codebase-audit；可对任意代码库
                       做多维度审计（HTTP 项目自动附带接口审计，
                       识别出重要业务流程即附带流程审计——原独立的
                       接口审计 skill 已并入）；规范符合性维度运行时
                       按需加载 code-conventions 作基准（缺失则降级）
        │
        │ issues-report（审计完成时提示下游，不自动调用）
        ▼
  remediate-suggest  （审计后处理·补推荐方案·只分析）
   手动 /remediate-suggest <issues-report 路径>（偶发、可分批追加）
   接收 codebase-audit 的 issues-report，按问题根因/维度分组并行派
   subagent；每个加载 code-conventions 作规范基准，对每条 finding
   复核存在性（含关联消解）后写 suggest（标准推荐方案结构）。
   只分析不修复——不改被审代码、不跑测试、不提交。产物
   <issues 文档名>-remediation.md，与输入同目录
        │
        │ *-remediation.md（分析完成时提示下游，不自动调用）
        ▼
  remediate-apply  （审计后处理·落地修复·与 remediate-suggest 对仗）
   手动 /remediate-apply <remediation 文档路径>（偶发、可断点续跑）
   消费 *-remediation.md（或任意 finding + 推荐方案文档），按原文档
   顺序逐条串行派 subagent：先复核是否已被修复，再按选定方案改码 →
   测试 → 修复验证 → 提交（一问题一 commit）。多方案无明确选择
   不臆测、标「待人工选定」跳过。代码提交；remediation 文档只写不提交
```

设计原则：

- **独立性优先**：每个 skill 可单独启用，不依赖其它 skill 的内部文件。
- **只做 skill 级引用**：需要关联时只提对方的 **skill 名**（如「见 `code-conventions` skill」），绝不链入对方目录里的具体文件路径。
- **正交而非合并**：`agents-scaffold`（偶发结构操作）与 `code-conventions`（写码时高频引用）正交，各自独立；spec-first/SDD 工作流由单仓库模板的 `AGENTS.md` 和 `WORKFLOW.md` 承载。
- `docs-maintain` 负责已有项目文档的核对、更新与清理；与 `agents-scaffold` 的初始化、`code-conventions` 的规范参考分工独立，无前置 skill 依赖。
- `codebase-audit` 设 `disable-model-invocation: true`，仅手动 `/codebase-audit` 触发，可对任意代码库独立运行。其「规范符合性」维度会在运行时按需加载 `code-conventions` skill 作为审计基准（skill 级引用，不链入对方目录文件）；该 skill 缺失时此维度优雅降级、其余维度照常，故独立性不受影响。原独立的接口审计 skill 已并入本 skill：接口审计（仅 HTTP 项目激活）与业务流程审计（识别出重要流程即激活，不限 HTTP）成为条件维度，产出统一为「审计报告 + 问题汇总」两份文档。
- `remediate-suggest` 设 `disable-model-invocation: true` 仅手动触发，是 `codebase-audit` 的下游后处理——接收其 `issues-report` 产物，按问题根因/维度分派**并行** subagent 给每条 finding 补 `suggest` 字段（推荐修复方案），**只分析不修复**（不改被审代码、不跑测试、不提交），产物命名跟随输入（`<issues 文档名>-remediation.md`，与输入同目录）。推荐方案的字段口径（整体方案+落点+实现细节与注意事项+改动量、`[quick-fix]`/`[推荐]` 标记）是本 skill 自身定义的标准结构，不依赖其它 skill；subagent 写方案前按 skill 级引用加载 `code-conventions` 作规范基准（缺失则降级、摘要注明）。支持渐进补全——同目录已有该产物时自动**追加**（补剩余 finding、原地更新），存在未合并的片段目录时自动**续传**（复用有效片段、只重派缺失组）。
- `remediate-apply` 设 `disable-model-invocation: true` 仅手动触发，与 `remediate-suggest` 对仗——后者只分析给推荐方案，本 skill **落地执行**那些方案。接收 remediation 文档（典型为 `remediate-suggest` 的 `*-remediation.md` 产物，但**不强依赖**其精确字段名，任何「finding + 推荐方案」表达都可），按原文档顺序**逐条串行**派 subagent：每个先复核该 finding 是否已被修复（含关联消解），再按选定方案改码 → 测试 → 修复验证 → 提交。**一问题一 commit**；多方案无明确的方案选择表达（字段名不限，`[推荐]` 标记不算人工选择）时不臆测推荐项、标「待人工选定」后跳过该条继续下一条。**代码改动提交；remediation 文档的状态标签只写回、不提交**（提交时机交用户掌控，与 `diagnose-and-fix` 处理问题列表的惯例一致）。subagent 改码前按 skill 级引用加载 `code-conventions` 作规范基准（缺失则降级、摘要注明）。

## 使用

按场景选安装方式：**整套装载走 plugin，单个 skill 走 `npx skills add`，本仓开发走软链。**

### 整套装载：Claude Code plugin（推荐）

本仓提供插件 `kang-skills` 和插件市场 `0xkangl`。在 Claude Code 中先添加市场，再按 `插件名@市场名` 安装全部 skills。

```
/plugin marketplace add 0xkangl/SKILLS
/plugin install kang-skills@0xkangl
```

装载后 skill 调用名带 `kang-skills:` 前缀（如手动触发审计为 `/kang-skills:codebase-audit`）。版本随本仓 GitHub Release 演进，可在 `/plugin` 界面查看与更新。

> 已知上游 bug（anthropics/claude-code#22345）：plugin 内 skill 的 `disable-model-invocation: true` 会被忽略。本仓 5 个手动型 skill（`agents-scaffold`、`codebase-audit`、`remediate-suggest`、`remediate-apply`、`test-and-fix`）均在正文要求用户显式调用。

### 单个 skill：`npx skills add`

plugin 装载是全量的；只想要个别 skill 时，无需克隆本仓，直接在目标项目目录下运行：

```bash
npx skills add https://github.com/0xkangl/SKILLS --skill <skill-name>
# 例如，安装手动测试修复 skill
npx skills add https://github.com/0xkangl/SKILLS --skill test-and-fix
# 安装仓库文档维护 skill
npx skills add https://github.com/0xkangl/SKILLS --skill docs-maintain
```

将 `<skill-name>` 替换为上方「Skills 一览」表中的 skill 目录名（如 `code-conventions`、`agents-scaffold`）。可多次执行以装载多个 skill。

### 本仓开发：本地软链

克隆本仓后，把需要的 skill 软链入 Claude Code 的 skills 目录（全局或项目级）：

```bash
# 全局（对所有项目可用）
ln -s "$PWD/skills/<skill-name>" ~/.claude/skills/<skill-name>

# 或项目级
ln -s "$PWD/skills/<skill-name>" <project>/.claude/skills/<skill-name>
```

装载后，自动型 skill 依据 `description` 按场景匹配；手动型 skill 需显式调用。

例如：`/test-and-fix` 测试当前项目，`/test-and-fix ../api ../web --all` 测试多个项目的全部测试。通过测试后，仅在全部改动属于本次修复时自动提交；加 `--push` 可在所有代码修改均已提交后推送。plugin 装载时使用 `/kang-skills:test-and-fix`。

各 skill 的具体用法以其目录内的文档为准（如 `agents-scaffold` 的脚本快速上手与测试见 [`skills/agents-scaffold/README.md`](skills/agents-scaffold/README.md)）。

## 发布版本

维护者使用 GNU Make、Node.js 和 Git，在仓库根目录操作。普通推送不发版。先将改动合入并推送到 `main`，确认工作区干净、本地与 `origin/main` 一致，并已拉取上个正式版本的标签和完整历史。

| 命令 | 从 3.0.0 开始的示例结果 |
|---|---|
| `make patch` | 3.0.1 |
| `make minor` | 3.1.0 |
| `make major` | 4.0.0 |
| `make release VERSION=3.5.0` | 3.5.0 |

任选一条命令，可追加 `DRY_RUN=1` 只读预览，例如 `make minor DRY_RUN=1`。指定版本时使用更高的正式版本号 `X.Y.Z`，不带 `v`。发版需要向 `origin` 推送主分支和标签的权限。

1. 脚本按类型整理上个版本以来的非合并提交，跳过自动发版提交。纯文档改动也可发布。遇到 `!` 或 `BREAKING CHANGE:` 且主版本不变时会提示风险。
2. 核对版本和发布说明。输入 `y` 确认，直接回车取消。脚本更新 `.claude-plugin/plugin.json`、`version.txt` 和 `CHANGELOG.md`，创建 `chore(release): vX.Y.Z` 提交和附注标签，原子推送两者。
3. 在 [Actions](https://github.com/0xkangl/SKILLS/actions/workflows/release.yml) 查看结果。工作流校验标签和三个文件的版本，从 CHANGELOG 提取本期正文，创建 [GitHub Release](https://github.com/0xkangl/SKILLS/releases)。

**失败恢复**。本地写入、提交或打标签失败时，先用 `git status`、`git diff HEAD` 和 `git log -1` 核对进度，保留已有工作。原子推送失败时，本地发布提交和标签会保留。用 `git ls-remote origin refs/heads/main refs/tags/vX.Y.Z` 核对远端。仅当远端主分支仍在原提交、标签不存在且本地标签指向预期的 main 提交时，重试 `git push --atomic origin main refs/tags/vX.Y.Z`（替换实际版本）。远端已更新时先核对差异，切勿强推或移动已发布标签。

若标签已推送但 GitHub Release 创建失败，先检查 Release 是否已存在。修复临时故障或权限问题后，在 Actions 重跑失败的任务。已发布版本需要修正时，提交修复并发布更高版本。

本地验证用 `node --test scripts/release.test.mjs`，测试只向临时仓库推送。

## 目录结构

```
skills/
├── README.md                       # 本文件
├── AGENTS.md                       # 在本仓工作的 agent 须知
├── CLAUDE.md                       # → AGENTS.md
├── .claude-plugin/                 # plugin.json + marketplace.json（plugin 名 kang-skills）
├── Makefile                        # 手动发版入口
├── scripts/                        # 发版脚本与测试
├── CHANGELOG.md                    # 发版脚本自动维护
└── skills/
    ├── code-conventions/           # SKILL.md + references/（含 golang/）
    ├── agents-scaffold/            # SKILL.md + README.md + scripts/ + templates/
    ├── docs-maintain/              # SKILL.md
    ├── codebase-audit/             # SKILL.md + agents/（维度/接口/流程审计、复核与合成指令）+ evals/
    ├── remediate-suggest/          # SKILL.md + agents/（remediate-group 子指令）
    ├── remediate-apply/            # SKILL.md + agents/（remediate-one 子指令）
    ├── diagnose-and-fix/           # SKILL.md
    └── test-and-fix/               # SKILL.md
```
