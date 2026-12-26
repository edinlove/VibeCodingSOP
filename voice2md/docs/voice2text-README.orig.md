# voice2text

火山引擎「豆包录音文件识别」CLI 工具，专为课程录音转逐字稿设计。

支持中英混说识别、说话人分离、语气词顺滑、m4a 直传、热词+上下文 JSON 配置、WorkStation 子文件夹批处理、闲时版低成本模式。

重要：注意尽快即使清理对象存储的音频，定期检查火山引擎的费用和对应功能的用量。
- 对象存储 http://console.volcengine.com/tos/bucket
- 费用 https://console.volcengine.com/finance/fund/recharge/

- 语音识别 https://console.volcengine.com/speech/service/10039?ActiveID=volc.seedasr.auc&AppID=5160968267
  - https://console.volcengine.com/speech/new/usage-statistics?ResourceID=volc.service_type.10074&projectName=default
  - https://console.volcengine.com/speech/new/experience/asr?ResourceID=volc.service_type.10074&projectName=default
  - https://docs.volcengine.com/docs/DoubaoVoice/LargemodelrecordingfilerecognitionstandardversionAPI?lang=zh

## 安装

```bash
cd ~/Documents/edwin/Paucode/Voice2text   # 换成你的实际路径
pip install -e .
```

依赖：`requests`、`boto3`、`tqdm`；可选 `ffmpeg`（m4a 被拒时转码兜底、图片超 500KB 压缩）。

> 换电脑或移动项目目录后，必须重新执行 `pip install -e .` 一次。editable 安装会写死项目绝对路径到 `site-packages` 的 finder 模块，移动后路径失效会报 `ModuleNotFoundError: No module named 'volc_asr'`。

## 配置

### 方式一：交互式初始化

```bash
voice2text init
```

按提示填入 API Key 和 TOS 对象存储信息，配置保存在 `~/.voice2text/config.json`。

### 方式二：直接编辑配置文件

`~/.voice2text/config.json`：

```json
{
  "api_key": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "resource_id": "volc.seedasr.auc",
  "s3_endpoint": "https://tos-s3-cn-beijing.volces.com",
  "s3_bucket": "your-bucket-name",
  "s3_access_key": "AKLTxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "s3_secret_key": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "s3_region": "cn-beijing",
  "max_concurrent_tasks": "3"
}
```

> **注意**：`voice2text init` 交互式初始化时，`s3_endpoint` 和 `s3_region` 的默认提示值是 `cn-guangzhou`，与上面示例的 `cn-beijing` 不一致。如果你的 TOS 桶在华北2（北京），请直接在交互提示时手动覆盖为北京地域，或编辑 `~/.voice2text/config.json` 改正。

### 配置项说明

| 字段                     | 说明                               | 示例                                     |
| ---------------------- | -------------------------------- | -------------------------------------- |
| `api_key`              | 火山引擎控制台 API Key（新版 X-Api-Key 鉴权） | `xxxxxxxx-xxxx-xxxx-...`               |
| `resource_id`          | 资源 ID，标准版默认                      | `volc.seedasr.auc`                     |
| `s3_endpoint`          | TOS S3 兼容 endpoint               | `https://tos-s3-cn-beijing.volces.com` |
| `s3_bucket`            | TOS 存储桶名称                        | `voice2txt-idlemode2savecosts`         |
| `s3_access_key`        | TOS Access Key ID                | `AKLTxxxxxxxxxxxx`                    |
| `s3_secret_key`        | TOS Secret Access Key            | `xxxxxxxxxxxxxxxxxxxx`                |
| `s3_region`            | TOS 地域                           | `cn-beijing`                           |
| `max_concurrent_tasks` | 最大并发数                            | `3`                                    |

### 环境变量覆盖

以下环境变量可覆盖配置文件（优先级更高）：

| 环境变量                   | 覆盖字段                   |
| ---------------------- | ---------------------- |
| `VOLC_API_KEY`         | `api_key`              |
| `VOLC_RESOURCE_ID`     | `resource_id`          |
| `S3_ENDPOINT`          | `s3_endpoint`          |
| `S3_BUCKET`            | `s3_bucket`            |
| `S3_ACCESS_KEY`        | `s3_access_key`        |
| `S3_SECRET_KEY`        | `s3_secret_key`        |
| `S3_REGION`            | `s3_region`            |
| `MAX_CONCURRENT_TASKS` | `max_concurrent_tasks` |

## 使用

### WorkStation 模式（推荐）

传入一个目录，自动按一级子文件夹聚合处理。每个子文件夹 = 一节课，内含多段录音 + 可选上下文文件。

```
WorkStation/                       ← 传入这个目录
├── 课程A/
│   ├── 01.mp3                     ← 第 1 段录音
│   ├── 02.m4a                     ← 第 2 段录音
│   ├── course-context.json        ← 热词+摘要（可选，自动检测）
│   └── context.txt                ← 课程主题文本（可选，优先级高于子文件夹名）
├── 课程B/
│   └── ...
```

子文件夹内可放：

| 文件 | 作用 | 说明 |
|---|---|---|
| 音频（mp3/wav/ogg/m4a/aac/amr/spx） | 按文件名排序作为课程段落 | mp3/wav/ogg 直传；m4a 先直传，被拒（45000151）则 ffmpeg 转 mp3 重试；aac/amr/spx 强制转 mp3 |
| `course-context.json` | 热词 + 课程摘要 | 自动检测，详见下文「热词 + 上下文 JSON 配置」 |
| `context.txt` | 课程主题文本（备选） | 当没有 `course-context.json` 时用，仅作图片上下文用（见下文限制） |
| 图片（png/jpg/jpeg） | 备用上下文图 | **当前未启用**，API 不支持 corpus 字段；详见「已知限制」 |

> `course-context.json` 由 AI 从 PPT 提取生成，含 `summary`（≤500 汉字课程摘要）+ `hotwords`（≤5000 个专业术语），放入子文件夹即自动检测，无需命令行参数。详见下文「热词 + 上下文 JSON 配置」。

```bash
# 默认：txt 格式 + 标准版（3 小时内返回，阻塞轮询）
voice2text WorkStation

# 闲时版（24 小时内返回，成本最低）—— 提交后退出，不阻塞
voice2text WorkStation --mode idle --submit-only

# 查询闲时版结果（查一次即退出，可反复执行直到全部完成）
voice2text WorkStation --check

# 输出 SRT 字幕
voice2text WorkStation --srt

# 忽略缓存，强制重新识别
voice2text WorkStation --force

# 控制并发数
voice2text WorkStation --max-workers 5

# 常用脚本示例脚本（standard 模式，说话人分离准确）
# 说话人分离的标准版
voice2text WorkStation --max-workers 5 --submit-only
# 说话人不分离的闲时版（省钱但是时间长）
voice2text WorkStation --mode idle --max-workers 5 --submit-only
# 查询结果
voice2text WorkStation --check
crontab -e
```

> ⚠️ **重要：闲时版（`--mode idle`）说话人分离实测不准确**——长音频场景（如课程录音）下多个说话人常被归一为同一人。
> 需要准确说话人分离时**必须用 standard 模式**（默认值，去掉 `--mode idle` 即可）。
> 闲时版适合「只需文字内容、不需要区分说话人」的批量低成本场景。详见下文「API 档位」。

逐字稿回写到各子文件夹内（如 `WorkStation/课程A/01.txt`），不是统一输出目录。

#### 闲时版完整流程（不需要一直开着电脑）

闲时版成本最低，但结果最长 24 小时才返回。使用「提交 + 查询」分离模式，电脑可关机：

```bash
# 步骤 1：提交所有任务后立即退出（电脑可关机/休眠）
voice2text WorkStation --mode idle --submit-only

# 步骤 2：之后随时查询结果（查一次即退出，可反复执行）
voice2text WorkStation --check

# 也可用 cron 定时查询（每 2 小时查一次，几乎不耗性能）
crontab -e
# 添加：0 */2 * * * cd ~/Documents/edwin/Paucode/Voice2text && /opt/anaconda3/bin/python -m volc_asr WorkStation --check
```

`--check` 模式：
- 只查询一次 pending 任务结果，查完即退出
- 不发网络重试、不阻塞、不占资源，运行时间 < 5 秒
- 查到的结果自动保存为逐字稿到对应子文件夹
- 未完成的任务下次再 `--check` 即可
- 已完成的任务显示"缓存命中"，不再重复查询

### 逐文件模式

传入文件列表，逐字稿回写音频同目录：

```bash
voice2text a.mp3 b.m4a c.wav
voice2text a.mp3 --srt --mode idle
```

### 输出格式

| 参数       | 格式      | 说明               |
| -------- | ------- | ---------------- |
| `--txt`  | `.txt`  | 纯文本（**默认**）      |
| `--srt`  | `.srt`  | SRT 字幕（带时间戳）     |
| `--json` | `.json` | 原始 JSON（含完整识别结果） |
| `--lrc`  | `.lrc`  | LRC 歌词           |

### API 档位

| 参数 | 档位 | 返回时效 | 成本 | 是否阻塞 | 说话人分离 |
|---|---|---|---|---|---|
| `--mode standard` | 标准版 | 3 小时内 | 中 | 是 | ✅ 准确 |
| `--mode idle` | 闲时版 | 24 小时内 | **最低** | 可选 | ⚠️ **不准确** |

**标准版**（默认）：提交后阻塞轮询，直到结果返回（最长 3 小时）。适合急用。**说话人分离准确**——实测课程录音（主持人 + 主讲人）能正确识别切换点。

**闲时版**：成本最低，但结果最长 24 小时才返回。**不需要一直开着电脑**，完整流程见上文「闲时版完整流程」。

> ⚠️ **闲时版说话人分离限制**（实测）：
> - 测试音频 2 分钟，含主持人 + 主讲人 2 个说话人
> - idle 模式：1061 句里 1058 句都被识别为「说话人1」（99.7%），完全没识别切换点
> - standard 模式：10 句里 5 句主持人 + 5 句主讲人，准确识别 01:03 的切换点
> - **结论**：长音频场景（≥3 分钟、含主持人主讲人切换的课程录音）必须用 standard 模式才能拿到准确说话人分离
> - 闲时版适合「只需文字内容、不需要区分说话人」的批量低成本转写场景

> 注：实测用标准版 resource_id（`volc.seedasr.auc`）也能调通 `--mode idle` 的 `/idle/submit` 端点。如控制台已开通闲时版资源，可在 `~/.voice2text/config.json` 改成 `volc.bigasr.auc_idle`（不强制）。极速版（~10 秒返回）走不同 API 端点，当前未实现。

### 其他参数

| 参数 | 说明 | 默认 |
|---|---|---|
| `--force` | 忽略缓存，强制重新识别 | 关 |
| `--max-workers N` | 最大并发数 | 3 |
| `--timeout N` | 单任务轮询超时秒数（阻塞模式用） | 1800 |
| `--submit-only` | 仅提交任务后退出，不轮询 | 关 |
| `--check` | 查询 pending 结果一次后退出 | 关 |
| `--hotwords W1 W2 ...` | 热词列表（提升特定词识别准确率，最多 5000 个） | 无 |
| `--context-file FILE` | 课程上下文 JSON 文件（含 summary + hotwords），逐文件模式用 | 无 |

### 识别参数（已默认启用）

以下 API 参数默认全部启用，无需手动配置：

| 参数 | 说明 | 效果 |
|---|---|---|
| `enable_itn` | 文本规范化 | "一九七零年" → "1970年"，"一百二十三美元" → "123美元" |
| `enable_punc` | 标点符号 | 自动添加逗号、句号、问号等 |
| `enable_ddc` | 语义顺滑 | **删除"嗯呃啊呀"等语气词、停顿词、重复词** |
| `enable_speaker_info` | 说话人分离 | 区分不同演讲者（≤10人），输出 `[说话人0]` `[说话人1]` 标签 |
| `show_utterances` | 分句输出 | 按句子分句，txt 格式每句一行 |

> `language` 字段留空 → 自动支持中英文混说（设 `zh-CN` 反而限制只识中文）。

### 热词 + 上下文 JSON 配置

课程中常出现专业术语、人名、机构名等。用 AI 从 PPT 提取热词和课程摘要，生成 `course-context.json`：

```json
{
  "summary": "本课程介绍宏观经济学基本概念，包括GDP、CPI、通货膨胀等核心指标。参考教材：曼昆《宏观经济学》。",
  "hotwords": ["GDP", "CPI", "宏观经济学", "计量经济学", "面板数据"]
}
```

| 字段 | 限制 | 说明 |
|---|---|---|
| `summary` | ≤500 汉字（API 限制 800 tokens） | 课程摘要/大纲，通过 `corpus.context.dialog_ctx` 传入 |
| `hotwords` | ≤5000 个词（官方明确硬限制） | 专业术语，通过 `corpus.context.hotwords` 传入 |

**WorkStation 模式**：每个子文件夹放一个 `course-context.json`，自动检测：

```
WorkStation/
├── 课程A/
│   ├── 01.mp3
│   └── course-context.json    ← 自动检测，无需参数
├── 课程B/
│   ├── 01.mp3
│   └── course-context.json    ← 每个课程各自一份
```

**逐文件模式**：用 `--context-file` 指定：

```bash
voice2text a.mp3 --context-file /path/to/course-context.json
```

命令行 `--hotwords` 与 JSON 文件热词合并去重后传给 API。

> 超限处理：summary 超过 500 字自动截断并告警；热词超过 5000 个截断并告警。
> API 超限行为：不报错，按时间顺序从新到旧截断。

### txt 格式说明

默认输出 txt 格式，带时间戳和说话人标签，每句一行：

```
[00:00:00] [说话人0] 今天我们来讲一下宏观经济学的基本概念。
[00:00:15] [说话人0] GDP 是衡量一个国家经济总量的重要指标。
[00:00:32] [说话人1] 请问 CPI 和 GDP 有什么区别？
[00:00:45] [说话人0] 好问题。CPI 衡量的是消费者价格水平的变化。
```

无说话人分离数据时格式为 `[HH:MM:SS] 文本`。

### 存疑清单

转写完成后，API 返回的每个分句有 `definite` 字段：`true`=确定，`false`=不确定。对 `definite=false` 的分句自动生成存疑清单文件 `<音频名>-存疑清单.md`，与逐字稿同目录：

```markdown
## 存疑分句清单（definite=false，可能识别有误）

| # | 时间 | 文本 |
|---|---|---|
| 5 | 02:30 | 这个公式的推导过程比较复杂。 |
| 12 | 06:15 | 可以参考曼昆的教材。 |
```

> 注：API 不提供逐词置信度评分，`definite` 为二值标记，是 API 设计限制。

## 运行报告

每次运行后自动生成 `voice2text-report.md`：

- WorkStation 模式 → 落在 WorkStation 根目录
- 逐文件模式 → 落在当前工作目录

报告内容示例：

```
| 子文件夹 | 音频 | 状态 | request_id | 错误信息 | 建议 |
|---|---|---|---|---|---|
| 课程A | 01.mp3 | 成功 | b3636efd-328... | - | - |
| 课程A | 02.m4a | 失败 | - | 静音/无人声 (20000003) | 无需重试（静音音频） |
| 课程B | 01.mp3 | 缓存命中 | abcd1234... | - | - |
```

状态值：成功 / 失败 / 缓存命中 / 超时 / 等待中 / 未提交。失败任务附带错误信息和重试建议。

## 功能特性

- **说话人分离**：`enable_speaker_info` 默认启用，区分不同演讲者（≤10人），txt 输出 `[说话人N]` 标签
- **语气词顺滑**：`enable_ddc` 默认启用，自动删除"嗯呃啊呀"等语气词、停顿词、重复词
- **热词 + 上下文 JSON**：`course-context.json` 自动检测，含 summary（≤500 汉字）+ hotwords（≤5000 个）；也可用 `--context-file` 或 `--hotwords` 命令行传
- **存疑清单**：`definite=false` 的分句自动生成 `<音频名>-存疑清单.md`，标记可能识别有误的位置
- **中英混说**：`language` 字段留空，自动支持中文中夹杂英文词汇
- **txt 带时间戳**：txt 格式每句一行，带 `[HH:MM:SS]` 时间戳和说话人标签
- **m4a 直传优先**：m4a 默认直接传给 API，避免转码耗时
- **m4a 转码兜底**：若 m4a 被拒（错误码 45000151），自动 ffmpeg 转 mp3 重试；aac/amr/spx 强制转 mp3
- **上传进度条**：TOS 上传和 ffmpeg 转码实时显示进度（tqdm）
- **提交/查询分离**：`--submit-only` 提交后退出，`--check` 查一次即退出，闲时版不需要一直开着电脑
- **智能缓存**：基于文件内容 SHA256，相同文件自动跳过
- **断点续传**：pending 任务继续轮询；failed 任务需 `--force` 重试
- **静音检测**：20000003 静音音频标记为终态失败，不自动重提
- **并发处理**：ThreadPoolExecutor 多文件并发
- **轮询容错**：查询异常自动降级继续轮询，不丢任务
- **TOS 上传**：本地文件自动上传 TOS 获取预签名 URL（24h 有效）
- **运行报告**：每次运行后自动生成 `voice2text-report.md`，含成功/失败/等待中状态与重试建议

## 为什么需要 TOS 对象存储

火山引擎 ASR API 的 `audio.url` 是必填字段，只接受公网可下载的 URL，不支持 base64 直传（极速版除外）。本地文件需要先上传到对象存储获取 URL。

TOS 开通免费，上传流量免费，存储 ¥0.099/GiB/月，转写完删除即近零成本。

> 如已有其他 S3 兼容存储（AWS S3、MinIO 等），也可配置使用，代码底层用 boto3。

## 已知限制

- **极速版**：走不同 API 端点（同步返回 + base64 直传），当前未实现
- **PPT/PDF 转图**：不支持自动转换，需预先导出为 png/jpg
- **图片上下文未启用**：WorkStation 模式虽然会扫描子文件夹内 `.png/.jpg/.jpeg` 并尝试上传 TOS，但 API 不支持 `corpus.context_data` 字段，因此图片实际上不会被识别引擎使用。当前传入图片只会增加上传耗时，无业务价值
- **热词容量**：`corpus.context` 最多 5000 个词，上下文文本限制 800 tokens（≈500 汉字）；整本 PPT 转文本不可行，建议只传关键术语和摘要
- **corpus 合并**：`hotwords` + `dialog_ctx` 已合并到同一 `context` JSON 字符串提交，实测可用
- **存疑清单粒度**：API 只提供 `definite: true/false` 二值标记，不提供逐词置信度评分
- **说话人分离限制**：≤10 人效果较好；音量/远近明显变化时区分效果不保证
- **闲时版**：实测标准版 resource_id（`volc.seedasr.auc`）可调通 `/idle/submit` 端点。如控制台已开通 `volc.bigasr.auc_idle` 资源，可在 config.json 显式指定（不强制）

## 官方文档

- [录音文件识别标准版 HTTP](https://www.volcengine.com/docs/6561/1354868?lang=zh)
- [闲时版](https://www.volcengine.com/docs/6561/1840838)
- [极速版](https://docs.volcengine.com/docs/DoubaoVoice/recording-file-recognition-lite-http?lang=zh)
- [产品总览](https://docs.volcengine.com/docs/DoubaoVoice/ProductOverview-6?lang=zh)
- [火山引擎控制台](https://console.volcengine.com/speech/service/8)

## 附录：火山引擎提供的API接入的示例代码

```bash
curl -L -X POST 'https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit' \
-H 'Content-Type: application/json' \
-H 'x-api-key: <YOUR_API_KEY>' \
-H 'X-Api-Resource-Id: volc.seedasr.auc' \
-H 'X-Api-Request-Id: <RANDOM_UUID>' \
-H 'X-Api-Sequence: -1' \
-d '{
    "user": {
      "uid": "豆包语音"
    },
    "audio": {
      "url": "https://lf3-static.bytednsdoc.com/obj/eden-cn/lm_hz_ihsph/ljhwZthlaukjlkulzlp/console/bigtts/zh_female_cancan_mars_bigtts.mp3",
      "format": "mp3",
      "codec": "raw",
      "rate": 16000,
      "bits": 16,
      "channel": 1
    },
    "request": {
      "model_name": "bigmodel",
      "enable_itn": true,
      "enable_punc": true,
      "enable_ddc": true,
      "enable_speaker_info": true,
      "show_utterances": true,
      "corpus": {
        "context": "{\"hotwords\":[{\"word\":\"GDP\"},{\"word\":\"CPI\"}]}"
      }
    }
  }'
```

## 附录：对象存储配置信息

实际密钥保存在 `~/.voice2text/config.json`，请勿提交到 git。下面仅列出公开非敏感信息：

| 项 | 值 |
|---|---|
| 存储桶名称 | `voice2txt-idlemode2savecosts` |
| 所属地域 | 华北2（北京） / `cn-beijing` |
| Endpoint（地域节点） | `tos-cn-beijing.volces.com` |
| S3 endpoint | `https://tos-s3-cn-beijing.volces.com` |
| Bucket 域名 | `voice2txt-idlemode2savecosts.tos-cn-beijing.volces.com` |
| AccessKeyID | 见 `~/.voice2text/config.json` 的 `s3_access_key` |
| SecretAccessKey | 见 `~/.voice2text/config.json` 的 `s3_secret_key` |
