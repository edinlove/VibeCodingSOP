# VCSOP 1.0 两批归档执行计划

> **执行方式**：用户已明确要求合并执行且允许自行补充测试，采用本会话原生执行；高风险真实数据处理、实机验收和最终清除不在授权范围。此处为执行计划，完成证据将追加，不以勾选代替验收。

**Goal**：将已交接确认的45份历史文档可逆归档，并把确认无活动引用的浏览器测试缓存移入至少7天隔离区，不触碰真实数据、vault、Key、依赖或用户交付包。

**Architecture**：复用原[归档总计划](2026-12-29-archive-cleanup-plan.md)的T0～T5范围；先冻结清单，再原子移动、哈希复核、日志回滚。文档保留原文、按移动目标更新相对链接；缓存只移动已识别测试 profile，原路径清空由同卷rename产生，不执行最终删除。

**Tech Stack**：Node.js 26，原生fs/crypto/net，Node test；现有文档质量门和归档工具。版本1.0.45由用户维护，不提交、不发布、不重打包安装。

**Spec**：本计划与[归档总计划](2026-12-29-archive-cleanup-plan.md)；现行安全边界见[维护入口](../../MAINTENANCE.md)。

## Global Constraints

- 用户原话：“请继续执行，如果后续操作可以合并执行，请评估风险。如果风险可控，请合并成1~2批次执行。如果需要补充测试，可以自行解决或者告诉我怎么操作，我可手动辅助你，并且给你操作反馈。”
- 版本保持1.0.45；HEAD执行前为`683a34a04b1d323ae8aec265969a8977f70ae4cd`，不重置、不覆盖用户提交。
- 实际服务数据根与plab选择目录原样保护。冻结中vault路径为`d:\github-code\vcsop\VibeCodingSOP\vcsop\plab-vault`，路径大小写按Windows比较，不追加`vcsop/plab-vault`。
- 不读取账户内容；浏览器只核验文件名、大小、mtime，不读取Cookies、存储、页面或Key。
- 归档源限定本轮批准名单；所有目标不覆盖，文件/目录元数据哈希一致；目标改变拒绝回滚，源目标包含、越界、符号链接均拒绝。
- 不自动清除隔离区，不处理正式c/HTML、c-tasks草稿、真实用户库、vault、backups、logs或release。

## 冻结与风险判断

T0仅读冻结：99份去重文档=45份归档（42根文档+3份已实施计划）+54份保留；根目录59份=42份历史候选+17份保留（含V1/V2归档、V3保留、plab评估保留）。原T0清单重复采集根文档，165份失真，准确结果只引用[tmp/archive-freeze.json](../../../tmp/archive-freeze.json)。

| 合并批次 | 原范围 | 风险 | 执行决定 |
|---|---|---|---|
| 批次一 | T0+T1+T5核心工具/质量门 | 文档链接、移动核验、误触当前决策/真实数据 | 可逆文档移动；风险可控，立即执行 |
| 批次二 | T2缓存分类隔离+T3只读审计+T4审计 | 活动浏览器/日志被搬走、误清用户备份 | 只隔离无活动进程且签名明确的测试缓存；真实数据不移动 |
| 保留未执行 | 最终删除、Mac实机、发布重装 | 不可逆或需要用户机器证据 | 不自动执行，给出独立恢复/实机验收说明 |

冻结实测端口14729/14797均未监听，浏览器候选无活动进程引用。VSIX本轮冻结值以执行前实际字节为准，不能沿用04:12交接值；同一1.0.45源不证明同字节包。当前用户包冻结为`release/vibecodingsop-1.0.45.vsix`，14211190 B，SHA256 `F1449B7DA41A121636DEF968A79C2C786176B52807D5E3EA2FA789A4B608265A`。

## 文件与接口

- 新增`scripts/archive-project-files.js`：`executePlan(plan,{root,apply,writeReport})`返回`{ok,entries,failures,apply}`；`rollbackJournal(journal,{root})`返回相同结构；CLI默认dry-run，仅`--apply`执行。
- 新增`test/archive-project-files.test.js`：dry-run零移动、目录字节/哈希、日志回滚、保护/越界/链接拒绝、目标不覆盖、HEAD变化拒绝、无purge。
- 新增`docs/archive/2026-12-pre-1.0/README.md`、`manifest.json`、`original/`；manifest每项有原始路径、目标、原始/目标字节与SHA256、恢复方式。
- 修改`scripts/check-docs.js`与文档测试：验证档案清单、每个目标存在且字节哈希一致、无重复/越界、当前档案入口链接；既有8份历史冻结副本检查不降级。
- 临时证据全部留`tmp/archive-*.json/log`：冻结、执行报告、journal、回滚报告、当前入口移动前快照。本会话新增工具测试加入`package.json.scripts.test`。
- 最终报告`docs/superpowers/plans/2026-12-29-archive-execution.md`含两批实际结果、节省规模、回滚命令和未执行项。

## Review Focus

1. 移动目标已被同名文件占用：必须整份预检拒绝，原源与目标字节不变。
2. 目录内存在链接或移动后统计改变：拒绝并恢复，不能报告成功。
3. 当前plab决策、长c/Slide待决策文件被误归档：批准名单拒绝执行。
4. 当前文档、历史计划、档案内相对链接迁移后失效：逐目标更新，代码围栏/外链不误改。
5. 缓存目录仍被浏览器/验收进程使用或文件被占用：不动活动对象，不自动清除失败项。

## 批次一：T0/T1/T5 文档归档与核验

### Task 1：保护范围与可逆工具

**Files**：`scripts/archive-project-files.js`、`test/archive-project-files.test.js`。

- [ ] **Step 1**：工具增加本轮42根文档+3计划的批准集合，档案源只接受该集合；测试断言保留的plab评估被拒绝且未移动。
- [ ] **Step 2**：运行`node tmp/pdab-run-tests.js archive-tool test/archive-project-files.test.js`，预期5/5通过。
- [ ] **Step 3**：按冻结清单生成`tmp/archive-docs-plan.json`，expectedHead等于冻结HEAD，所有动作archive、目标`docs/archive/2026-12-pre-1.0/original/<原路径>`。
- [ ] **Step 4**：先`node scripts/archive-project-files.js --plan=tmp/archive-docs-plan.json --report=tmp/archive-docs-dry-run.json`，预期moved0、failed0，源全部仍存在。

### Task 2：建立档案入口和清单

**Files**：`docs/archive/2026-12-pre-1.0/README.md`、`manifest.json`、`original/`。

- [ ] **Step 1**：创建短入口，说明版本、原始来源、保留时间、恢复命令，以及当前维护/决策入口，不复制现行维护知识。
- [ ] **Step 2**：逐份记录原文标题、原字节/SHA256、目标字节/SHA256；移动后逐份校验，差异立即回滚该批。
- [ ] **Step 3**：保存执行前当前入口快照`tmp/archive-docs-pre-update.json`，只改相对链接，不摘要替换原文。

### Task 3：移动、链接和文档门

**Files**：`docs/archive/2026-12-pre-1.0/*`、`docs/HISTORY.md`、`docs/MAINTENANCE.md`、`AGENTS.md`、`scripts/check-docs.js`、`test/docs-quality.test.js`。

- [ ] **Step 1**：显式`--apply`执行冻结文档计划；journal另存执行证据，全部moved且失败0。
- [ ] **Step 2**：更新指向迁移文档的Markdown相对链接；档案内部链接按新位置重算，保留原文其他字节。
- [ ] **Step 3**：质量门新增档案逐项哈希与清单重复/越界测试；文档测试补篡改目标后阻断，恢复原字节后通过。
- [ ] **Step 4**：运行`node scripts/check-docs.js --json --write=tmp/archive-docs-gate.json`，预期errors0，档案45份完整，历史8份不变。

## 批次二：T2/T3/T4 分类隔离与只读审计

### Task 4：缓存清单与隔离

**Files**：`.quarantine/2026-12-29/<stamp>/tmp/...`、`scripts/archive-project-files.js`、`test/archive-project-files.test.js`。

- [ ] **Step 1**：`.gitignore`只新增`.quarantine/`，不升级依赖，不忽略docs/archive。
- [ ] **Step 2**：使用冻结浏览器签名清单生成`tmp/archive-cache-plan.json`，仅隔离已确认签名目录；源/目标不覆盖、无活动引用。
- [ ] **Step 3**：先dry-run，再显式apply；每项记录元数据哈希与字节/文件数，失败项不删除。保留工具自身、验收日志、关键截图、真实数据与夹具。
- [ ] **Step 4**：执行日志`tmp/archive-cache-report.json`、`tmp/archive-cache-journal.json`；目标哈希一致后原路径清空，至少7天再独立确认。

### Task 5：真实数据与构建边界只读审计

**Files**：`docs/MAINTENANCE.md`、`docs/archive/2026-12-pre-1.0/README.md`、`tmp/archive-data-audit.json`。

- [ ] **Step 1**：只统计`vcsop/`下备份、结果、正式记录、logs的数量/字节，不打开账户和vault内容；真实备份/c/HTML默认保留。
- [ ] **Step 2**：写脱敏数据备份/恢复建议；测试备份、草稿、正式产物不混用。
- [ ] **Step 3**：审计`.DS_Store`、`.coze/`、`.manus/`与依赖锁；未确认项保留，不删node_modules/dist/release，不手改lock或用户版本。
- [ ] **Step 4**：隔离后不重建共享dist；文档测试和代码回归使用现有产物，不调用真实模型。

## 最终核验与回滚（两批合并验收）

### Task 6：独立验收证据

- [ ] **Step 1**：运行工具5/5、文档质量测试7/7、p13/package-assets、全量42文件所有项；新计数以实际日志为准。
- [ ] **Step 2**：`node tmp/archive-verify.js`逐份档案哈希、原文SHA256、45份恢复目标、无重复/越界、当前链接、历史8份冻结、T0真实数据目录/vault/Key存在性、用户VSIX冻结哈希与版本。
- [ ] **Step 3**：HEAD仍为用户`683a34a`，只增加本轮工具、测试和文档；未提交、未推送、未发布、未重打包安装。
- [ ] **Step 4**：更新MAINTENANCE生成基线与本计划实施记录，只写实际测试/隔离数字；保留原D6实机与最终清除未执行。

### Task 7：回滚演练与用户手动辅助

- [ ] **Step 1**：隔离夹具中演练反向回滚至tmp独立目录，哈希一致；不把真实档案搬回源目录做演示。
- [ ] **Step 2**：记录真实回滚命令：`node scripts/archive-project-files.js --rollback=<项目内journal> --report=<回滚报告>`；当前入口修改前快照可原字节恢复。
- [ ] **Step 3**：用户手动辅助仅包括Mac实机双端重载/安装版本、原生实际vault选择与重载、真实生成测试；本轮不执行，不宣称通过。
- [ ] **Step 4**：隔离区至少7天，最终清除必须用户另次确认；本工具无purge/最终删除入口。

## 安全风险与不执行范围

目录移动不是内容重写；文档保留完整原文，链接修改有前后哈希和快照。缓存隔离同卷rename，目标存在日志可恢复，不涉及正式数据。移动失败仅影响当前项，保留未移动源并报告，可用journal恢复已完成项。无活动引用核验为文件名/进程，不等于永久保证；未启动验收，隔离≥7天才可评估清除。

本轮仍不处理真实数据根、plab vault、Key、logs、backups、release、node_modules、正式c/HTML与草稿；不升依赖，不重写场景，不重建/替换发布包。Mac/浏览器/重装等验收需要用户独立执行，归档测试通过不替代实机。
