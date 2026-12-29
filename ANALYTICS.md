# 西部快枪手 · GoatCounter

后台：https://skylinef.goatcounter.com/ 。公开计数接口：https://skylinef.goatcounter.com/count 。复用同工作区旧游戏现有的公开浏览器计数方式，无需密码或API密钥，没有远程统计脚本依赖。

访问使用 `/western-duel/`。事件如下：

| 固定事件前缀 | 含义 |
|---|---|
| western-duel-match-start-solo-easy / solo-normal / duo-* | 点击新对决，不混入续玩 |
| western-duel-match-resume-* | 继续未完成对决 |
| western-duel-round-start-solo / duo | 真正开始一回合 |
| western-duel-scene-town / saloon / station / canyon / ranch / mine | 各场景回合数 |
| western-duel-avatar-hero / rival / scarlet / violet | 外观选择次数 |
| western-duel-round-finish-shot / early / draw | 正常出枪、抢跑与平局 |
| western-duel-match-finish-solo-win / solo-lose / duo | 整场结束 |
| western-duel-leaderboard-open | 排行榜打开次数 |

统计与排行榜分开：昵称、成绩、存档不发送到GoatCounter。请求不包含来源网址、网页查询参数、设备尺寸或持久玩家ID，使用credentials:omit和no-referrer。遵循浏览器DNT/GPC与游戏设置里的匿名统计开关。

localhost、局域网地址和file://离线版本不上报，减少调试污染。正式公网在线版异步计数，请求失败或超时不会影响加载与出枪。不自动重试未知结果，避免重复记数。HTTP200的GIF响应只说明计数接口有响应，不保证最终入报表。

单元测试覆盖固定事件、目标地址、私网排除、隐私设置和退出开关。当前环境未实际验证后台报表；需正式部署后在账户后台核对。

官方接口参考：https://www.goatcounter.com/help/pixel 、https://www.goatcounter.com/help/events 。
