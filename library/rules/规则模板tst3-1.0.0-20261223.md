# Prompt 常用模板与“常用”标签同步修复

日期：2026-12-17

状态：**代码已修改，待 Mac 浏览器验证**。本次未运行 `npm test` 或浏览器自动化测试；此前的 B 阶段自动测试仍需复测，不能用本文替代测试通过结论。

## 1. 复现与根因

原操作：

1. 打开 Prompt → Optimization，查看“常用模板”。
2. 切到 Library，编辑某模板，增加或删除标签“常用”，保存。
3. 切回 Optimization：常用区没有按标签变化。
4. 关闭 Prompt 重开，或停止并重启 `node server.js`：仍然没有变化。

**不是标签保存丢失，也不是服务端缓存导致。** 实际库数据中可以同时出现：

- 模板包含标签“常用”，但 `promptTemplateFavorite = false`。
- 模板没有标签“常用”，但 `promptTemplateFavorite = true`。

Library 的标签保存、成功提示、`TEMPLATE_LIBRARY_UPDATED` 通知、父页面转发 `RELOAD_TEMPLATES`、Optimization 重新拉取库，这些链路均存在。真正的问题是：`prompt-optimization.html` 的 `renderFavoriteSection()` 和“仅收藏”筛选只判断 `promptTemplateFavorite === true`，完全忽略 `promptTemplateTags`。

所以，标签增加/删除后仍按旧规则显示；重启只是重新读取同一份模板数据，再执行同一条错误判断，当然无效。**不需要为了这个缺陷修改服务端、重建模板数据或自动写入收藏字段。**

## 2. 统一定义

本次采用以下语义，并在 Library 与 Optimization 两页保持一致：

```javascript
isCommonTemplate(template) =
  template.promptTemplateFavorite === true ||
  (Array.isArray(template.promptTemplateTags) &&
   template.promptTemplateTags.indexOf('常用') !== -1);
```

**生效模板**才进入分组统计和 Optimization 的常用区；禁用模板不会因有“常用”标签而重新出现。

因此：

| 标签“常用” | 收藏字段 | 结果 |
|---|---|---|
| 有 | false | 计入常用模板 |
| 无 | true | 计入常用模板 |
| 有 | true | 计入常用模板 |
| 无 | false | 不计入常用模板 |

注意：如果两项都开启，只删除标签“常用”，模板仍会保留在常用区，因为收藏仍开启；**必须两项都关闭才会移除**。这是保留两个现有入口后的明确规则，不自动清空用户选择的收藏，也不自动为收藏模板添加标签。

页面统一使用“常用”名称：

- Library 工具栏及顶部汇总显示“常用 N 个”。
- Library 分组内常用模板置顶。
- Optimization 常用区统计、列表、星标使用同一判断。
- 原“仅收藏”筛选改名为“仅常用”，同样使用该判断。

标签值按配置中现有的字符串 `常用` 判断；不新增标签枚举，不修改用户配置。

## 3. 修改文件

| 文件 | 修改内容 |
|---|---|
| `prompt-optimization.html` | 新增 `hasCommonTag()`、`isCommonTemplate()`；常用区、常用星标、仅常用筛选统一使用 |
| `prompt-library.html` | 同一判断用于常用置顶、汇总统计和工具栏统计；标签与收藏按钮增加说明 |
| `README.md` | 同步常用语义与修复记录入口 |
| `AGENTS.md` | 同步 Prompt Library / Optimization 模块索引 |
| `VCSOP-Prompt面板交互整改方案.md` | 更正旧版“去掉常用标签不影响常用区”的说明 |
| `VCSOP-B阶段验证清单.md` | 追加 R-PROMPT-01～05，不修改原有 B 阶段验证项 |
| 本文件 | 根因、规则与复测步骤 |

**未修改** `server.js`、`index.html`、`test/server.test.js`、`scripts/vcsop-data.js`、用户 `todo/` 或 `prompt/` 数据，以及 B6 节点同步和 TodoList 逻辑。没有新增依赖。

## 4. Mac 复测步骤

### 4.1 备份，并加载修改后的页面

在 Mac 的项目根目录执行，备份只放项目 `./tmp/`：

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp
ts=$(date +%Y%m%d-%H%M%S)
cp -R prompt "./tmp/prompt-common-$ts"
echo "备份目录：./tmp/prompt-common-$ts"
```

将打印的备份目录记下。本次修改是静态 HTML/JS，**不用重启 node server.js**；独立浏览器模式强制刷新（Mac 为 `Cmd + Shift + R`），确保加载新代码。插件模式如仍显示旧页面，请重新加载窗口/插件；如果使用的是安装后的插件发行包，需要重新构建并安装，因为发行包内的页面文件也要更新。

### 4.2 R-PROMPT-01：增加标签

1. Optimization 先记下“常用模板（N）”的数量。
2. Library 编辑一个原本不常用的模板，标签增加“常用”，确认“收藏”开关为关闭，保存。
3. 切回 Optimization。

预期：模板出现在常用区，数量 +1（若原本已收藏，则不会额外 +1）；Library 顶部及工具栏的“常用”计数同步；标签保存为“常用”。

### 4.3 R-PROMPT-02：删除标签

1. 对刚修改的模板，Library 编辑删除“常用”标签，确认收藏仍关闭，保存。
2. 切回 Optimization。

预期：该模板从常用区消失，数量 -1；原已选顺序不受影响。如果收藏仍是开启，则仍保留在常用区，这是上述统一规则，不是失败。

### 4.4 R-PROMPT-03：收藏入口仍有效

1. 选择一个没有“常用”标签的模板，开启收藏，保存。
2. 切回 Optimization：仍应出现在常用区。
3. 再次关闭收藏，保存，切回：应移除。

预期：原有收藏功能不倒退，标签与收藏互不强制写回。

### 4.5 R-PROMPT-04：筛选与 Builder 回归

1. 勾选“仅常用”，确认结果列表包含仅有标签的模板及已收藏模板。
2. 类型、标签、关键词组合筛选仍可用；在常用区勾选/取消不重复加入已选模板，已选顺序不变。
3. Builder-md、Builder-json 仍能使用常用模板，生成的 journal 引用不被本修改影响。

### 4.6 R-PROMPT-05：重开与重启保持

在保存标签后：

1. 关闭 Prompt 再打开：常用状态应保持。
2. 停止再启动 `node server.js`（验证持久化时执行，不是修复所需）：重新打开页面，仍应符合上面的规则。
3. 查看 `prompt/promptTemplateLibrary.json`：对应模板的 `promptTemplateTags` 已保存；`promptTemplateFavorite` 不应被本修复擅自改动。

## 5. 失败时请反馈

请提供：

- 失败项编号、模板 ID、`promptTemplateTags` 与 `promptTemplateFavorite`。
- 操作前后截图，以及本项目页面的 Console 错误；Zotero 等浏览器扩展报错可以忽略。
- 若是插件模式，注明是 VS Code、Obsidian 还是独立浏览器，是否加载了修改后的页面。

```text
R-PROMPT-01 标签增加：通过 / 失败
R-PROMPT-02 标签删除：通过 / 失败
R-PROMPT-03 收藏入口：通过 / 失败
R-PROMPT-04 筛选/已选/Builder：通过 / 失败
R-PROMPT-05 重开/重启：通过 / 失败
失败模板 ID、tags、favorite：
截图/Console：
平台与是否重新加载页面：
```

此修复完成后，仍需按《VCSOP-B阶段验证清单》复测此前自动测试失败项及 B6 R-SYNC-01～14，再进行 C1，不能用本缺陷修复代替整个 B 阶段验收。
