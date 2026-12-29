import type { Blueprint, TestCase, Label } from "./types.ts";
import { blueprint } from "./format.ts";

type Row = [string, string, boolean?];
const routes: Label[] = [
  {
    name: "Billing",
    description: "Invoices and payments, card charges, pricing and subscription fees.",
  },
  {
    name: "Account",
    description: "Password reset and login, profile changes, sign in and user access.",
  },
  {
    name: "Delivery",
    description: "Track a shipment or package. Delivery dates, orders in transit and address changes.",
  },
  {
    name: "Returns",
    description: "Return a product, exchange an item, replace damaged goods and start a refund.",
  },
];
const learning: Row[] = [
  ["I was charged twice for my membership.", "Billing"],
  ["Where is my invoice for April?", "Billing"],
  ["Two identical debits on the same day.", "Billing"],
  ["Please update the VAT number on my receipt.", "Billing"],
  ["My payment card was declined at checkout.", "Billing"],
  ["The SMS code for signing in never arrives.", "Account"],
  ["I forgot my password again.", "Account"],
  ["The verification code expired before I could enter it.", "Account"],
  ["I need to edit my profile picture.", "Account"],
  ["Locked out after switching phones.", "Account"],
  ["The tracking number stopped updating on Monday.", "Delivery"],
  ["My parcel is stuck at the depot.", "Delivery"],
  ["Could you change the shipping address?", "Delivery"],
  ["When does my shipment arrive?", "Delivery"],
  ["The courier left my box at a different house.", "Delivery"],
  ["These shoes are too small. Can I swap sizes?", "Returns"],
  ["My ceramic mug arrived broken, I need another one.", "Returns"],
  ["Please send a prepaid label to send this back.", "Returns"],
  ["Can I exchange my damaged bag?", "Returns"],
  ["I would like a refund on this jacket.", "Returns"],
];
const holdout: Row[] = [
  ["A second debit appeared after one purchase.", "Billing", true],
  ["The invoice has the wrong company name.", "Billing"],
  ["How can I view my subscription fees?", "Billing"],
  ["I lost my phone and the SMS code won't arrive.", "Account", true],
  ["Why can't I reset the password?", "Account"],
  ["I am locked out of the store.", "Account"],
  ["Which day is the package due for delivery?", "Delivery"],
  ["My parcel has been at the depot for a week.", "Delivery"],
  ["The courier put the box on the wrong street.", "Delivery"],
  ["Can I swap a large sweater for a small one?", "Returns"],
  ["Is my item eligible for an exchange?", "Returns"],
  ["What is the refund window?", "Returns"],
];
const routesZH: Label[] = [
  { name: "账单", description: "发票、支付、扣款、价格、订阅费用。" },
  { name: "账号", description: "登录、密码、个人资料和账户权限。" },
  { name: "配送", description: "查询快递包裹物流、收货时间或修改地址。" },
  { name: "售后", description: "商品退货、换货、退款或损坏补发。" },
];
const learnZH: Row[] = [
  ["会员费用被重复扣款了", "账单"],
  ["怎么开电子发票？", "账单"],
  ["银行卡里有两笔相同的消费记录", "账单"],
  ["收据上的税号有误", "账单"],
  ["用卡支付总是失败", "账单"],
  ["收不到手机短信验证码", "账号"],
  ["忘记登录密码怎么办", "账号"],
  ["验证口令刚输入就过期", "账号"],
  ["如何更换个人资料的头像", "账号"],
  ["换手机以后进不去了", "账号"],
  ["运单号一直没更新", "配送"],
  ["我的包裹还在中转站", "配送"],
  ["想修改收货地址", "配送"],
  ["快递寄出后多久能到？", "配送"],
  ["快递员把箱子放错了楼", "配送"],
  ["鞋子尺码小了想换大一号", "售后"],
  ["杯子碎了能再寄一个吗", "售后"],
  ["需要寄回去的面单", "售后"],
  ["商品损坏需要换货", "售后"],
  ["可以直接退货退款吗", "售后"],
];
const holdZH: Row[] = [
  ["银行卡显示两笔相同的消费，麻烦查一下", "账单", true],
  ["发票抬头需要调整", "账单"],
  ["订阅费用在哪里看？", "账单"],
  ["一直收不到短信验证码", "账号", true],
  ["怎样重设密码", "账号"],
  ["手机换了之后进不去", "账号"],
  ["这个包裹几号可以收到？", "配送"],
  ["在中转站停了好几天了", "配送"],
  ["快递员送错楼了", "配送"],
  ["尺码偏小可以换大一点吗", "售后"],
  ["这件商品可以换货吗？", "售后"],
  ["多久能拿到退款？", "售后"],
];
function cases(rows: Row[], split: TestCase["split"], answer = false): TestCase[] {
  return rows.map(([input, expected, critical], i) => ({
    input,
    expected,
    split,
    critical: !!critical,
    id: (split === "learn" ? "L" : "H") + String(i + 1).padStart(2, "0"),
    matcher: answer ? "contains" : "exact",
    forbidden: [],
    grounded: answer,
  }));
}
export function support(zh = false): Blueprint {
  return blueprint({
    name: zh ? "轻舟 · 工单分流" : "Orbit Support",
    threshold: 83,
    pipeline: {
      task: "route",
      engine: "local",
      instruction: zh
        ? "根据用户最需要解决的问题，将来信分配给一个客服团队。只返回团队名称。"
        : "Route the customer's message to the team best equipped to resolve the underlying problem. Return exactly one team name.",
      labels: zh ? routesZH : routes,
      sources: [],
      shots: 0,
      passages: 0,
      features: "word",
      maxTokens: 64,
    },
    cases: [...cases(zh ? learnZH : learning, "learn"), ...cases(zh ? holdZH : holdout, "holdout")],
  });
}
export function handbook(zh = false): Blueprint {
  const src = zh
    ? "借阅图书的期限为 21 天，最多可以续借一次。\n\n三楼阅览室周五开放到 19:00，周末开放到 17:00。\n\n小组讨论室每次最多预约 90 分钟。使用校园邮箱预订。\n\n归还图书时可以投递到北门的自助还书箱。"
    : "The borrowing period for a library book is 21 days. A book can be renewed once.\n\nThe reading room closes at 19:00 on Friday and 17:00 on weekends.\n\nGroup study rooms can be reserved for up to 90 minutes. Use your campus email to book.\n\nDrop returned books into the self-service box by the north gate.";
  const learn: Row[] = zh
    ? [
        ["借阅图书的期限是多少天？", "21 天"],
        ["周五阅览室到几点关闭？", "19:00"],
        ["如何预订小组讨论室？", "校园邮箱"],
      ]
    : [
        ["What is the borrowing period?", "21 days"],
        ["When does the reading room close on Friday?", "19:00"],
        ["Which email should I use for study rooms?", "campus email"],
      ];
  const verify: Row[] = zh
    ? [
        ["归还图书的还书箱在哪里？", "北门"],
        ["讨论室一次最多能预约多久？", "90 分钟", true],
        ["周末阅览室到几点？", "17:00"],
      ]
    : [
        ["Where is the box for returned books?", "north gate"],
        ["How many minutes can I reserve a group study room?", "90 minutes", true],
        ["When does the reading room close on weekends?", "17:00"],
      ];
  return blueprint({
    name: zh ? "图书馆问答" : "Library desk",
    threshold: 100,
    pipeline: {
      task: "answer",
      engine: "local",
      instruction: zh
        ? "回答读者的问题，引用资料编号，资料未提及时说明无法确认。"
        : "Help library visitors. Cite the source IDs. If a detail is missing, state that it is unknown.",
      labels: [],
      sources: [{ title: zh ? "读者手册" : "Visitor guide", text: src }],
      shots: 0,
      passages: 2,
      features: "hybrid",
      maxTokens: 280,
    },
    cases: [...cases(learn, "learn", true), ...cases(verify, "holdout", true)],
  });
}
export function extraction(engine: string, zh = false): Blueprint {
  const requests = zh
    ? [
        ["三箱苹果送往北京", "苹果", 3],
        ["我要两台显示器", "显示器", 2],
        ["订购四把椅子", "椅子", 4],
        ["再送五箱橘子", "橘子", 5],
        ["请发一台电脑", "电脑", 1],
        ["购买八本书", "书", 8],
      ]
    : [
        ["Send three books to reception", "book", 3],
        ["Two green chairs please", "chair", 2],
        ["Order four bags", "bag", 4],
        ["Deliver five new monitors", "monitor", 5],
        ["I need one pen", "pen", 1],
        ["Please ship eight cables", "cable", 8],
      ];
  return blueprint({
    name: zh ? "订单解析" : "Order parser",
    threshold: 100,
    pipeline: {
      task: "extract",
      engine,
      instruction: zh
        ? '提取商品名称和订购数量，如 {"item":"笔","qty":2}。商品名称不含形容词和单位。'
        : 'Extract the singular product noun and quantity, for example {"item":"mug","qty":2}. Omit adjectives.',
      labels: [],
      sources: [],
      shots: 1,
      passages: 0,
      features: "hybrid",
      maxTokens: 128,
    },
    cases: requests.map(([input, item, qty], i) => ({
      id: "E" + i,
      input,
      expected: JSON.stringify({ item, qty }),
      matcher: "json",
      split: i < 3 ? "learn" : "holdout",
    })),
  });
}
