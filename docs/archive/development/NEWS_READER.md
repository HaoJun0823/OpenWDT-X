
# 战地通讯 / War Correspondence v1

OpenWDT-X v0.0.12

点击底部总部广播区域，展开新闻阅读抽屉。暂停滚动按钮保持独立。
支持栏目、精确战争周期、已加载记录中的未读筛选、游标分页与手动刷新。
点击报道标记已读；关闭或按 Esc 返回沙盘，不改变镜头和世界状态。

## 剧本内容

在剧本 manifest.files 中可选增加 `"news": "news.json"`。
每篇文章为纯数据；标题、导语、作者及正文段落均为本包的本地化键。
例如信标行动：

```json
{
  "id": "opening",
  "messageKey": "scenario.signal-relay.initial-fronts.15.news",
  "category": "headquarters",
  "titleKey": "scenario.signal-relay.article.opening.title",
  "summaryKey": "scenario.signal-relay.article.opening.summary",
  "authorKey": "scenario.signal-relay.article.opening.author",
  "paragraphKeys": [
    "scenario.signal-relay.article.opening.p1",
    "scenario.signal-relay.article.opening.p2"
  ]
}
```

支持 headquarters/frontline/correspondence；无长文定义的广播
自动归入 brief。文章必须绑定本包规则实际使用的 news.publish
消息键。每个消息键至多关联一个文章定义；多次真实发布产生不同
的历史实例。未发布的文章不出现在阅读器。旧存档中已存在的
广播可通过当前内容包的文章定义获得扩展阅读。

当前3个包共9篇双语文章。不提供任意 HTML、脚本、远程图片、
通用 CMS 或 LLM。文章使用 DOM textContent 渲染；正文段落
不执行游戏规则。标题、摘要、正文不构成额外的战果证明。

## HTTP

`GET /api/news?campaignId=<id>&limit=20`

可选 `before`（独占事件 sequence 游标）、`category`、`cycle`
（精确战争周期），limit 为1–50。返回 `{campaignId,items,next}`。
按提交后的 news.published 日志逆序投影；内容键来自已安装包。
无正文的广播仍可阅读。campaignId 不符拒绝请求。该读接口不
执行命令、不修改存档。按已提交的不可变世界快照缓存投影；
不在 dashboard 内重复传送全部文章。当前本地小规模日志，
后续公网服务需设计索引、访问控制、数据保留和增量同步。

阅读器打开、筛选、手动刷新时请求第一页，点击更早记录追加
下一页。未读筛选仅作用于已加载页，用户仍可加载更早的记录。
已读按 campaignId/playerId 存浏览器 localStorage，不跨设备。
打开文章并不确认重大事件，两个系统各自维护已读状态。
阅读器不自动实时刷新全文列表；滚动条继续使用现有 dashboard。

## 后续

可选插图与音效、运营发布、持久化内容版本、跨设备已读、全文
搜索和 LLM 辅助创作另行设计。不引入任何 LLM 运行依赖。
