# VCSOP-Deck 规则选择与交付产物诊断

日期：2026-12-23

**主指令已经成功读取。你看到的 `undefined` 是引用字段名不一致造成的显示/投影错误；当前 Library 没有规则模板，所以右侧“补充规则”为空；Journal 只追加 md 也是代码明确写死的单文件引用。** 本轮只做只读诊断，没有改功能、规则、Library、todo、HistoryLog 或已生成产物。

检查对象为本机 `D:\github-code\vcsop\VibeCodingSOP`、实际 `1.0.23` 源码，以及下列实际产物：

- `prompt/.historylog/总研究-B 第二章-20261223001525-Deck.md`：8209 字节。
- 同目录同名 `.json`：13371 字节。
- `bundleId`：`deck-1797956125274-m4c6164u`；JSON 主指令为 `p-15`，主指令正文完整，补充规则0个，诊断数组为空。

## 1. “内容框架→完整底稿”在哪里，怎样新增

### 主指令正文文件

当前本机工作目录中的文件是：

`D:\github-code\vcsop\VibeCodingSOP\prompt\template\内容框架→完整底稿-1.0.0-20261219.md`

Library 库文件是：

`D:\github-code\vcsop\VibeCodingSOP\prompt\promptTemplateLibrary.json`

该条目 ID 为 `p-15`，顶层 `promptTemplateDeckRole` 为 `llmInstruction`，文件引用为 `./prompt/template/内容框架→完整底稿-1.0.0-20261219.md`。Library 配置另在 `prompt/promptTemplateConfig.json`；它管理类型、标签、作用域和模型，不存放这篇主指令正文。

路径以服务实际打印的 `WORK_DIR` 为准。独立服务用本机项目根；Obsidian 默认用 `Vault/EdPau3/prompt/template/`，并不使用 Windows 开发目录。应用没有把“主指令”写到 todo 正文或内置 hardcode prompt。

内置发布库的来源在 `prompt/promptTemplateLibrary.json` 与 `prompt/template/`。`js/library-defaults.js` 只负责在显式启动时给宿主工作目录补齐缺失的内置 `llmInstruction`，不包含这篇长正文，也不覆盖用户库。

### 用户新增模板的推荐方式

1. 打开 Prompt → Library，使用“导入”或新建模板。
2. 填写名称、类型及正文，在现有“Deck 用途”下拉中选择 `LLM 指令模板` 或 `规则模板`。
3. 保存后在 Optimization 重新加载规则来源。

Library 编辑弹窗已有这个下拉，`prompt-library.html:55`、`src/pages/prompt-library/modal.js:155/198/255` 会读写 `promptTemplateDeckRole`。**日常新增不需要改 JavaScript、HTML 或服务器配置**。

如果使用已有类型、标签、作用域和模型，也不需要改 `promptTemplateConfig.json`。只有需要新增这些枚举值，或把模板做成所有新安装共享的内置模板时，才涉及配置和发布资产：

| 目的 | 要同步的内容 |
|---|---|
| 只在本机使用 | Library 导入/编辑，库文件和实际 MD 自动保存 |
| 新增配置分类 | 设置中的 Library 配置，以及发布用配置文件 |
| 新增内置模板 | 源 Library 条目、MD 文件、宿主编译发布；若改变必需资产数量，同步 `scripts/check-package-assets.js`、打包脚本及相关测试 |
| 修改旧宿主安装的模板 | 只改本机源码文件不会改变该宿主 `WORK_DIR` 里的库；需要单独发布/迁移，不能覆盖用户已有版本 |

当前选择规则是：每次 Deck 恰好一个启用的 `llmInstruction`。可以新增备选主指令，但不支持同时执行两个主指令。若想另选，只需在 Deck 下拉选择新的模板；若要把原来的主指令改成规则，应先确认它的正文适合作为写作规范，不要机械地把“完整底稿指令”再塞进规则层。

## 2. 两个灰色区域为什么不能选择，怎样发挥作用

### 它们是空的选择容器，不是“已选规则文本框”

`Library 补充规则（默认无，顺序即优先顺序；已选 0）` 下方是 `#deckRuleResults`，只列出 `promptTemplateDeckRole === 'rule'` 的启用模板。`已选规则` 下方是 `#deckRuleSelected`，只显示已经选中的规则及上移/下移/移除按钮。

你的当前 Library 共15条：14条缺省为 `general`，1条为 `llmInstruction`，`rule` 为0。因此第一个容器没有复选框可点；第二个容器只有“未选择补充规则”的提示，没有可操作行。代码本身没有给这个模块设置 `pointer-events:none` 或禁用属性，问题是**没有可选项**，不是文本框被锁住。

### 目的与来源

规则来源始终是 Library 的启用模板，不来自主页面右侧节点、旧 Builder 勾选区或另一个文本输入框。将模板的 Deck 用途改成 `rule` 后，它会出现在左侧可选项；勾选进入已选区，↑/↓调整顺序，×移除。规则默认不选。

要实际使用：在 Library 编辑未使用的模板，把“Deck 用途”改成“规则模板”，保存；回到 Optimization，在独立的“Deck 规则来源”里勾选它。若还要限制适用场合，可用 Library 的标签或说明区分，但当前 Deck 不自动按作用域/模型过滤规则。

### 模板配置已勾选模板，为什么 Deck 仍是0

`模板配置` 的 `S.selectedTemplates` 服务于旧 Builder-md/json、模板配置整合与 Prompt 包。Deck 使用独立的 `S.deckSelection.instructionTemplateId` 和 `S.deckSelection.libraryRuleTemplateIds`，两者不共享勾选状态。这是 B1 已确认的隔离规则，不是你上次选择未保存到文件。

所以当前“模板配置勾了若干模板、Deck 补充规则0个”不是数据丢失。缺点在界面：两个都叫“模板”，但一个属于旧 Prompt 包，一个属于 Deck 规则栈，用户很容易误以为勾一次应同时影响两处。

建议明确显示“模板配置 → 旧 Builder / Prompt 包”“Deck 规则来源 → 内容框架”，并在空规则区直接显示“当前 Library 无规则模板，请设置 Deck 用途=规则模板”。“模板配置”勾选主指令也不会自动成为 Deck 主指令；当前 Deck 主指令选择正常。

## 3. 主 LLM 指令与 Library 模板的关系

它们都存于 Library，但不是同一层职责。

| 层 | 用途 | 谁选择 | 进入 Deck 的条件 |
|---|---|---|---|
| 主 LLM 指令 `llmInstruction` | 明确下游 LLM 的任务、完整底稿结构、引用要求、禁止事项、质量检查 | Deck 主指令下拉，恰好1个 | 必须选中且正文成功读取 |
| 补充规则 `rule` | 对主任务附加研究/写作/检查约束，顺序即优先顺序 | Deck 已选规则，多选/排序 | 必须显式选中且正文成功读取 |
| 一般模板 `general`，以及未标记用途的旧模板 | 旧的 Builder / Prompt 包材料 | 模板配置区 | **不会自动进入 Deck** |

这三种角色不能靠模板“类型”“常用标签”猜测，必须看 Deck 用途。类型仍是 Library 分类；作用域/模型目前是元数据，不代替 Deck 选择。

正常协作不是把两份指令都当任务总指令，而是：**主指令决定“做什么、怎么交稿”，补充规则决定“写作时必须额外遵守什么”。** 结构、节点事实、取消整子树策略和已保存范围始终优先；规则不能重排原树、改写事实或伪造资料。

真正冲突可由预检发现的情况包括：主指令缺失/不可读、把主指令放到规则列表、同一角色不匹配、规则为空或超限。当前规则为0，不存在“主指令与补充规则冲突”。用户主动选两个相互矛盾的主指令不支持；一条主指令加多条相互矛盾的规则，目前也不会自动判断语义冲突，需要在指令/规则中声明优先级并写诊断。

## 4. 你实际生成时的三个现象

### ① 预览“主指令：”为空，md 出现 undefined

实际 JSON 里是：

```text
promptTemplateID: p-15
promptTemplateTitle: 内容框架→完整底稿
promptTemplateContent.file: ./prompt/template/内容框架→完整底稿-1.0.0-20261219.md
```

但生成器将 Library 原始对象直接放到 `instructions.primary.ref`，保留了 `promptTemplate*` 前缀字段；md 和预览却读取 `ref.title`、`ref.id`、`ref.file`。这些属性不存在，所以显示 `undefined` 和 `—`。

证据位置：

- `js/deck-framework.js:296-305`：`primary.ref || templateRef(primary)` 对已有 raw ref 直接短路，没有规范化。
- `js/deck-framework.js:374`：md 读取 `p.ref.title / id / file`。
- `src/pages/prompt-optimization/deckOutput.js:34`：预览读取 `ref.title`。
- JSON 主指令内容完整；不存在主指令未选、空正文、读取失败，也不是刷新/服务旧版本问题。

**建议修复：** 引入唯一 `canonicalTemplateRef()`，主指令和规则统一把 Library 名称、ID、版本、文件、Deck 用途规范成引用对象。md、预览、JSON 都从同一个对象读，不在三处分别猜字段名。新增真实 Library 字段夹具，至少检查 ID、标题、文件及正文；不能只用测试里的 `id/title` 手工对象，否则会继续漏掉生产数据格式。

### ② 补充规则为“无”，md 显示“未选择补充规则”

这两个显示是一致结果，来源确实是 Library，但是 `rule` 列表为0。不是“规则输入框没有填”，也不是你模板配置区的勾选失败。

你说的保存文件中的章节实际是“Library 补充规则（按用户选择顺序）”，并非“Library 补充规则”。如果要使用，先给某个一般模板设置 Deck 用途=`rule`，再到独立 Deck 区勾选；想把它当主任务指令，则改用途=`llmInstruction`，不要设成规则。

**建议修复：** 保留显式选择的规则栈；在 Deck 区显示三种用途的统计和模板配置区的用途说明，避免用户混淆。若增加“把模板配置的选中项加入 Deck 规则”的快捷操作，只允许对明确 `rule` 的模板加入，并显示实际加入数量；不要把所有普通模板自动塞进规则。

### ③ 保存后只追加 md，没有追加 json

这是代码明确行为，不是 parser 自动丢掉 JSON，也不是 journal 容量限制。

`deckOutput.js:73` 发送 `UPDATE_JOURNAL` 时只传：

```text
fileName = b.mdFile
filePath = prompt/.historylog/<md文件>
```

父页面 `prompt.js:177-186` 每个节点调用一次 `updateNodeJournal`；`panel.js:426-449` 只调用一次 `addJournal(node, relativePath)`。所以当前实现就是“两个文件保存成功，journal 只登记 md”。

**建议改为成对引用：** pair 保存成功后同时发送 md/json 两个相对路径，父页面逐条调用现有 `addJournal`，保持去重、格式错误保护和保存前确认。journal 的 v2 数组已经允许两个字符串引用，不必新增格式字段。展示时分别标明 MD/JSON，点击可打开对应文件。

这不是再改 pair 文件写入，而是补全项目中的引用登记。仍必须点击主页面保存，journal 才会持久化到 todo；保存成功的 Toast 要明确提示这一点。

Deck JSON 自身的 `structure.nodes[].journal` 是生成时快照，**不应在该 JSON 保存后再追加自己的 md/json 引用**。否则会变成自我引用、改变已保存文件内容或产生循环来源。真正应更新的是当前 todo 节点 journal；下次 Deck 再生成时自然读取两条历史引用。

## 5. “无诊断”是什么意思，为什么还需要诊断

预览的“无诊断”来自 `deckOutput.js:38`：它把范围快照、指令/规则读取校验和 `validateContentFramework()` 结果合并；没有条目就显示“无诊断”。保存 md 的“诊断与待补 / （无诊断）”来自 `deck-framework.js:401-403`，同样是没有条目，不是诊断功能停用。

当前3个纳入节点在下列检查中确实通过：有合法 ID、非空标题与正文、所需字段存在、祖先不携带正文、取消整子树为空、主指令存在、范围没有阻断。因此当前空诊断数组是可信的格式检查结果，不表示“所有研究内容正确”。

当前诊断范围：

| 诊断类别 | 检查内容 | 缺失时 |
|---|---|---|
| 结构与选择 | 无导图/无选中/格式错误、重复ID、选中节点失效 | 阻断生成 |
| 范围与取消 | C 整子树、祖先 contextOnly、排除节点是否夹带正文/Journal | 阻断非法状态，C 本身只记录提示 |
| 内容提示 | 空正文、空标题、P 位于章层 | 当前非阻断提示 |
| 规则与大小 | 主指令/规则读取失败、用途不匹配、空规则、规则及Deck大小 | 按规定阻断或警告 |
| 阶段边界 | 出现 brief、叙事、视觉、layout 等阶段B/C字段 | 阻断阶段A泄漏 |

尚未充分诊断的内容：

1. priority/status/date/estDays 非法或类型不正确的语义问题。
2. `created + estDays` 不可判定时，没有进入正常输出的未知逾期状态；缺失元数据还被赋予默认值，容易掩盖问题。
3. 主指令引用字段是否完整、md/json/预览是否一致，现有校验没覆盖。
4. 待补是否附带原因、影响、来源或解决动作，当前主要靠LLM解释。
5. Journal 相对路径是否存在、知识清单是否属于本次项目/子树，当前没有预检。
6. 选中分支只做分支框架，主指令却要求“完整底稿”，范围用途没有被显式声明。

md 中保留“诊断与待补”有两个目的：**让后续 LLM 知道哪些内容不能编造，让人知道哪些输入需要补**。它应输出有理由的待补，而不是笼统的 `{{待补}}`。格式无问题可以显示“无结构/输入诊断”，仍保留一份语义质量检查结论，避免“无诊断=无质量风险”的误解。

实际例子：当前 `created=2026-12-19`、`estDays=0`，生成器按零天工期计算，结果出现“超期3天”。这是算术结果，但“0”是否为“没估算”、是否按本地日期、计算时间是什么，当前产物没有解释。建议区分“0天明确工期”“未知工期”“非法工期”，保存 `asOf` 和时间口径，再解释超期风险。

## 6. 交付产物评估与改进方案

### 产物规模与内容判断

当前产物不是大量无限制膨胀：主指令约5KB，md 8KB、JSON 13KB，3个选中节点及1个祖先定位，知识清单在当前bundle只有1条。**重复的指令、结构、规则在 md/json 中分别服务人读与机器导入，是预期设计，不建议为了“精简”删掉可复现证据。**

你前一轮预览中的691个文件路径与当前bundle不同。实际保存文件的时间为 `20261223001525`，而引用预览文件名含 `20261222235025`；那是两次不同生成。不能据此判定同一次确认保存把691静默改成1。当前bundle知识清单确实只有1条，问题在于清单是否与本次任务有关，以及大批路径是否应进入md，而不是这两个数量必须相同。

评价可以分成四层：

| 层面 | 结论 | 影响 |
|---|---|---|
| 双文件保存/不覆盖 | 已实现且正常 | 当前不需要重建保存协议 |
| 引用元数据 | 存在真实字段名Bug | 下游可读性受影响，需修复 |
| 作为中性内容框架 | 基础结构保留成功，但任务/交付范围、规则来源、未知元数据表达不够清楚 | LLM可能把“分支框架”理解成“全项目底稿”，把零工期当事实 |
| 作为最终研究底稿 | 当前不是，也不应在阶段A直接生成 | 没有读取知识正文、没有调用LLM，受众/叙事/页数/视觉按约定不在本阶段 |

当前检查树中的“第二章事实B”“第一节事实B1”“这是一个提示P.2”是演示性正文，不能据此评价真实研究的结论准确性。对真实研究，框架必须保留来源与待补；空节点缺少事实不能被生成器替用户编造。内容很细却不明确、缺漏或事实错误，需要分别检查输入事实、主指令、范围和知识文件，不能靠增加长篇通用套话解决。

### 主指令的任务定位与md文件头互相矛盾

`js/deck-framework.js:368` 固定写入：

> 本文件只整理内容框架与写作要求，不生成完整底稿，不是 PPT/演示稿。

你实际选中的主指令，`prompt/template/内容框架→完整底稿-1.0.0-20261219.md:3` 则要求：

> 把用户提供的 Deck 内容框架整理成一份完整、可继续编辑的底稿……而不是思维导图、摘要、目录或幻灯片。

主指令第11行还明确允许只上传部分文件，并要求缺资料时保留待补，不编造内容。所以“完整底稿”应理解为按已收集的事实与范围尽可能完成，并不允许自动补齐其他章节。

当前阶段A只生成md/json输入包，没有调用LLM，因此本次产物没有真的执行成完整底稿。矛盾在**输入包文件头与主指令对下游任务的声明**：下游模型可能读到相反的任务定位，无法判断应只做框架，还是完成底稿。

修复时D4应明确：md/json是内容框架包，也是主指令的执行输入；主指令可以要求生成底稿，但必须写明“底稿是后续执行产物，不在本次成对文件中自动生成”。文件头应声明“本次保存输入框架；按主 LLM 指令，使用已收集事实和附上的知识文件生成后续底稿”。若选择全树，就声明项目收集范围；若选择分支，就声明本章/本任务收集范围。不能为了消除文字矛盾而删除用户已经选中的完整底稿指令，也不能把技术头改成允许补造缺失事实。

### 现在可确认的四个具体问题

1. **指令引用投影错误。** md/预览把 `undefined` 展示给人和下游LLM；JSON本身却保存了真实引用。
2. **任务定位与范围承诺不明确。** md文件头声明“不生成完整底稿”，选中主指令却要求“完整底稿”；当前数据又仅包含“B第二章”子树及“总研究”祖先定位。若用户要完整研究，应选择全树；若只写本章，应明确“本章框架输入/后续本章底稿”，不能把未收集的其他章当成缺失事实再编造。
3. **规则入口不易理解。** 普通模板勾选不进入Deck，空规则区没有解释；主指令和规则选择不够醒目。
4. **质量风险没有显式表达。** 零工期默认值产生逾期、未知字段、空待补、Journal/知识清单关系没有足够诊断；缺字段不等于事实已完整。

### 建议采用分阶段的修复，而不是现在就推倒整阶段

**推荐方案B：先修真实缺陷，再改进中性框架契约；保持阶段A边界不变。**

| 批次 | 修复/设计 | 门槛 |
|---|---|---|
| B0：生成前一致性与可用性 | 统一canonical引用；主指令/规则/预览/md/json同源；用途说明与空规则提示；双journal引用；增加真实Library夹具回归 | 先完成；Mac按当前B1清单复测，不宣称B1完成 |
| B1：质量与范围契约 | 明确 `selected-subtree` / `full-tree`；只在收集范围统计并写明统计范围；保留 children/Level/LevelOrder；明确未知工期/asOf；结构化诊断及带原因待补；知识清单显示范围、来源、选择理由与数量确认 | 在现有v1上做兼容增量，不引入brief/叙事/视觉/layout |
| B2：人读框架与机器审计分离（以后可确认） | 生成更清晰的中性LLM输入md + 可复现审计json；指令、项目上下文、节点任务、事实、知识清单分层，支持摘要/完整清单切换 | 若升级schema/2，需保留旧v1历史读取/验证，另出迁移与Mac清单 |

`selected-subtree` 只是解释当前数据，不是把Deck改成按受众裁PPT。其他分支不自动收集，不偷偷补充项目事实。若以后需要“项目全局背景+本次分支底稿”，应显式增加范围与项目简报入口，不能为未知祖先编造正文，也不应提前做Deck Studio阶段B。

知识清单691条可以仅保留在机器审计JSON的完整清单中，md只显示数量、文件类型分布、已确认上传文件和必要清单摘要。但这会改变可读入口与可复现规则，建议作为B2选项，不未经确认直接删。当前JSON/v1和md的结构证据仍应保留；不能为了省长度破坏来源定位。

### 需要你确认的方案选项

可以先回复 `采用B，按以下选择实施`，也可逐项修改：

1. **引用修复D1：** A 统一canonical引用并补真实字段测试（推荐）；B 只在md/预览补别名读取；C 暂不修。
2. **选择流程D2：** A 保持独立选择，加强说明与空规则入口（推荐）；B 增加“从模板配置加入 Deck 规则”快捷按钮；C 两处共用选择状态。B1已确认的隔离原则应先说明，不能静默合并。
3. **journal D3：** A 保存成功追加md+json两条、现有数组去重（推荐）；B 只加一个成对对象条目（需扩journal格式，暂不建议）；C 继续只md。
4. **任务定位与范围D4：** A 统一为“保存输入框架→按主指令生成后续底稿”，显式声明全树/分支收集范围，只按已有事实完成本范围（推荐，保留你选中的完整底稿指令）；B 保持“只整理框架”的md文件头并改成框架类主指令，完整底稿生成另走功能；C 将文件头改成“本文件就是最终完整底稿”，由阶段A直接负责成品（不建议，改变当前W1分工）；D 默认自动收集全树（不建议，会扩大隐私和知识输入范围）。
5. **诊断D5：** A 强校验加非阻断质量提示，未知字段不填造（推荐）；B 保持当前校验；C 把所有空正文/元数据缺失直接禁止生成（过严，可能阻止中性框架）。
6. **元数据D6：** A 0天明确工期、未知另状态、记录asOf与时区（推荐）；B 0按未知处理；C 保留现有零天默认。
7. **知识清单D7：** A 当前全部路径/大小清单，md确认数量，不读取正文（推荐保守选项）；B md仅数量与类型摘要、JSON完整清单；C md只显示精选上传文件、JSON完整清单。
8. **产物路线D8：** A 只修Bug，结构契约留后；B 当前v1兼容增量并完善范围/质量契约（推荐）；C 升级content-framework/2和双投影重构（需要另确认迁移与验收）。

在你确认前，本轮不实施，也不修改已生成的md/json或用户journal。后续每批都须同步开发计划、README/AGENTS和验证清单；Mac全部验收通过后才继续D4/D5。

## 7. 代码结构整理：建议先分资源边界，不先搬用户数据

日期：2026-12-23，本轮新增只读盘点。所有临时文件均位于项目根 `tmp/`，未迁移源码或数据。

> **2026-12-23 11:20 更新：** 本节 R1/R2/R3 的目录方案已由第 9 节（R2，逐项映射）取代；本节第 7 节的盘点与路径引用范围仍有参考价值。

### 目录规模与当前命名的问题

当前根目录包含5个前端入口HTML、`server.js`、`extension.js`、59个`src/`模块（其中共享层12个、页面层47个）、7个`js/`经典脚本/CommonJS模块，以及Library配置、默认模板、4套导图框架。`prompt/template/` 当前有16个MD，Library实际注册15条，另一个是未被引用的`test.md`。`templates/frameworks/` 有14个文件：索引、schema及4套框架的JSON、outline、README。根目录另有45个Markdown文档，开发计划和验证文档会持续增加。

| 当前内容 | 实际用途 | 是否用户可写数据 |
|---|---|---|
| 根目录5个HTML、`src/`、`styles/`、`assets/` | 浏览器应用及宿主入口 | 否 |
| `js/parser.js` 等共享格式/纯逻辑 | 浏览器经典脚本与宿主CommonJS共用 | 否；不能只为目录整齐而改成不兼容ESM |
| `server.js` | HTTP接口、静态服务、用户数据读写 | 代码否；运行时在WORK_DIR写todo/prompt/logs |
| `prompt/promptTemplateConfig.json`、`prompt/promptTemplateLibrary.json`、`prompt/template/*.md` | 用户Library配置、条目注册、正文文件 | **是**；导入/编辑会写入WORK_DIR |
| `prompt/.historylog/*.md|json` | Builder/Deck实际产物、节点journal指向的文件 | **是，且已有历史数据** |
| `todo/*.md`、`todo/.bak/*` | 用户导图及历史备份 | **是** |
| `templates/frameworks/*` | 项目自带、可实例化为新todo的导图任务骨架 | 当前只读；不是WORK_DIR用户数据 |
| 根目录开发Markdown、`docs/` | 规划、验证、历史记录 | 否 |
| `tmp/`、`logs/`、`node_modules/`、`dist/`、`release/`、`obsidian-dist/` | 临时/日志/依赖/构建产物 | 不属于交付源资产 |

这里真正应整理的是**不同职责混在一起，以及命名太泛**，不是“所有模板都应该放进不同目录”。`prompt/template`和`templates/frameworks`分别代表用户Library正文资源与内置框架，根本不是一个目录的复数拼写问题。

### 主指令为什么可以留在普通模板目录

`llmInstruction`、`general`、`rule`是Library条目的用途，不是三种独立文件格式。`promptTemplateDeckRole`可以随编辑在它们之间切换；物理上分成`instructions/`、`rules/`、`templates/`后，每次改用途就要移动文件、改`promptTemplateContent.file`、处理已有Journal，还会增加重复内容风险。当前同目录存放并无读写缺陷，难理解主要是用途没有在路径和界面概念上说明。

**建议保留Library正文统一存放，按角色显示、筛选、说明。** `resources/library/templates/`可以是默认资源的清晰复数名称，但不把内部主指令再搬成另一类文件。框架里的`outline.md`、`README.md`是同一框架的说明投影，也不是Library模板。

### 推荐目标：源码入口不变，内置资源与工作目录分开

这不是一次迁移所有目录的最终形态，而是低风险、以后能继续扩展的边界：

```text
VibeCodingSOP/
├── index.html 等5个入口           # 保留当前应用入口及URL
├── server.js / extension.js       # 宿主入口，暂不移动
├── js/                            # 经典脚本/CJS共享格式与纯逻辑
├── src/
│   ├── core/
│   └── pages/                     # 5页应用，保留现有模块布局
├── styles/ / assets/              # 浏览器样式、图标、第三方资产
├── resources/                     # 只读的打包源资产，不是WORK_DIR
│   ├── library/
│   │   ├── config.json
│   │   ├── library.json           # 精选默认条目，不用用户整个库替代
│   │   └── templates/             # 统一正文；角色仍由Library字段控制
│   │       └── ...
│   └── frameworks/
│       ├── index.json
│       ├── framework.schema.json
│       └── <稳定框架id>/framework.json / outline.md / README.md
├── prompt/                        # WORK_DIR用户Library，兼容旧路径
│   ├── promptTemplateConfig.json
│   ├── promptTemplateLibrary.json
│   ├── template/                  # 旧用户引用仍可解析；以后可再迁templates
│   └── .historylog/               # 本阶段不搬家，保护既有journal
├── todo/ / logs/                  # 用户数据、备份、运行日志
├── docs/
│   ├── architecture.md            # 三类根、资源映射、模块边界
│   ├── plans/
│   ├── validation/
│   └── archive/
└── test/                          # 现有10个显式测试入口，暂不因目录改名拆散
```

`resources/`随插件发布，属于默认模板与代码资产；`prompt/`、`todo/`在宿主里位于WORK_DIR，可由用户修改。新安装时把默认资源复制为宿主工作目录的Library；不直接修改`resources/`里的默认文件。独立开发模式当前`WORK_DIR`就是项目根，所以两者同时可见，但仍必须分清“读默认源”与“写用户库”，不能在启动时把用户库覆盖成默认库。

### 默认资源的部署映射

| 打包源 | 宿主默认落点 | 目的 |
|---|---|---|
| `resources/library/config.json` | `WORK_DIR/prompt/promptTemplateConfig.json` | 保留现有用户API与旧文件布局 |
| `resources/library/library.json` | `WORK_DIR/prompt/promptTemplateLibrary.json` | 发布明确审核过的默认条目，不附带测试库 |
| `resources/library/templates/<文件>.md` | `WORK_DIR/prompt/template/<文件>.md` | 保持默认条目的MD引用可直接读取 |
| `resources/frameworks/**` | 包内`frameworks/**` | 规范化框架入口，不再保留双重`templates` |

默认库中的`promptTemplateContent.file`按**运行时相对路径**写；默认正文虽然保存在`resources/library/templates/`，复制到WORK_DIR后仍使用旧`prompt/template/`引用。这样不需要同时迁移所有用户Library和历史链接。

`js/library-defaults.js`当前从插件自带`prompt/promptTemplateLibrary.json`补缺失主指令。调整后应改为从`resources/library/library.json`读取默认条目，并确保它引用的MD已复制到当前WORK_DIR。只补缺失项、不覆盖用户修改的既有行为保持不变。

当前发布暂存直接复制项目用户Library和所有`prompt/template/*.md`。新方案改为从明确的默认资源白名单复制，不打包测试条目、用户自建模板、HistoryLog、todo或备份。这会改变“必需文件清单”的数量，不能为了维持历史33这个数字把用户测试数据继续塞进包。

### 框架路径改名的影响范围

建议把源码目录`templates/frameworks/`整理为`resources/frameworks/`，静态URL相应整理为`/frameworks/`。4套框架的ID、变体ID、节点ID、schema版本都保持不变，已有实例化todo不需要换ID。已经生成的Deck/HistoryLog内容仍保留旧来源记录，不应因为搬家修改历史产物。

需要同步以下位置，缺一处就可能出现“框架加载中”“404”或旧页面白屏：

| 文件/位置 | 要同步的内容 |
|---|---|
| `src/core/frameworks.js:2-8` | 框架静态根、路径校验和索引读取地址 |
| `src/pages/main/frameworkManager.js` | 框架管理显示的源路径、打开源文件、复制路径、文档提示 |
| `index.html`、相关弹窗/样式 | 旧`templates/frameworks`说明及路径提示 |
| `scripts/build-obsidian.js:44-52` | 框架复制源与包内目标 |
| `scripts/build-vscode.js:22-62` | 暂存白名单与框架复制路径 |
| `package.json.files`、`scripts/check-package-assets.js:70-113/123-130` | 必需框架资产、默认Library引用及禁止打包路径 |
| `vite.config.mjs` | D4接入时需要把新框架静态资产纳入构建；不能只复制现有`assets/styles/js` |
| `test/framework-instantiate.test.js`、`framework-modal.test.js`、`package-assets.test.js`等 | 路径夹具、索引URL、包内存在性断言 |
| 开发计划、README、AGENTS、框架说明 | 当前路径与历史文档区分；历史报告原样记录当时的路径 |

`src/core/frameworks.js`只读静态框架资产，不访问WORK_DIR。框架源目录搬家不等于开放用户框架编辑，也不应顺手新增写入接口。

### 不建议现在一起迁移的用户数据

`server.js:8-12`区分插件代码目录`BASE_DIR`与用户数据根`WORK_DIR`；`:62-68`由WORK_DIR派生todo、prompt、备份、模板及日志目录。只把源码目录整理得更整齐，不需要改动这些数据根。

迁移`prompt/template`到`prompt/templates`，或迁移`prompt/.historylog`到统一History目录，会涉及三类引用：

1. Library每条的`promptTemplateContent.file`。
2. todo节点journal中的字符串，以及历史Deck的节点/journal快照。
3. 工作区知识清单、HistoryLog打开入口、迁移工具导出/导入/链接重写/doctor/rollback。

文件名净化、路径穿越保护、NFC大小写冲突、备份引用、旧版本兼容也会受影响。**最稳妥的安排是本阶段只迁源码默认资源，保留用户Library与HistoryLog旧路径；用户数据目录变更另出带恢复步骤的迁移方案。** 不必为了追求完全对称而一次性改完。

### 已发现的仓库维护风险

`.gitignore`当前写的是`prompt/.history/*`，实际目录是`prompt/.historylog/`。当前Git索引里已有历史md/json及真实todo；`todo/.bak`被忽略，不代表历史产物也不进Git。清理时必须先区分源码、默认样例、真实用户数据，不能使用`git clean`、`git checkout -- prompt todo`或删除用户WIP。

已有未提交todo修改、新增总研究及Deck产物、删除测试todo等改动，整理时应先做独立基线备份并保留Git状态。只改变文件跟踪策略时，可以用保留工作文件的索引调整，但必须逐项批准，不能为了“干净仓库”删除真实资料。根目录开发文档可以归档，当前状态入口和验证清单保留可操作链接；移动后统一校验相对链接。

### 三个整理方案的风险与工作量

以下为粗略开发估计，包含实施、代码路径扫描、自动测试及必要文档同步，不含尚未确认的Deck修复、D4或D5；实际耗时受Mac宿主验收与数据数量影响。

| 方案 | 范围 | 数据迁移 | 风险 | 工作量 |
|---|---|---|---|---|
| R1（推荐） | 增加只读`resources/library`默认资源边界；框架目录从`templates/frameworks`改为`frameworks`；明确默认资源部署映射；暂留`js/src/pages`旧入口 | 不改用户todo/Library/HistoryLog | 中：资源白名单、默认库去测试数据、三宿主静态URL需同步 | 约2–4个开发工作日，另Mac两种宿主约0.5–1天验收 |
| R2 | 在R1基础上，把WORK_DIR Library/模板正文迁到规范化`library/`目录，更新库引用，保留旧引用兼容 | 需迁移用户Library及备份；若继续兼容旧Journal，则不必先重写todo | 高：多宿主目录、所有历史引用、迁移回滚 | 约3–5个开发工作日，另1–2天验证/迁移演练；不应提前当作已保证 |
| R3 | 把HTML/src/js整体改成统一前端包，或完整移动todo/HistoryLog/备份/日志目录 | 整个数据根迁移 | 高：宿主入口、Vite产物、所有Journal、归档工具与旧安装都要改 | 至少5–10个开发工作日或更多，包含完整迁移及恢复验收 |

不建议为了目录美观而直接做R3。R1解决当前混淆，并为默认资源独立发布建立基础；后续若确需Library目录规范化，可在阶段A完成、用户数据导出稳定后做R2。`src/core`与`src/pages`是已有职责划分，不需要把所有模块重新包成不熟悉的层数。

### 建议的实施顺序与验收门槛

1. **先冻结基线与诊断。** 记录Git状态、Library每条的ID/角色/路径、MD数量及字节哈希、4套框架ID与路径、todo及备份/HistoryLog文件清单。重复文件也要保留，不把最新Library的15条直接替代所有历史库。
2. **只建立新默认资源与映射。** 先生成默认库，明确哪些是项目内置主指令和普通模板，哪些是用户测试模板。发布资源从白名单读取，不复制整个用户目录。
3. **迁移源码框架路径。** 稳定ID不变，保持schema与实例化行为；同时修改浏览器读取、宿主复制、打包校验及夹具路径。默认Library复制与框架路径迁移可一起验收，但数据目录不动。
4. **执行路径残留检查。** 除`git grep`外，还要扫描新增未跟踪文件、HTML/JSON引用、动态静态URL、包内清单和绝对路径。对路径用NFC归一化，不能只确认某个开发机URL200。
5. **先Windows自动测试，再Mac验收。** 先跑完整10个显式测试入口，再分别构建/检查VS Code VSIX和Obsidian目录；真实包必须含内置主指令、全部默认MD、4套框架，不得含用户todo/HistoryLog/备份。Vite仍为D4接入范围，不能把“当前未接D4”误写成已经接入。
6. **Mac双宿主保留旧用户目录。** 用新包启动旧WORK_DIR，验证原有Library仍可编辑、主指令读取、旧Builder/Deck保存、框架新建、M2源路径、Journal打开、旧历史/备份与迁移工具；新装工作目录另外测首次复制默认资源。
7. **失败回滚。** 源码改动回退到迁移前包；用户库/默认库变更先备份，失败恢复原文件与索引；只使用`tmp/`中的唯一测试目录演练，不触碰真实用户数据。恢复成功后再次构建，未通过前不进入D4/D5。

### 本次结构方案需要确认的选择

**推荐R1：先把默认资源从工作目录中分离，框架路径去歧义，保留用户数据和现有应用入口。**

- 选择R1：按上述清单整理默认资源、框架目录和文档引用，Mac验收后再继续阶段A其他工作。
- 选择R2：先按R1整理，再单独设计/演练用户Library目录迁移，不直接动HistoryLog。
- 选择R3：需要另出宿主入口、Vite产物和完整数据迁移方案，不能作为普通目录改名实施。
- 暂不整理：保持当前路径，但应尽快补齐默认库/用户库分离和资源用途说明，避免后续发布继续把测试模板带入包。

结构整理与Deck功能修复、schema升级应分别设验收门槛，避免把“目录改名、规则任务定位、历史迁移”混在一个不可回滚的批次里。用户确认后，才进入代码迁移；当前诊断与盘点不改变任何源码或数据。

## 8. 2026-12-23 第二轮问答：统一选择、角色可见性、Module 来源、1.0 终极结构与交付

**前提变更：** 项目为 1.0，没有旧用户，`todo/`、`prompt/`（含 Library 与 HistoryLog）、`logs/` 等运行数据与日志可以整体清理重建。因此第 7 节的“旧用户引用仍可解析”“以后可再迁 templates”等兼容性顾虑降为最低，结构按终极目标一次到位，不做双路径、不做迁移工具兼容。本轮仍只读核对与改文档，未改功能代码、Library、todo、HistoryLog 或已生成产物。

新增核对对象：`prompt/.historylog/总研究-总研究-20261223093336-Deck.md` 与同名 `.json`（bundle `deck-1797994536830-*`，主指令 p-15，3 个规则模板 p-7/p-9/p-11，Module 专题=独立专题章“有道”）。当前 Library 16 条：1 条 `llmInstruction`（p-15）、3 条 `rule`（规则模板tst / tst2 / tst3）、12 条 `general` 或缺省。第一轮的 `undefined` 问题仍未修复，新的 md 中主指令与 3 条规则的标题全部是 `### undefined`。

### 8.1 问题一：为什么主指令与规则不能放到“模板配置”里选？

#### 事实：两个区域共用同一个数据源，但不共用同一份选择

| 区域 | 状态 | 语义 | 使用方 |
|---|---|---|---|
| 模板配置 | `S.selectedTemplates` | 按列表顺序整合进 Prompt 包的**无角色材料集合** | `selected.js`（列表/上下移/移除）、`template.js`（模板整合文本）、`builder.js:99`（Builder-md/json 的 `templates` 数组） |
| Deck 规则来源 | `S.deckSelection` | `{instructionTemplateId（恰好 1 个）, libraryRuleTemplateIds（有序）, moduleMode}` | `deckRules.js`、`deckOutput.js`、`js/deck-framework.js` |

`模板配置` 的已选列表只显示 名称/类型/标签/ID/版本（`selected.js`），**没有 Deck 用途列**；Library 卡片才有角色徽标（`src/pages/prompt-library/render.js:376-377`）。所以从用户角度看，同一个模板列表在两个区域里长得一样、含义却不同，这正是混淆的根源。

#### 结论：可以放在一个区域，但不能共用一份选择状态

“三者是一类资源”指它们都来自 Library、共用正文目录；但**在 Deck 里它们的角色与数量约束不同**。如果把两处合并成一个勾选列表，会同时破坏五个已确认约束：

1. **角色歧义：** 勾选一个 `general` 模板，Deck 无法判断它是主指令、规则还是忽略；任意一种处理都会让用户意外。
2. **数量约束：** T3A 要求主指令恰好 1 个；多选列表无法保证“恰好一个主指令”。
3. **顺序语义：** Deck 规则顺序即优先级；Builder 列表顺序只是 Prompt 包材料顺序，两套顺序互相覆盖没有意义。
4. **默认为空：** Q5 要求 Deck 规则默认不选、不默认全选；Builder 勾选会被带进 Deck，等于隐式默认。
5. **静默副作用：** 在 Library 改用途后，已勾选的模板会静默进入/退出 Deck，用户没有确认机会。

#### 解决方案

| 编号 | 方案 | 做法 | 评价 |
|---|---|---|---|
| D2-A | **合并区域、保持独立状态（推荐）** | 把“模板配置”与“Deck 规则来源”合成一个“Library 模板与 Deck 规则”区域，内分两个子页签：“Prompt 包（Builder-md/json、模板整合）”与“Deck 规则栈”。每行显示 Deck 用途徽标。Deck 页签分三组：主指令（单选）、规则（有序勾选）、一般模板（默认折叠，注明“不进入 Deck，如需使用请在 Library 改用途”）。两页签各自显示“独立选择，互不影响”的说明。 | 不改变任何已确认约束，只消除界面重复；改动集中在 HTML/CSS + deckRules/selected 渲染 |
| D2-B | 单一“角色感知”列表 | 在“模板配置”行内设置用途，勾选即进入 Deck：唯一勾选的 `llmInstruction` 作主指令，勾选的 `rule` 按列表顺序作规则 | 旧 Builder 的 Prompt 包也会带上规则/主指令模板，改变 1B 语义；仍须解决“恰好 1 个”。只有先决定停用/拆分旧 Builder 才值得考虑 |
| D2-C | 两处共用 `selectedTemplates` | 直接读取同一数组 | 破坏 Q5/T3A，不推荐 |

另可增加“把模板配置中的选中项加入 Deck 规则”快捷按钮，但**只对明确 `rule` 的模板生效**并显示实际加入数量；普通模板仍需先在 Library 改用途。

### 8.2 问题二：general 为什么“不自动进入 Deck”？为什么在交付 md 里看不出区别？

#### 设计初衷（B1/Q5/Q6）

主指令不再是固定全局指令块，而是“Library 中的一条模板”（Q6）。Deck 对 LLM 的输入只有两种角色：

| 角色 | 对下游 LLM 的含义 | 数量 |
|---|---|---|
| `llmInstruction` | **任务定义**：做什么、交付什么结构、如何检查 | 恰好 1 个 |
| `rule` | **约束**：写作、研究、引用、质量上必须额外遵守什么，顺序即优先级 | 0..N，显式选择 |
| `general` | 旧 Builder / Prompt 包的材料（例如“需求分析”模板） | 不属于 Deck 任务，默认不使用 |

如果 general 自动进入 Deck，会出现：任意模板都可能被 LLM 当作任务指令（“恰好 1 个主指令”失效）；需求分析类材料被误当成写作约束；没有声明过的优先级；用户勾选 Builder 模板时无意把旧材料送进研究框架。因此默认隔离是**有意的安全设计**，不是遗漏。要用某个 general 模板，应先在 Library 把用途改成 `rule` 或 `llmInstruction`。

#### 为什么 md 里看不出区别

- **general 根本不出现在 md 中**，所以“看不出”是正确的；它只出现在 Builder 产物里。
- `llmInstruction` 出现在 `## 主 LLM 指令模板`，但标题/ID/文件都显示 `undefined`（第一轮 D1 的引用字段 bug），整块看起来像一段无名正文。
- `rule` 出现在 `## Library 补充规则`，标题同样是 `### undefined`，正文平铺，没有任何“这是约束、如何使用”的说明；LLM 与人只能看到三段文字，分不清哪段是任务、哪段是约束、来自哪个模板。

实际 md 证据（20261223093336）：第 14-20 行主指令 `### undefined`、`- ID：undefined；文件：—`；第 147 行起 `## Library 补充规则（按用户选择顺序）`，三条 `### undefined`。

#### 更好的方案

1. **必做（随 D1）：** canonical 引用修复后，md 顶部加“执行说明”三段：①先按“主指令”完成底稿；②再按顺序遵守“规则”1..N；③结构、节点事实、范围与取消策略始终优先，规则不得重排或改写事实。
2. **必做：** 每块标题带角色与来源：`### 主指令：内容框架→完整底稿（p-15）`、`### 规则 1/3：规则模板tst（p-9）`；预览弹窗显示同样信息。
3. **可选：** 在预览与“诊断”中列出“模板配置已选、但未进入 Deck 的 general 模板：N 个”，并提供“在 Library 改用途”的说明文字，帮助用户理解两者关系。
4. **不建议：** 自动把 general 塞进 Deck；或让 md 同一段既当主指令又当规则。

### 8.3 问题三：Module 专题的两个选项在哪里维护？

两个选项是 `appendix`（附录汇总，默认）与 `chapter`（独立专题章，原树章之后），**不是两个独立文件**，而是写在一处下拉、由逻辑模块解释：

| 位置 | 维护内容 |
|---|---|
| `prompt-optimization.html:126` | `<select id="deckModuleMode"><option value="appendix">附录汇总（默认）</option><option value="chapter">独立专题章（原树章之后）</option></select>` |
| `src/pages/prompt-optimization/deckRules.js:7` | 默认值 `S.deckSelection = { …, moduleMode: 'appendix' }` |
| `src/pages/prompt-optimization/deckRules.js:41` | 合法值校验，非法回退 `appendix` |
| `src/pages/prompt-optimization/deckRules.js:132/166` | 渲染下拉值、change 事件 |
| `src/pages/prompt-optimization/deckOutput.js` | `buildDeckPreview()` 把 `moduleMode` 传入 `buildContentFramework` |
| `js/deck-framework.js:218-231` | `buildModuleSummaries(snapshot, mode, now)`：按原树顺序聚合每个非空 Module，`mode` 写入汇总对象 |
| `js/deck-framework.js:397-399` | md 标题按 mode 输出“Module 专题汇总（附录）”或“Module 专题章（放在原树章之后）” |
| `styles/prompt-optimization.css`（`.deck-rule-row`） | 样式 |

关键代码：

```html
<!-- prompt-optimization.html:126 -->
<label for="deckModuleMode">Module 专题</label>
<select id="deckModuleMode">
  <option value="appendix">附录汇总（默认）</option>
  <option value="chapter">独立专题章（原树章之后）</option>
</select>
```

```js
// js/deck-framework.js:218-231
function buildModuleSummaries(snapshot, mode, now) {
  mode = mode === 'chapter' ? 'chapter' : 'appendix';
  var map = {}, order = [];
  activeNodes(snapshot, false).forEach(function(n) {
    var m = String(n.meta.module || '').trim();
    if (!m) return;
    if (!map[m]) { map[m] = { module: m, mode: mode, nodeIds: [], titles: [],
      statusCounts: {}, mainlineCount: 0, overdueCount: 0, conclusion: '{{待补}}' }; order.push(m); }
    …
  });
  return order.map(function(m) { return map[m]; });
}
```

`mode` 只影响追加页的标题与位置说明，**不改变原树结构**；P1 规定的“进度总览”“总结与复盘”与之独立。以后整理时建议把枚举集中到 `js/deck-framework.js` 导出的 `MODULE_MODES`，HTML 下拉由 JS 渲染，避免文案与值在四处不同步。

### 8.4 问题四：开发顺序（结构整理放在最前）

**推荐“结构先行”：** P1 代码结构整理排在任何 Deck 修复之前。原因：Deck 引用修复、交付包、Library 默认资源、Vite 接入、打包白名单都要改路径；先修 Bug 再搬目录会重复改同一批文件。1.0 无用户，不需要“先兼容后迁移”。完整阶段、工作量与门槛见开发计划第 25 节，这里只列顺序：

| 顺序 | 阶段 | 内容 | 门槛 |
|---|---|---|---|
| P0 | 基线冻结 | Git 状态、Library 每条 ID/角色、数据目录清单；确认可重置数据 | 记录留档于 `tmp/` |
| P1 | **代码结构整理（R2）** | 见第 9 节：`hosts/` 宿主入口、单一 `library/`（按角色分目录）、`frameworks/`、`todos/`、`historylog/`、`backups/`、打包与测试夹具同步；测试模板不进默认库 | 十文件测试全过；移走运行数据后首次启动补齐 Library；三宿主包资产检查 |
| P2 | Deck 交付与选择统一 | D1 canonical 引用、D2-A 合并区域、D3 md+json 双 journal、D4 任务定位、D5 角色可见性、D9 交付包 | 真实 Library 字段夹具；用户手动生成一轮 |
| P3 | 质量与范围契约 | 全树/分支范围声明、未知工期/asOf、结构化诊断与带原因待补、知识清单统计 | v1 兼容增量，不引入阶段 B 字段 |
| P4 | D4：Vite 多入口三宿主接入 | 独立 HTTP / VS Code / Obsidian 加载新产物 | 三宿主实机 |
| P5 | D5：全量回归 | 旧 Builder、保存/暂存/备份、Library、HistoryLog、消息链、三宿主 | 全清单通过 |
| P6 | Deck Studio P0（阶段 B） | 受众/叙事/页数；阶段 C 编译 | 另行立项 |

### 8.5 生成文件怎么交给大模型：从 `.historylog` 到“交付包”

**现状：** Deck 成对写入 `prompt/.historylog/`；要用 md 得在 HistoryLog 页点“导出”（`src/pages/prompt-historylog/index.js:151-162`，Blob + `a.download`），再上传给大模型。问题：多一步；下载落点由浏览器/宿主决定；md/json 与实际知识文件分离；VS Code webview 的下载行为与浏览器不一致；归档目录混入使用流程。

**方案 D9：归档与交付分离。**

| 部分 | 位置 | 说明 |
|---|---|---|
| 归档（不可变） | `WORK_DIR/historylog/<bundle>.md/.json` | 成对保存、bundleId、sourceHash；journal 指向这里；用于审计与复现 |
| 交付包（可重建） | `WORK_DIR/exports/<bundle>/` | `Deck.md`（主 LLM 输入）、`Deck.json`、`README.md`（上传步骤与文件清单）、可选 `knowledge/`（勾选的工作区文件副本 + 清单哈希）、可选 `<bundle>.zip` |

- **md 由 JSON 重新渲染**：交付时用当前渲染器从归档 JSON 生成 md，第一轮的 `undefined` 等格式问题在交付物里直接消失，**不修改归档文件**。
- **入口：** 预览弹窗“生成交付包”，HistoryLog 条目“交付”。按钮：打开导出目录（Obsidian `shell.openPath`；VS Code 扩展命令“在资源管理器中显示”+ 复制路径；独立浏览器显示路径 + 复制）、复制 md 到剪贴板。
- **隐私：** 只复制用户在“工作目录”里勾选的文件，复制前显示数量/大小确认；默认不复制 `.git`、`.env`、`node_modules` 等；md 仍只写路径清单（Q7 7W1 不变）。
- **可清理：** `exports/` 不写 journal、不备份，可随时删除或从 JSON 重建。

### 8.6 `.bak` 与 `logs` 怎么安排

| 数据 | 位置 | 规则 |
|---|---|---|
| 备份 | `WORK_DIR/backups/todos/`、`backups/library/`、`backups/historylog/` | 按目标分目录；`<原名>.<YYYYMMDDHHMMSS>.<原因>.bak`；保留数量沿用 `maxBackups`（默认 50）；Library/模板库保存前备份 |
| 日志 | `WORK_DIR/logs/server.log`、`client.log` | 原地不动；5MB 轮转保留 5 份（现有规则不变）；设置页增加“打开日志目录 / 清空日志” |
| 临时 | `tmp/` | 开发验证日志，Git 忽略 |

不再使用隐藏的 `todo/.bak`；`todos/`、`historylog/`、`exports/`、`backups/` 位于 WORK_DIR 下，Git 忽略、打包排除，可整体移走；`library/` 缺失时首次启动从包内补齐。独立模式下 WORK_DIR 即项目根，因此上述目录都位于项目根（见第 9.5 节）。

### 8.7 终极目录（R-final，1.0 无兼容包袱）

> **本节已由第 9 节取代。** 初版存在三个问题：目录树用 `test/ scripts/ tmp/` 一行缩写，被读成嵌套；没有逐项映射现有文件；`library/` 同时出现在 `resources/` 与 `data/` 下且未说明。第 9 节给出逐项映射与五个问题的直接回答。

### 8.8 决策清单（第一轮 D1–D8 + 本轮新增）

| 编号 | 选项 | 推荐 |
|---|---|---|
| D1 引用修复 | A canonical 引用 / B 别名读取 / C 不修 | A |
| D2 选择流程 | A 合并区域、独立状态 / B 角色感知单一列表 / C 共用状态 | A |
| D3 journal | A md+json 两条 / B 成对对象 / C 只 md | A |
| D4 任务定位 | A 输入框架→按主指令生成后续底稿，声明范围 / B 框架类主指令 / C 阶段 A 直接出成品 / D 自动全树 | A |
| D5 诊断 | A 强校验 + 非阻断质量提示 / B 现状 / C 缺内容禁止 | A |
| D6 工期 | A 0 天明确、未知另状态、记 asOf/时区 / B 0 按未知 / C 现状 | A **（2026-12-23 P3 已实施）** |
| D7 知识清单 | A md 全清单 / B md 摘要+JSON 全量 / C md 精选 | A（B 留作 B2）**（P3 已实施，另加排除统计）** |
| D8 产物路线 | A 只修 Bug / B v1 兼容增量 / C schema 2 | B **（P3 已实施，仍为 content-framework/1）** |
| **D9 交付包** | **A `WORK_DIR/exports/` 交付包 + 复制/打开 / B 仅“另存为”下载 / C 现状** | **A** |
| **D10 数据重置** | **A 重置并删除当前 todo/Library/HistoryLog/logs / B 先移到 tmp 保留一周再删** | **B（更稳，效果等同）** |
| **D11 终极结构** | **A 第 9 节 R2（逐项映射）/ B 只迁框架与 Library、宿主入口不动 / C 保持现状** | **A** |
| **D12 验收环境** | **A 当前 Windows 上三宿主验收 / B 保留 Mac 宿主验收** | A（用户可改） |

回复 `采用 8.8 推荐，按 P1→P2 实施` 即可；也可逐项修改。未确认前不实施、不清理数据、不修改已生成的 md/json。

## 9. 代码结构方案（修订版 R2）：当前每一项 → 目标位置

日期：2026-12-23 11:20。本轮重新盘点本机全部目录，**不再用缩写树**。用户约束：根目录无法归位的 md 文档、临时文件、日志**一律原地不动**，后期统一清理；本轮不删除任何文件。

### 9.1 当前结构盘点（只读，来自本机实际目录）

| 当前路径 | 文件数 / 大小 | 性质 | 说明 |
|---|---|---|---|
| 根目录 `*.md`（AGENTS、README 系列、约 40 个 VCSOP-*.md）、`LICENSE`、`.gitignore`、`.coze`、`.DS_Store`、`tmp.txt` | — | 文档 / 配置 | 规划、验证、历史记录 |
| `index.html`、`table-viewer.html`、`prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html` | 5 | 页面入口 | 主页面 + Table + Prompt 面板 3 个 Tab（Optimization / HistoryLog / Library） |
| `src/` | 59（core 12、pages 47） | 浏览器代码 | ES modules |
| `styles/`、`assets/`（含 `vendor/`） | 7 / 70 | 样式与静态资源 | 图标、marked、Tabulator |
| `js/` | 7 | 共享代码 | parser、deck-framework、framework-instantiate、library-defaults、config、toc、utils |
| `server.js`、`extension.js` | 2 | 宿主入口 | 独立 HTTP / VS Code |
| `obsidian/` | 3 | 宿主入口 | `main.js`、`manifest.json`、`styles.css` |
| `prompt/promptTemplateConfig.json`、`promptTemplateLibrary.json` | 2 | **Library 数据** | 分类配置 + 条目（16 条） |
| `prompt/template/` | 16 | **Library 正文** | 主指令、规则、一般模板混放，另有未引用的 `test.md` |
| `prompt/.historylog/` | 39 | **生成产物** | Builder / Deck 的 md/json |
| `todo/`（含 `todo/.bak/` 41 个） | 71 | **导图数据 + 备份** | 备份含 todo 与 Library 两类 |
| `templates/frameworks/` | 14 | **内置框架** | index、schema、4 套框架（framework.json / outline.md / README.md） |
| `scripts/` | 5 | 构建/维护脚本 | build-obsidian、build-vscode、build-release、check-package-assets、vcsop-data |
| `test/` | 10 | 自动测试 | npm test 的 10 个入口 |
| `logs/` | 2 | 运行日志 | server.log、client.log |
| `docs/` | 4 | 文档 | Obsidian 评估、PP Module 旧需求 |
| `tmp/`（415）、`dist/`、`release/`、`obsidian-dist/`、`node_modules/`、`.manus/` | — | 临时/构建/依赖 | 不进包、不进 Git |
| `package.json`、`package-lock.json`、`vite.config.mjs`、`config.json` | 4 | 工程配置 | — |

初版方案的问题：`test/ scripts/ tmp/` 是一行缩写，**不是嵌套**；没有逐项映射；Library 出现两处且未解释。下面重做。

### 9.2 目标结构（每一项标注来源）

```text
VibeCodingSOP/
├── *.md  LICENSE  .gitignore  .coze  .DS_Store  tmp.txt          # 原地不动（后期统一清理）
├── index.html  table-viewer.html  prompt-*.html (5)              # 原地：入口 URL 不变
├── src/  styles/  assets/  js/                                   # 原地：浏览器与共享代码
├── hosts/                                                        # 新增：宿主入口（原根目录 server.js/extension.js + obsidian/）
│   ├── server.js                                                 # ← server.js
│   ├── extension.js                                              # ← extension.js（package.json main 指向这里）
│   └── obsidian/                                                 # ← obsidian/（main.js、manifest.json、styles.css）
├── library/                                                      # ← prompt/（Library 部分），唯一 Library
│   ├── promptTemplateConfig.json                                 # ← prompt/promptTemplateConfig.json
│   ├── promptTemplateLibrary.json                                # ← prompt/promptTemplateLibrary.json
│   ├── llm-instructions/                                         # ← prompt/template/ 中 Deck 用途=llmInstruction 的 md
│   ├── rules/                                                    # ← prompt/template/ 中 Deck 用途=rule 的 md
│   ├── general/                                                  # ← prompt/template/ 中其余 md（一般模板）
│   └── snippets/                                                 # 新增：片段模板（第 10 节 Module 等；命名选项见 10.3a）
├── frameworks/                                                   # ← templates/frameworks/（去掉 templates/ 这一层）
│   ├── index.json  framework.schema.json
│   └── generic/ academic-research/ paper-reading/ book-reading/
├── todos/                                                        # ← todo/*.md
├── historylog/                                                   # ← prompt/.historylog/
├── exports/                                                      # 新增：交付包（D9）
├── backups/                                                      # ← todo/.bak/，按目标分目录
│   ├── todos/                                                    # 原 todo 备份
│   └── library/                                                  # 原 promptTemplateLibrary.*.bak
├── logs/                                                         # 原地（用户后期清理）
├── scripts/                                                      # 原地：与 test/ 是兄弟目录，不嵌套
├── test/                                                         # 原地
├── docs/                                                         # 原地（以后可放架构说明）
├── tmp/  dist/  release/  obsidian-dist/  node_modules/  .manus/  # 原地：临时/构建/依赖
├── package.json  package-lock.json  vite.config.mjs  config.json # 原地
└── AGENTS.md README.md …                                         # 原地
```

只新增 3 个目录：`hosts/`、`exports/`、`backups/`；只重命名/拆分 3 处：`prompt/` → `library/` + `historylog/`，`todo/` → `todos/`，`templates/frameworks/` → `frameworks/`。其余全部原地。

### 9.3 逐项映射表

| 当前 | 目标 | 原因 | 需同步的代码 |
|---|---|---|---|
| `server.js` | `hosts/server.js` | 宿主入口集中；根目录只留页面入口与工程配置 | `package.json.main`、`extension.js` 的 `require('./server')`、Obsidian 构建把 `hosts/server.js` 复制为插件根 `server.js`、`test/server.test.js`、`build-*.js` |
| `extension.js` | `hosts/extension.js` | 同上 | `package.json.main` 与 `files`、`check-package-assets.js`、`build-vscode.js` 白名单 |
| `obsidian/` | `hosts/obsidian/` | 三种宿主放同一层 | `build-obsidian.js`、`build-release.js` 源路径、`obsidian-lifecycle.test.js`、AGENTS/README |
| `prompt/promptTemplateConfig.json` | `library/promptTemplateConfig.json` | Library 唯一目录 | `server.js` `PROMPT_CONFIG_PATH` |
| `prompt/promptTemplateLibrary.json` | `library/promptTemplateLibrary.json` | 同上 | `server.js` `PROMPT_LIBRARY_PATH`、`js/library-defaults.js` 的 dest 路径 |
| `prompt/template/*.md` | `library/llm-instructions/`、`library/rules/`、`library/general/`、`library/snippets/`（按 Deck 用途；命名见 10.3a） | 用户明确要求：主指令、规则、模板不混放 | `server.js` 模板保存/改名/读取；`prompt-library/modal.js:260` 的 `./prompt/template/`；`deckRules.js` `templatePath()`；`template.js` 注释与读取；`check-package-assets.js` |
| `prompt/.historylog/` | `historylog/` | 生成产物与 Library 分开，去掉隐藏点目录 | `server.js` historylog 接口；`panel.js:433`、`builder.js:60/111`、`deckOutput.js:73` 的 `prompt/.historylog/` 前缀 |
| `todo/*.md` | `todos/*.md` | 与 `backups/` 语义分开 | `server.js` `TODO_DIR`、`/api/todo/*` 内部路径、`src/pages/main/*` 中路径显示 |
| `todo/.bak/` | `backups/todos/`（todo 备份）、`backups/library/`（Library 备份） | 备份集中、按目标分目录 | `server.js` `BAK_DIR`、`library-defaults.js` backupDir、`index.html:587` 文案、`vcsop-data.js` |
| `templates/frameworks/` | `frameworks/` | 消除 `templates/` 与 `template/` 并存 | `src/core/frameworks.js`（根、校验前缀）、`frameworkManager.js` 路径提示、`index.html:126`、`build-obsidian.js:51`、`check-package-assets.js`、`framework-*.test.js`、`package-assets.test.js` |
| `logs/` | 原地 | 用户要求先不清理 | 无（路径仍是 `WORK_DIR/logs`） |
| `scripts/`、`test/`、`docs/` | 原地 | 已是清晰职责 | 无 |
| 根 md、`tmp/`、`dist/`、`release/`、`obsidian-dist/`、`node_modules/`、`.manus/`、`tmp.txt`、`.coze`、`.DS_Store` | 原地 | 用户后期统一处理 | 构建/测试已排除 |
| — | `exports/` | 交付包（8.5 / 25.5） | 新增导出接口 |

### 9.4 五个问题的直接回答

**① `server.js` / `extension.js` 放哪里？** 放 `hosts/server.js`、`hosts/extension.js`，Obsidian 放 `hosts/obsidian/`。`package.json.main` 指向 `./hosts/extension.js`；Obsidian 构建时把 `hosts/server.js` 复制到插件根目录，`main.js` 的 `require` 不变。如果你更希望它们留在根目录（Node 入口习惯），也可选 B（只迁 `obsidian/`），但根目录会继续混放入口与宿主。

**② `prompt/` 移到哪里？** 拆成两部分：Library（配置 + 库 + 正文）→ `library/`；生成产物（原 `.historylog/`）→ `historylog/`。名称 `prompt` 与 Prompt 面板混淆，拆分后 `library/` 只放“模板库”，`historylog/` 只放“生成记录”。

**③ 为什么 library 分两处？** 初版把“出厂默认库”和“用户工作库”拆成了 `resources/library/` 与 `data/library/`，想表达“默认不覆盖用户”。这是过度设计，本版取消：**只有一个 `library/`**。开发/独立模式下它就是工作库；打包时 `library/` 作为默认库随插件发布；VS Code / Obsidian 首次启动时复制/补齐到自己的工作目录 `WORK_DIR/library`（`library-defaults.js` 只补缺失、不覆盖）。所以在同一个仓库里看不到第二份。

**④ `frameworks/` 为什么在根目录？** 因为它是**内置内容资产**：不是代码（`src/`、`js/`），不是用户数据（`todos/` 等），也不是静态 UI 资源（`assets/` 里是图标与第三方库）。它和 `library/` 同为“随包发布、只读的内容”，放同一层便于区分“内容 / 代码 / 数据”。若你希望它归到静态资源里，备选是 `assets/frameworks/`（URL 变 `/assets/frameworks/`）；代价是 `assets/` 会同时承担 UI 资源与业务内容。

**⑤ `scripts/` 为什么在 `test/` 下？** 它不在 `test/` 下。初版目录树把三个目录写成了一行，造成误读；`scripts/` 与 `test/` 始终是根目录下的兄弟目录。

### 9.5 数据根与三种运行模式

| 模式 | 代码目录（BASE_DIR） | 数据目录（WORK_DIR） | Library | 框架 |
|---|---|---|---|---|
| 独立 HTTP | 项目根 | 项目根（可用 `MD2MIND_WORK_DIR` 覆盖） | `WORK_DIR/library` = 项目根 `library/` | 项目根 `frameworks/`，URL `/frameworks/` |
| VS Code | 插件安装目录 | 用户选择的工作目录 | `WORK_DIR/library`（首次从包内补齐） | 插件包内 `frameworks/` |
| Obsidian | 插件目录 | `Vault/<settings.dataDir>`（默认 `EdPau3`） | `<dataDir>/library`（首次补齐） | 插件包内 `frameworks/` |

服务端派生：`TODOS_DIR=WORK_DIR/todos`、`LIBRARY_DIR=WORK_DIR/library`、`HISTORY_DIR=WORK_DIR/historylog`、`EXPORTS_DIR=WORK_DIR/exports`、`BACKUP_DIR=WORK_DIR/backups`、`LOG_DIR=WORK_DIR/logs`。`/api/*` URL 可保持不变，只换内部路径，减少前端改动。

### 9.6 角色目录与自动归位

- 角色仍以 `promptTemplateDeckRole` 为准，目录只是它的投影：`llmInstruction→library/llm-instructions/`、`rule→library/rules/`、`general→library/general/`、`fragment→library/snippets/`。角色值（JSON 英文枚举）和 Library 界面标签不变，只改目录名；映射集中在一个常量里，以后改名只改这一处。
- Library 保存/改用途时，服务端按新角色写入对应目录；旧目录文件先备份再移除；返回最终相对路径，客户端写回 `promptTemplateContent.file`（如 `./library/rules/xxx.md`）。保存失败整体回滚。
- 读取接口接受 `./library/<角色>/<名>.md` 与裸文件名；裸名在 4 个角色目录中查找，重名视为错误。
- 用户要“看原文”时直接打开 `library/<角色>/` 即可，不必在 Library 页面点开。

### 9.7 明确不动的部分

根目录 md 文档、`docs/`、`tmp/`（415 个文件）、`logs/`、`dist/`、`release/`、`obsidian-dist/`、`node_modules/`、`.manus/`、`tmp.txt`、`.coze`、`.DS_Store` 全部原地不动；本轮与 P1 都不删除任何用户文件。当前 `todo/`、`prompt/` 的清理方式：整体移动到 `tmp/reset-<时间戳>/`（含 `.bak` 与 `.historylog`），新建空的 `todos/`、`historylog/`、`backups/`、`exports/` 与整理后的 `library/`；何时删除 `tmp/reset-*` 由你后期决定。

### 9.8 代码影响与工作量

`git grep` 统计（排除 node_modules）：`templates/frameworks` 约 60 处（含 test/scripts）、`prompt/template` 约 20 处、`.historylog` 约 15 处、`.bak` 约 25 处、`server.js`/`extension.js` 引用约 15 处、`obsidian/` 路径约 20 处；涉及 `package.json`、`scripts/`（build-obsidian、build-vscode、build-release、check-package-assets、vcsop-data）、`test/`（7 个文件）、`server.js`、`extension.js`、`src/`（frameworkManager、panel、builder、deckOutput、template、prompt-library modal/api）、`vite.config.mjs`、`index.html`。

`scripts/vcsop-data.js` 是旧布局的迁移/体检工具；1.0 无用户后建议 **冻结（保留代码、标记不再使用）**，P5 再决定按新布局重写或退休，不在 P1 改写。

工作量：约 3–4 个开发日（路径改造 1.5–2 天、Library 角色归位 0.5–1 天、打包与测试夹具 1 天），另 0.5–1 天重置数据后三宿主验收。风险中：打包白名单、Obsidian 构建复制、Vite 静态根、测试夹具；无数据迁移风险。

### 9.9 需要你确认的结构选项

| 编号 | 选项 | 推荐 |
|---|---|---|
| H1 宿主入口 | A `hosts/server.js` + `hosts/extension.js` + `hosts/obsidian/` / B 只迁 `obsidian/` | A |
| H2 框架位置 | A 根目录 `frameworks/` / B `assets/frameworks/` | A |
| H3 角色目录名 | 见 10.3a，共 3 组候选 | A：`llm-instructions/`、`rules/`、`general/`、`snippets/` |
| H4 数据目录名 | A `todos/`、`historylog/`、`exports/`、`backups/`、`logs/` / B 统一包一层 `data/` | A（与 WORK_DIR 模型一致） |
| H5 API 命名 | A `/api/*` 不变、只换内部路径 / B 同步改为 `/api/library/*`、`/api/todos/*` | A（P1），B 留到 P4 |

**已确认（2026-12-23 11:51）：H3=A**，即 `library/llm-instructions/`、`rules/`、`general/`、`snippets/`。H1/H2/H4/H5 已于 2026-12-23 11:58 确认采用 A（K1–K16 推荐值）。

## 10. Module 专题可配置化设计（2026-12-23 已按 M1-A/M2-A/M3-A 实施为 P2b）

> **实施状态（2026-12-23 12:58）：** 本节设计已落地，代码在 `js/deck-framework.js`（渲染器/计算层/`buildModulePages`/`DEFAULT_FRAGMENTS`）、`library/snippets/`（snip-1、snip-2）、Library 编辑弹窗与 Deck 页签 Module 区。12 文件测试 148/148、退出 0；真实 Library 冒烟通过。10.9 第 4 项“Library 编辑后生效”待浏览器手动验收，10.7“内置新版差异提示”未做。详见 `tmp/P2b-实施记录.md`。下文为原设计稿，保留作对照。

### 10.1 现状与问题

“Module 专题”目前是一个写死的二选一下拉（`prompt-optimization.html:126`），聚合规则与输出格式写在 `js/deck-framework.js:218-231`（`buildModuleSummaries`）与 `:397-399`（md 标题）。用户看不到“原文”，也无法配置：

1. **原文不可见**：聚合口径（哪些节点算入、状态计数、主线、超期、结论）在代码里，无法核对是否准确。
2. **格式写死**：输出只有“关联节点/状态/主线/超期/结论”一行，无法调整结构、措辞或增加字段。
3. **只能全局一刀切**：所有 Module 统一“附录”或“统一专题章”，不能逐 Module 设置。
4. **升级不便**：修改格式必须改 JS 并重新打包，不能像 Library 模板那样直接编辑。
5. **证据不足**：生成 md 中看不出 Module 汇总用了什么口径，事后难追溯。

### 10.2 设计原则：计算层 / 呈现层 / 选择层分离

| 层 | 归属 | 内容 | 谁维护 |
|---|---|---|---|
| 计算层 | 代码（固定、可测试） | 从树快照计算每个 Module 的数据对象：名称、节点、状态计数、主线、超期、路径 | 开发者；有单元测试 |
| 呈现层 | Library“Deck 片段模板”（可编辑 md） | 标题、字段、顺序、措辞、可选段落 | 用户，在 Library 编辑 |
| 选择层 | Deck 规则来源区“Module 专题” | 每个 Module 的模式、顺序、标题、片段模板 | 用户，在 Deck 区配置 |

这样“准确性”由计算层测试保证，“格式”由用户模板控制，二者互不干扰。

### 10.3 片段模板：Library 新用途 `fragment`

- `promptTemplateDeckRole` 增加 `fragment`（Deck 片段模板）；它**不进入主指令/规则栈**，只被 Module 设置引用。
- 正文存放 `library/snippets/`（命名选项见 10.3a）；Library 卡片按“Deck 用途=片段模板”筛选，可查看原文、编辑、保存备份、版本号；卡片显示所在目录。
- 内置片段随包发布为 Library 条目（例如“模块附录（默认）”“模块专题章（默认）”），`library-defaults.js` 只补缺失，不覆盖用户修改。
- 片段类型（`fragmentKind`）：`moduleAppendix`、`moduleChapter`；以后可扩展 `progressOverview`、`retrospective`、`diagnostics`。

### 10.3a 目录命名选项

目录名只是角色的投影：JSON 里的角色值和 Library 界面标签都不变，改名只需改一个映射常量，P1 阶段改成本很低。原则：英文小写、与界面标签对应、避免再出现 `template/templates`。

| 角色（界面标签） | 组 A（推荐） | 组 B | 组 C | 说明 |
|---|---|---|---|---|
| LLM 指令模板 | `llm-instructions/` | `deck-instructions/` | `instructions/` | 组 A 一眼看出是“给 LLM 的指令”；组 C 太泛，不易想到用途 |
| 规则模板 | `rules/` | `deck-rules/` | `rules/` | library 下 `rules/` 已足够明确 |
| 一般模板 | `general/` | `general/` | `templates/` | 组 C 会重新引入 template 混淆 |
| 片段模板 | `snippets/` | `blocks/` | `partials/` | `snippets`=片段，最贴近“片段模板”；`blocks`=拼装块；`partials` 是 Mustache/Handlebars 术语，偏开发者 |

**Demo 1：模块附录默认片段**（`library/snippets/module-appendix-default.md`，用途=片段模板，类型=模块附录）

```markdown
## 模块：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}

- 关联节点：{{module.count}}（状态 N {{module.status.N}} / O {{module.status.O}} / D {{module.status.D}} / U {{module.status.U}}）
- 主线节点：{{module.mainlineCount}}；超期：{{module.overdueCount}}

{{#each module.nodes}}
- {{path}}（{{type}} / {{status}} / {{priority}}）{{#if overdueText}} — {{overdueText}}{{/if}}
{{/each}}

- 结论：{{todo:本模块的结论、依据与下一步计划}}
```

**Demo 1 渲染结果**（示例数据：Module=有道，3 个节点：事实B（B/D）、事实B1（F/O，超期 3 天）、提示P.2（P/N））：

```markdown
> 片段模板：模块附录（默认）（snip-1，1.0.0）

## 模块：有道

- 关联节点：3（状态 N 1 / O 1 / D 1 / U 0）
- 主线节点：2；超期：1

- 总研究 / B 第二章 / 事实B（B / D / 1）
- 总研究 / B 第二章 / 事实B1（F / O / 2） — 超期 3 天
- 总研究 / B 第二章 / 提示P.2（P / N / 3）

- 结论：{{待补：本模块的结论、依据与下一步计划}}
```

**Demo 2：模块专题章片段**（`library/snippets/module-chapter-default.md`，类型=模块专题章）

```markdown
## 专题：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}

> 本专题依据导图中 Module=「{{module.name}}」的 {{module.count}} 个节点，位于原树章之后、附录之前。

### 研究目标
{{todo:本专题的研究目标}}

### 已收集的事实与结论
{{#each module.nodes}}
- **{{title}}**（{{type}} / {{status}}）{{#if journalCount}}——已有 {{journalCount}} 条 HistoryLog 引用{{/if}}
{{/each}}

### 风险与下一步
- 超期节点：{{module.overdueCount}} 个
- {{todo:风险、证据缺口与下一步}}
```

**Demo 2 渲染结果**（有道自定义标题“有道专项”，事实B1 有 1 条 journal）：

```markdown
> 片段模板：模块专题章（默认）（snip-2，1.0.0）

## 专题：有道（有道专项）

> 本专题依据导图中 Module=「有道」的 3 个节点，位于原树章之后、附录之前。

### 研究目标
{{待补：本专题的研究目标}}

### 已收集的事实与结论
- **事实B**（B / D）
- **事实B1**（F / O）——已有 1 条 HistoryLog 引用
- **提示P.2**（P / N）

### 风险与下一步
- 超期节点：1 个
- {{待补：风险、证据缺口与下一步}}
```

**Demo 3：Library“查看原文”弹窗**（只读，不改数据）

```text
片段模板：模块附录（默认）
ID：snip-1   版本：1.0.0   类型：模块附录   启用：是
文件：./library/snippets/module-appendix-default.md   Hash：a1b2c3d4
引用：Deck → Module 专题 → 默认附录片段
────────────────────────────────────────────
（Demo 1 模板原文）
────────────────────────────────────────────
可用变量：module.name / title / count / status.N|O|D|U /
         mainlineCount / overdueCount；#each module.nodes；todo:说明
[到 Library 编辑]   [关闭]
```

### 10.4 占位变量契约（初稿）

| 变量 | 来源（计算层） | 缺失/异常时 |
|---|---|---|
| `{{module.name}}` | `meta.module` 去空白 | 不会出现（空 Module 不聚合） |
| `{{module.title}}` | 用户在 Deck 区设置的自定义标题 | 空 → 不输出括号部分 |
| `{{module.mode}}` | `appendix` / `chapter` | — |
| `{{module.count}}` | 纳入节点数（排除取消整子树） | — |
| `{{module.status.N/O/D/U}}` | 状态计数 | 0 |
| `{{module.mainlineCount}}` | 主线节点数 | 0 |
| `{{module.overdueCount}}` | 超期节点数（只算可判定工期） | 0；未知工期另计 |
| `{{#each module.nodes}}` 循环 | 节点：`path`、`title`、`type`、`status`、`priority`、`mainline`、`estDays`、`overdueText`、`journalCount` | — |
| `{{todo:说明}}` | 固定输出 `{{待补：说明}}` | — |

规则：只实现 mustache 子集（变量、`#if`、`#each`、注释），不执行 JS、不包含其他文件；未知变量原样保留并产生 `FRAGMENT_UNKNOWN_VAR` 非阻断诊断；渲染结果仍须通过 `validateContentFramework()`，阶段 B 字段（brief/narrative/视觉等）仍被阻断；片段大小沿用规则阈值（256 KiB 警告 / 1 MiB 阻止）。

### 10.5 选择层界面（前端设计）

**需要前端界面，分三处：** Deck 规则来源区负责配置（`prompt-optimization.html` + `deckRules.js` + `styles/prompt-optimization.css`）；Library 页负责编辑片段（`prompt-library/{render,modal}.js`）；Deck 预览弹窗负责核对渲染结果（`deckOutput.js`）。仍属 P2b，本轮只设计不实施。

**① Deck 规则来源 → Module 专题（线框）**

```text
┌ Module 专题 ─────────────────────────────────────────────────────┐
│ 默认方式：[附录汇总 ▾]  附录片段：[模块附录（默认）▾] [原文]      │
│                        专题章片段：[模块专题章（默认）▾] [原文]  │
│ 当前范围发现 2 个 Module（按导图顺序）                     [刷新] │
│ ┌────────┬────┬─────────────┬────────────────┬────────┬───────┐  │
│ │ 模块   │节点│ 方式        │ 片段模板       │ 自定义 │ 顺序  │  │
│ ├────────┼────┼─────────────┼────────────────┼────────┼───────┤  │
│ │ 有道   │ 3  │[专题章  ▾]  │[专题章（默认）]│[有道专项]│↑ ↓ 不输出│
│ │ 模块甲 │ 2  │[继承默认▾]  │（跟随方式）    │[       ]│↑ ↓ 不输出│
│ └────────┴────┴─────────────┴────────────────┴────────┴───────┘  │
│ ▸ 有道 · 计算数据（只读）                                          │
│   节点3｜N1 O1 D1 U0｜主线2｜超期1｜未知工期0                      │
│   [查看渲染预览]   [到 Library 编辑片段]                           │
└──────────────────────────────────────────────────────────────────┘
```

- **自动发现**：从当前范围快照收集非空 `meta.module`，按原树 DFS 顺序列出，无需手工登记；“刷新”按钮只在用户点击时重算。
- **全局默认**：默认方式（附录汇总 / 专题章 / 不输出）、默认附录片段、默认专题章片段，每行可选“继承默认”。
- **逐 Module**：方式、片段（未选则跟随方式用全局默认）、自定义标题、上移/下移、不输出；只影响追加页，原树不变。
- **只读数据对照**：`details` 展开显示计数与节点路径，核对口径；配置保存在 iframe 会话（与 `S.deckSelection` 同级），不写入 todo。

**② Library → 片段模板**

- 筛选栏新增“Deck 用途=片段模板”；卡片显示徽标“片段”、类型（模块附录/模块专题章）、所在目录 `./library/snippets/`。
- 编辑弹窗沿用现有字段（名称/类型/标签/模型），保存时按用途归位到对应角色目录，保存前备份。
- 弹窗下方只读“可用变量”说明（来自 10.4 契约），片段不能用契约外的变量，未知变量出非阻断诊断。

**③ Deck 预览弹窗**

- 在现有范围/主指令/规则摘要后增加“Module 追加页”块：按配置顺序列出各 Module 的方式、片段、计算数据摘要。
- 展开显示“计算数据（JSON）”与“渲染结果（md）”，与最终交付完全一致，避免“看不到就怀疑”。

### 10.6 原文可见与可追溯

- Deck 区与 Library 卡片都能“查看原文”：显示片段 md 全文、来源文件 `library/snippets/<文件>.md`、版本、hash（见 Demo 3）。
- 生成的 JSON：`summaries.modules[] = { module, title, mode, data, template: { id, title, version, file, hash, content } }`；md 每节首行写 `> 片段模板：名称（ID，版本）`。
- 预览弹窗同时显示“计算数据”和“渲染结果”，避免“看不到就怀疑”。

### 10.7 升级机制

- 片段模板沿用 Library 版本号与备份；内置新版只提示“有新版可用”，提供“查看差异 / 恢复内置”，**不静默覆盖**用户修改。
- 变量契约升级（例如新增 `module.unknownEstDays`）先在开发计划登记，旧片段继续可渲染；未知变量只告警。

### 10.8 范围与不做

- 不改变原树结构、Level/LevelOrder；片段只影响追加页。
- 不引入受众、意图、叙事、页数、视觉模板（阶段 B/C 才做）。
- 不开放任意脚本、不读取本地知识文件全文。
- 进度总览/总结复盘的“片段化”作为同一机制的可选扩展，计算层仍保留在代码中。

### 10.9 验收草案

1. 同一夹具下，计算层输出与现有 `buildModuleSummaries` 计数一致（附录/专题章两种模式）。
2. 逐 Module 设置模式与顺序；未选片段时使用全局默认。
3. 未知变量诊断；片段渲染结果仍通过阶段 A 校验。
4. 查看原文、Library 编辑后下次生成生效；md/json 记录来源与版本。
5. 内置片段升级不覆盖用户修改。

### 10.10 工作量与时机

约 2–3 个开发日（片段存储与 Library 角色 0.5–1 天、渲染引擎与变量契约 1 天、选择层 UI 0.5–1 天），测试与验收 0.5 天。建议作为 **P2b**：在 P2（选择统一 + 引用修复）之后、P3（质量契约）之前，因为它与 Deck 规则区 UI 同批改动。

| 编号 | 选项 | 推荐 |
|---|---|---|
| M1 Module 配置 | A 片段模板 + 逐 Module 列表 / B 只把两种格式做成可编辑模板、模式仍全局 / C 保持现状 | A **（2026-12-23 11:51 用户确认 A）** |
| M2 片段存储 | A Library 新用途 `fragment` + `library/snippets/` / B 独立目录 + manifest | A **（已确认 A）** |
| M3 Module 片段化的开发顺序 | A 紧跟 P2 之后做（P2b），与 Deck 规则区 UI 同批改、共用渲染与夹具 / B 先做 P3（质量契约），回头再做片段化 | A **（2026-12-23 11:58 用户确认 A）** |

M3 只决定“排在哪一阶段做”，内容不变；推荐 A 是因为它和 P2 改同一批文件，连续做可少一轮回归。

**已实施（2026-12-23 12:58）：** P2b 完成，snip-1/snip-2 为默认片段，Deck 页签提供逐 Module 表格与片段原文查看器，Library 编辑器显示片段类型/文件/原文/变量帮助。证据见 `tmp/P2b-实施记录.md`。
