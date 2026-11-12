# API 接口请求文档

## 通用说明

### 基础URL
- https://api.0mexemotm.com  前端
- wss://api.0mexemotm.com:2348  socket
### 请求方式

所有接口统一使用 **POST** 请求

### 统一响应格式
- **响应**: `{ "code": 200, "msg": "success", "data": {} }`
- `code`: 状态码，200 表示成功
- `msg`: 提示信息
- `data`: 返回数据


### 认证方式

需要认证的接口在请求参数中携带 `token` 字段进行身份验证。

- 继承 `BaseApi` 的控制器：**需要登录认证**（必须传 `token`）
- 继承 `BaseController` 的控制器：**无需登录**

---

## 一、Index 模块（无需登录）

### 1.1 用户注册

- **URL**: `POST /index/register`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| username | string | 是 | 用户名 |
| password | string | 否 | 密码 |
| dervice | string | 否 | 设备类型，默认 `web` |
| 其他字段 | - | 否 | 透传给 User::createUser |

- **响应**: `{ "data": { "token": "xxx" } }`

---

### 1.2 用户登录

- **URL**: `POST /index/login`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| username | string | 是 | 用户名 |
| password | string | 是 | 密码 |
| type | string | 否 | 登录类型 |
| dervice | string | 否 | 设备类型，默认 `web` |

- **响应**: `{ "data": { "token": "xxx" } }`

---

### 1.3 获取虚拟币币种

- **URL**: `POST /index/getCurrery`
- **参数**: 无
- **响应**: 返回币种列表，含实时价格

---

### 1.4 获取充值方式

- **URL**: `POST /index/getRechargeMethon`
- **参数**: 无
- **响应**: 返回已开启的 USDT 充值方式列表

---

### 1.5 获取APP版本

- **URL**: `POST /index/version`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| type | string | 是 | 版本类型（如 android/ios） |

---

### 1.6 获取钱包类型配置

- **URL**: `POST /index/walletType`
- **参数**: 无
- **响应**: 返回系统钱包类型配置

---

### 1.7 项目首页数据

- **URL**: `POST /index/projectIndex`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| type | string | 是 | 类型：`time`=秒合约, `contract`=永续合约, `c2c`=C2C |

- **响应**: 返回 `top`（置顶）、`hot`（热门）、`market`（市场）、`earning`（收益动态）

---

### 1.8 发送验证码

- **URL**: `POST /index/send`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| type | string | 是 | 发送类型：`email`=邮件, `sms`=短信 |
| account | string | 是 | 发送账号，多个账号用逗号分隔（仅限短信类型） |
| scene | string | 是 | 发送场景标识（如 `code`=验证码） |

- **响应**: 成功返回 `{ "code": 200, "msg": "success" }`，失败返回错误信息

---

## 二、User 模块（🔒 需要登录）

### 2.1 获取用户信息

- **URL**: `POST /user/userInfo`
- **参数**: `token`

---

### 2.2 获取用户账户总览

- **URL**: `POST /user/userAccount`
- **参数**: `token`
- **响应**: 包含平台账户、钱包资产、收益等汇总数据

---

### 2.3 获取账户历史趋势

- **URL**: `POST /user/getUserHistoryMoney`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| time | string | 是 | 时间范围（如 60m, 24h, 7d） |
| cid | int | 否 | 币种ID，0=平台账户 |
| account | string | 否 | 账户类型标识 |
| atype | int | 否 | 1=钱包账户, 0=平台账户 |

---

### 2.4 切换真实/模拟账户

- **URL**: `POST /user/changeUserType`
- **参数**: `token`
- **响应**: `{ "data": { "token": "新token" } }`

---

### 2.5 充值提交

- **URL**: `POST /user/recharge`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| re_id | int | 是 | 充值方式ID |
| address | string | 是 | 充值地址 |

---

### 2.6 获取充值记录

- **URL**: `POST /user/getRecodeList`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| status | string | 是 | 状态，逗号分隔（如 `0,1,2`） |

---

### 2.7 绑定上级

- **URL**: `POST /user/bindParent`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| phone | string | 是 | 上级手机号 |

---

### 2.8 发起支付

- **URL**: `POST /user/pay`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| mid | int | 是 | 支付方式ID |
| money | float | 是 | 支付金额 |
| info | string | 否 | 支付说明 |
| provider | string | 否 | 支付环境，默认 `web` |
| type | int | 是 | 1=充值, 2=下单 |

- **响应**: `{ "data": { "type": "支付类型", "data": "支付数据" } }`

---

### 2.9 获取提现配置

- **URL**: `POST /user/getWithConfig`
- **参数**: `token`

---

### 2.10 获取提现信息

- **URL**: `POST /user/getUserWithrawInfo`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | string | 否 | `wallet`=虚拟币, `bank`=银行卡 |

---

### 2.11 提交提现

- **URL**: `POST /user/withraw`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | string | 是 | `wallet`=虚拟币提现, `bank`=银行卡提现 |
| money | float | 是 | 提现金额 |
| wid | int | 是 | 提现钱包ID |
| net | string | 条件 | 提现网络（wallet类型时必填） |
| address | string | 条件 | 提现地址（wallet类型时必填） |
| id | int | 否 | 已保存的钱包/银行卡ID |
| username | string | 条件 | 持卡人姓名（bank类型时必填） |
| bankname | string | 条件 | 银行名称（bank类型时必填） |
| bankno | string | 条件 | 银行卡号（bank类型时必填） |

---

### 2.12 获取所有钱包信息

- **URL**: `POST /user/walletType`
- **参数**: `token`

---

### 2.13 闪兑

- **URL**: `POST /user/shandui`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| form | int | 是 | 来源钱包ID |
| to | int | 是 | 目标钱包ID |
| money | float | 是 | 兑换金额 |

---

### 2.14 划转

- **URL**: `POST /user/huazhuan`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| from | string | 是 | 来源钱包类型 |
| to | string | 是 | 目标钱包类型 |
| coin | int | 是 | 币种ID |
| money | float | 是 | 划转金额 |

---

### 2.15 WebSocket订阅分组

- **URL**: `POST /user/sub`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| code | array | 是 | 分组代码数组 |
| linkId | string | 是 | 连接ID |

---

### 2.16 获取钱包数据

- **URL**: `POST /user/getWallet`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | string | 是 | 钱包类型 |
| kid | int | 否 | 币种ID |

---

### 2.17 身份证认证 - 提交

- **URL**: `POST /user/sfzrz`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| name | string | 是 | 姓名 |
| idNumber | string | 是 | 身份证号 |
| frontImage | string | 是 | 正面图片URL |
| backImage | string | 是 | 背面图片URL |
| holdingImage | string | 是 | 手持图片URL |
| id | int | 否 | 已有记录ID（编辑时传） |

---

### 2.18 身份证认证 - 获取

- **URL**: `POST /user/getSfz`
- **参数**: `token`

---

### 2.19 护照认证 - 提交

- **URL**: `POST /user/hzrz`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| name | string | 是 | 姓名 |
| idNumber | string | 是 | 证件号 |
| frontImage | string | 是 | 正面图片URL |
| id | int | 否 | 已有记录ID（编辑时传） |

---

### 2.20 护照认证 - 获取

- **URL**: `POST /user/getHz`
- **参数**: `token`

---

### 2.21 国际证件认证 - 提交

- **URL**: `POST /user/gjrz`
- **参数**: 同身份证认证（name, idNumber, frontImage, backImage, holdingImage, id）

---

### 2.22 国际证件认证 - 获取

- **URL**: `POST /user/getGj`
- **参数**: `token`

---

### 2.23 安全中心状态

- **URL**: `POST /user/anquan`
- **参数**: `token`
- **响应**: 返回各项认证状态（身份证/护照/国际证件/邮箱/支付密码/手机）

---

### 2.24 修改用户信息（绑定邮箱/手机/密码等）

- **URL**: `POST /user/bind`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| password | string | 否 | 新密码 |
| paypassword | string | 否 | 新支付密码 |
| email | string | 否 | 新邮箱 |
| mobile | string | 否 | 新手机号 |

---

### 2.25 获取收益报告

- **URL**: `POST /user/getMoney`
- **参数**: `token`

---

### 2.26 获取资金类型菜单

- **URL**: `POST /user/getMonetType`
- **参数**: `token`

---

### 2.27 获取资金流水

- **URL**: `POST /user/getMoneyLog`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| size | int | 否 | 每页条数，默认10 |
| type | int | 否 | 资金类型，0=全部 |

---

### 2.28 银行卡管理

| 接口 | URL | 参数 |
|------|-----|------|
| 列表 | `POST /user/bankList` | `token`, `size` |
| 添加 | `POST /user/bankAdd` | `token`, `bank_name`, `bank_account`, `bank_card` |
| 编辑 | `POST /user/bankEdit` | `token`, `id`, 其他需修改字段 |
| 删除 | `POST /user/bankDel` | `token`, `id` |

---

### 2.29 钱包地址管理

| 接口 | URL | 参数 |
|------|-----|------|
| 列表 | `POST /user/addressList` | `token`, `size` |
| 添加 | `POST /user/addressAdd` | `token`, `kid`(币种ID), `address` |
| 编辑 | `POST /user/addressEdit` | `token`, `id`, 其他需修改字段 |
| 删除 | `POST /user/addressDel` | `token`, `id` |

---

### 2.30 资产变动明细

- **URL**: `POST /user/moneylog`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| scen | int | 否 | 场景类型 |
| size | int | 否 | 每页条数，默认10 |
| isky | int | 否 | 收入/支出筛选 |
| type | int | 否 | 类型分类 |
| part | int | 否 | 1=平台账户, 2=钱包类型 |
| kid | int | 否 | 币种ID |
| pt | int | 否 | 平台账户类型 |

---

## 三、Order 模块（🔒 需要登录）

### 3.1 秒合约下单

- **URL**: `POST /order/heyue`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| time | int | 是 | 订单时间（秒） |
| money | float | 是 | 下单金额 |
| id | int | 是 | 币种ID |
| type | string | 是 | `buy`=买, `sell`=卖 |
| ordert | string | 否 | 定时下单时间 |
| ctime | int | 否 | 客户端时间戳（毫秒） |

---

### 3.2 合约委托记录/最新成交

- **URL**: `POST /order/heyue_recode_index`
- **参数**: `token`

---

### 3.3 获取合约记录

- **URL**: `POST /order/getHeyueRecode`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 是 | 0=进行中, 1=已完成 |

---

### 3.4 借贷 - 获取配置

- **URL**: `POST /order/jiedai`
- **参数**: `token`

---

### 3.5 借贷 - 下单

- **URL**: `POST /order/senddaikuan`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| money | float | 是 | 借款金额 |
| day | int | 是 | 借款天数 |
| sc | int | 是 | 质押币种ID |
| tc | int | 是 | 放款币种ID |

---

### 3.6 借贷记录

- **URL**: `POST /order/jiedai_recode`
- **参数**: `token`

---

### 3.7 永续合约下单

- **URL**: `POST /order/yxorder`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 是 | 0=逐仓, 1=全仓 |
| gg | int | 是 | 杠杆倍数 |
| tm | int | 是 | 0=市价, 1=限价 |
| kid | int | 是 | 币种ID |
| wid | int | 是 | 钱包币种ID |
| money | float | 是 | 下单数量 |
| ptype | int | 是 | 0=买进(做多), 1=卖出(做空) |
| price | float | 条件 | 限价单挂单价（tm=1时必填） |
| isyk | int | 否 | 是否开启止盈止损：0否 1是 |
| stop_profit_price | float | 否 | 止盈价 |
| stop_loss_price | float | 否 | 止损价 |

---

### 3.8 永续策略下单

- **URL**: `POST /order/clsuborder`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 策略ID |
| money | float | 是 | 下单金额 |

---

### 3.9 永续合约平仓

- **URL**: `POST /order/yxcloseorder`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 是 | 0=逐仓, 1=全仓 |
| tm | int | 是 | 0=市价, 1=限价 |
| kid | int | 是 | 币种ID |
| num | float | 是 | 平仓数量 |
| ptype | int | 是 | 0=平多, 1=平空 |
| price | float | 条件 | 限价平仓价格（tm=1时必填） |

---

### 3.10 手动平仓（按持仓ID）

- **URL**: `POST /order/manualClosePosition`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| position_id | int | 是 | 持仓记录ID |
| tm | int | 是 | 0=市价, 1=限价 |
| num | float | 是 | 平仓数量 |
| price | float | 条件 | 限价平仓价格 |

---

### 3.11 永续合约资产

- **URL**: `POST /order/yxZc`
- **参数**: `token`

---

### 3.12 永续合约持仓

- **URL**: `POST /order/yxCw`
- **参数**: `token`

---

### 3.13 永续合约挂单/委托

- **URL**: `POST /order/yxGd`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 否 | 1=挂单中, 2=已成交, 3=已取消 |

---

### 3.14 锁仓赚币 - 下单

- **URL**: `POST /order/suocang`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 产品ID |
| money | float | 是 | 下单金额 |

---

### 3.15 锁仓赚币 - 记录

- **URL**: `POST /order/suocang_recode`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 否 | 状态筛选 |

---

### 3.16 锁仓赚币 - 赎回

- **URL**: `POST /order/shuhui`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 订单ID |

---

### 3.17 现货下单

- **URL**: `POST /order/ddorder`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| kid | int | 是 | 币种ID |
| price | float | 是 | 价格 |
| money | float | 是 | 数量 |
| side | int | 是 | 1=卖出, 0=买入 |
| type | string | 否 | 订单类型，默认 `limit` |

---

### 3.18 现货订单列表

- **URL**: `POST /order/ddorderList`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| kid | int | 是 | 币种ID |
| size | int | 否 | 每页条数，默认10 |

---

## 四、Kline 模块（无需登录）

### 4.1 涨幅榜

- **URL**: `POST /kline/zfbd`
- **参数**: 无

---

### 4.2 获取策略列表

- **URL**: `POST /kline/getCelue`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| num | int | 否 | 数量，默认1 |

---

### 4.3 策略分页列表

- **URL**: `POST /kline/clindex`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| size | int | 否 | 每页条数，默认1 |

---

### 4.4 策略详情

- **URL**: `POST /kline/getCelueDetail`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| id | int | 是 | 策略ID |

---

### 4.5 获取系统支持类型

- **URL**: `POST /kline/getType`
- **参数**: 无

---

### 4.6 币种列表

- **URL**: `POST /kline/index`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| limit | int | 否 | 每页条数，默认10 |
| type | string | 否 | 类型筛选 |

---

### 4.7 获取历史K线

- **URL**: `POST /kline/getHistory`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| code | array | 是 | 币种代码数组 |

---

### 4.8 获取最新K线

- **URL**: `POST /kline/getNewKline`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| code | array | 是 | 币种代码数组 |

---

### 4.9 单币种策略

- **URL**: `POST /kline/getDanCelue`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| limit | int | 否 | 数量，默认10 |

---

### 4.10 获取趋势数据

- **URL**: `POST /kline/getQushi`
- **参数**: 无

---

### 4.11 获取市场行情

- **URL**: `POST /kline/getMarket`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| limit | int | 否 | 限制数量，0=不限 |

---

### 4.12 获取系统时间周期

- **URL**: `POST /kline/getTime`
- **参数**: 无

---

### 4.13 获取合约配置

- **URL**: `POST /kline/klineConfig`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| id | int | 是 | 币种ID |
| type | string | 是 | 类型，如 `mheyue` |

---

### 4.14 全局合约委托记录/成交

- **URL**: `POST /kline/heyue_recode_index`
- **参数**: 无

---

### 4.15 全局永续委托记录

- **URL**: `POST /kline/yongxu_recode_index`
- **参数**: 无

---

### 4.16 获取深度数据

- **URL**: `POST /kline/dep`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| code | array | 是 | 币种代码数组 |

---

### 4.17 永续合约配置

- **URL**: `POST /kline/yongxu`
- **参数**: 无
- **响应**: 返回钱包类型和保证金率

---

## 五、C2c 模块（🔒 需要登录）

### 5.1 C2C首页数据

- **URL**: `POST /c2c/index`
- **参数**: `token`

---

### 5.2 C2C钱包

- **URL**: `POST /c2c/wallet`
- **参数**: `token`

---

### 5.3 商家订单列表

- **URL**: `POST /c2c/trader_recode`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| side | int | 否 | 方向：0=全部 |
| code | string | 否 | 法币类型（如 CNY） |
| min | float | 否 | 最小金额 |
| max | float | 否 | 最大金额 |
| kid | int | 否 | 币种ID |
| size | int | 否 | 每页条数，默认10 |

---

### 5.4 用户订单列表

- **URL**: `POST /c2c/user_recode`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| size | int | 否 | 每页条数，默认10 |
| type | int | 否 | 状态筛选 |

---

### 5.5 订单详情

- **URL**: `POST /c2c/getDetail`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 订单ID |

---

### 5.6 C2C用户下单

- **URL**: `POST /c2c/order`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| money | float | 是 | 下单金额 |
| oid | int | 是 | 商家订单ID |
| type | int | 是 | 0=支付宝, 1=微信, 2=银行卡 |

---

### 5.7 商家处理打款（改变状态）

- **URL**: `POST /c2c/changeStatus`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 订单ID |

---

### 5.8 用户确认收款

- **URL**: `POST /c2c/sureStatus`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 订单ID |

---

### 5.9 商家发布订单

- **URL**: `POST /c2c/trader_order`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| money | float | 是 | 额度 |
| side | int | 是 | 0=卖出, 1=买入 |
| kid | int | 是 | 币种ID |
| type | int | 是 | 支付方式 |
| lv | float | 是 | 汇率 |
| min | float | 是 | 最小金额 |
| max | float | 是 | 最大金额 |

---

### 5.10 商家取消/提取订单

- **URL**: `POST /c2c/trader_clear`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| oid | int | 是 | 订单ID |
| money | float | 否 | 取出金额，0=全部提取 |

---

### 5.11 用户待处理资产

- **URL**: `POST /c2c/user_assetcs`
- **参数**: `token`

---

## 六、News 模块（🔒 需要登录）

| 接口 | URL | 参数 |
|------|-----|------|
| 新闻分类列表 | `POST /news/index` | `token` |
| 新闻详情 | `POST /news/detail` | `token`, `id` |
| 按标题查新闻 | `POST /news/bytitle` | `token`, `title` |
| 分类新闻列表 | `POST /news/nlist` | `token`, `cid` |

---

## 七、Team 模块（🔒 需要登录）

### 7.1 团队首页

- **URL**: `POST /team/index`
- **参数**: `token`
- **响应**: 邀请码、邀请链接、邀请人数、总佣金

---

### 7.2 团队详情

- **URL**: `POST /team/info`
- **参数**: `token`
- **响应**: 邀请人数、总佣金、今日佣金、本月佣金、一级团队成员列表

---

## 八、Zixuan 模块（🔒 需要登录）

### 8.1 自选列表

- **URL**: `POST /zixuan/index`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| limit | int | 否 | 每页条数，默认10 |
| type | string | 否 | 类型筛选 |

---

### 8.2 添加自选

- **URL**: `POST /zixuan/add`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| kid | int | 是 | 币种ID |

---

### 8.3 删除自选

- **URL**: `POST /zixuan/del`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| kid | int | 是 | 币种ID |

---

## 九、Suocang 模块（🔒 需要登录）

### 9.1 锁仓产品列表

- **URL**: `POST /suocang/index`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| size | int | 否 | 每页条数，默认10 |

---

### 9.2 锁仓产品详情

- **URL**: `POST /suocang/getDetail`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| id | int | 是 | 产品ID |

---

## 十、NFT 模块（🔒 需要登录）

### 10.1 NFT市场概览

- **URL**: `POST /nft/info`
- **参数**: `token`

---

### 10.2 NFT资产列表

- **URL**: `POST /nft/index`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| type | int | 否 | 1=初始资产, 2=二次销售, 3=可出售, 4=用户资产, 5=锁定中, 6=交易中, 7=热门 |
| user_id | int | 否 | 指定用户 |
| p_id | int | 否 | 平台资产筛选 |
| cid | int | 否 | 系列ID |
| mid | int | 否 | 商家ID |
| size | int | 否 | 每页条数，默认10 |

---

### 10.3 NFT系列列表

- **URL**: `POST /nft/coll`
- **参数**: `token`, `type`, `size`

---

### 10.4 NFT系列批量获取

- **URL**: `POST /nft/collectionList`
- **参数**: `token`, `size`

---

### 10.5 NFT商家列表

- **URL**: `POST /nft/merchantList`
- **参数**: `token`, `size`

---

### 10.6 NFT商家详情

- **URL**: `POST /nft/getMerchant`
- **参数**: `token`, `id`

---

### 10.7 NFT系列详情

- **URL**: `POST /nft/collection`
- **参数**: `token`, `id`

---

### 10.8 NFT资产详情

- **URL**: `POST /nft/assets`
- **参数**: `token`, `id`

---

### 10.9 用户NFT资产

- **URL**: `POST /nft/getNftRecode`
- **参数**: `token`

---

### 10.10 NFT下单（购买）

- **URL**: `POST /nft/order`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| token | string | 是 | 认证token |
| aid | int | 是 | 资产ID |

---

## 十一、Pay 模块（无需登录）

### 11.1 支付回调

- **URL**: `POST /pay/callback/{type}`
- **说明**: 第三方支付异步通知接口，`type` 为支付渠道标识

---

> **接口统计**：共 11 个模块，约 **80+** 个接口。其中约 60+ 个接口需要登录认证（携带 `token`）。

---

## 十二、Area 模块（无需登录）

### 12.1 获取全球国家列表

- **URL**: `POST /contry`
- **参数**: 无
- **响应**: 返回全球所有国家列表（`AreaRegions` 全量数据）

---

### 12.2 获取市级城市列表

- **URL**: `POST /region`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| cid | int | 否 | 国家ID，默认 `45`（中国） |
| sid | int | 否 | 省份ID，传则筛选该省下的市 |

- **响应**: 返回 `level=1` 的市级城市列表

---

### 12.3 获取省份列表

- **URL**: `POST /area`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| cid | int | 否 | 国家ID，默认 `45`（中国） |

- **响应**: 返回指定国家的所有省份/州列表

---

### 12.4 获取区/县列表

- **URL**: `POST /area_list`
- **参数**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| cid | int | 否 | 国家ID，默认 `45`（中国） |
| sid | int | 否 | 省份ID，传则筛选该省下 |
| id | int | 否 | 城市ID，传则筛选该市下的区/县 |

- **响应**: 返回指定条件下的城市/区县列表