// 青屿 全局行程引擎（非模块）
var places = DATA.places;
// planner.js — 浏览器端行程规划引擎（免 Node）
// 纯前端可跑：解析需求、智能选址、路线/交通/比价、预算分类、天气/预约提醒。


const R = 6371;
function haversine(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function parseRequirement(text = "") {
  const p = { budget: null, people: null, startHour: 10, vibes: [], raw: text };
  const mB = text.match(/人均\s*(\d+)/) || text.match(/预算\s*(\d+)/) || text.match(/(\d+)\s*(?:以内|元|块)/);
  if (mB) p.budget = Number(mB[1]);
  const mP = text.match(/(\d+)\s*人/);
  if (mP) p.people = Number(mP[1]);
  if (/上午|早上|早餐/.test(text)) p.startHour = 9;
  else if (/中午|午餐/.test(text)) p.startHour = 11;
  else if (/下午|午后/.test(text)) p.startHour = 14;
  else if (/晚上|傍晚|夜/.test(text)) p.startHour = 18;
  const vibes = [
    ["海鲜", /海鲜|蛤蜊|鱼|虾|蟹/],
    ["咖啡甜点", /咖啡|甜|奶茶/],
    ["看海", /看海|海边|日落|沙滩/],
    ["夜景", /夜景|灯光|夜游/],
    ["亲子", /亲子|带娃|孩子|儿童/],
    ["文化", /博物馆|历史|文化|展览|故居/],
    ["啤酒", /啤酒|原浆/],
    ["登山", /登山|崂山|爬山/],
    ["温泉", /温泉|泡汤/],
    ["安静", /安静|慢|人少/],
  ];
  for (const [v, re] of vibes) if (re.test(text)) p.vibes.push(v);
  return p;
}

const INTERESTS = ["美食", "看海", "拍照打卡", "人文历史", "亲子乐园", "夜生活", "咖啡文艺", "登山户外", "温泉康养", "购物"];
const GROUPS = ["独自旅行", "情侣", "朋友聚会", "宿舍出游", "亲子家庭", "带父母", "班级研学"];

const INTEREST_MAP = {
  "美食": ["美食", "小吃夜市"],
  "看海": ["看海沙滩", "景点地标"],
  "拍照打卡": ["景点地标", "看海沙滩", "咖啡甜品"],
  "人文历史": ["文化展馆", "景点地标"],
  "亲子乐园": ["亲子娱乐", "景点地标"],
  "夜生活": ["夜生活", "小吃夜市"],
  "咖啡文艺": ["咖啡甜品", "文化展馆"],
  "登山户外": ["景点地标", "看海沙滩"],
  "温泉康养": ["亲子娱乐"],
  "购物": ["小吃夜市"],
};
const GROUP_MAP = {
  "独自旅行": { people: 1, defaultBudget: 300 },
  "情侣": { people: 2, defaultBudget: 500 },
  "朋友聚会": { people: 3, defaultBudget: 600 },
  "宿舍出游": { people: 4, defaultBudget: 500 },
  "亲子家庭": { people: 3, defaultBudget: 800 },
  "带父母": { people: 3, defaultBudget: 1000 },
  "班级研学": { people: 10, defaultBudget: 400 },
};

const RESERVE = {
  pijiu: "需提前预约讲解/品酒场次",
  haijun: "需实名预约，带好身份证",
  laoshan: "旺季需提前预约门票与索道",
  jidi: "建议提前购票并预约表演场次",
  fangte: "节假日需提前预约入园",
  haiquanwan: "建议提前预约温泉时段",
  haidishi: "需实名预约入馆",
  dianying: "建议提前预约参观场次",
};

function getWeather(days = 3) {
  const conds = [
    { cond: "晴", icon: "☀️", tempLow: 2, tempHigh: 9 },
    { cond: "多云", icon: "⛅", tempLow: 3, tempHigh: 8 },
    { cond: "阴", icon: "☁️", tempLow: 1, tempHigh: 7 },
    { cond: "小雨", icon: "🌦️", tempLow: 3, tempHigh: 6 },
    { cond: "大风", icon: "🌬️", tempLow: 0, tempHigh: 6 },
  ];
  const out = [];
  const base = new Date();
  for (let i = 0; i < Math.max(1, days); i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const w = conds[(d.getDate() + i * 3) % conds.length];
    out.push({ date: `${d.getMonth() + 1}月${d.getDate()}日`, cond: w.cond, icon: w.icon, tempLow: w.tempLow, tempHigh: w.tempHigh });
  }
  return out;
}

function suggestPlaces(allPlaces, { interests = [], group, days = 1, budget = 800 } = {}) {
  const target = Math.min(9, Math.max(3, Math.round(days * 3)));
  const catSet = new Set();
  for (const i of interests) for (const c of INTEREST_MAP[i] || []) catSet.add(c);
  const lowBudget = budget <= 400;
  const scored = allPlaces
    .filter((p) => !p.overnight)
    .map((p) => {
      let s = p.rating;
      if (catSet.has(p.category)) s += 3;
      for (const t of p.tags) if (interests.some((i) => t.includes(i) || i.includes(t))) s += 1.2;
      if (lowBudget && p.avgPrice === 0) s += 2;
      if (lowBudget && p.avgPrice > 80) s -= 1.5;
      if (p.deal) s += 0.4;
      return { p, s };
    })
    .sort((a, b) => b.s - a.s);
  const picked = [];
  const catCount = {};
  const cap = Math.max(2, Math.ceil(target / 6) + 1);
  for (const { p } of scored) {
    if (picked.length >= target) break;
    if ((catCount[p.category] || 0) >= cap) continue;
    picked.push(p);
    catCount[p.category] = (catCount[p.category] || 0) + 1;
  }
  if (days >= 2) {
    const hotel = allPlaces.filter((p) => p.overnight).sort((a, b) => b.rating - a.rating)[0];
    if (hotel && !picked.some((x) => x.id === hotel.id)) picked.push(hotel);
  }
  return picked.map((p) => p.id);
}

function transitBetween(a, b, people) {
  const d = haversine(a, b);
  if (d < 1.2) return { mode: "步行", distance: Math.round(d * 10) / 10, timeMin: Math.max(8, Math.round((d / 5) * 60)), pricePerPerson: 0 };
  if (d < 8) {
    const fare = 10 + 2.3 * d;
    return { mode: "打车", distance: Math.round(d * 10) / 10, timeMin: Math.round(15 + (d / 30) * 60), pricePerPerson: Math.round(fare / Math.max(1, people)) };
  }
  return { mode: "地铁/公交", distance: Math.round(d * 10) / 10, timeMin: Math.round(30 + (d / 40) * 60), pricePerPerson: 4 };
}

function visitDuration(p) {
  switch (p.category) {
    case "美食":
    case "小吃夜市":
      return 90;
    case "咖啡甜品":
      return 60;
    case "亲子娱乐":
      return 180;
    case "夜生活":
      return 120;
    case "住宿":
      return 0;
    default:
      return 120;
  }
}

function fmtMin(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}小时${m ? m + "分" : ""}` : `${m}分钟`;
}
function fmtClock(min) {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
function orderPlaces(selected) {
  if (selected.length <= 1) return selected.slice();
  const rest = selected.slice();
  const ordered = [rest.shift()];
  while (rest.length) {
    const last = ordered[ordered.length - 1];
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < rest.length; i++) {
      const d = haversine(last, rest[i]);
      if (d < bestD) { bestD = d; best = i; }
    }
    ordered.push(rest.splice(best, 1)[0]);
  }
  return ordered;
}
function dealFor(p) {
  if (!p.deal) return null;
  return { source: p.deal.source, price: p.deal.price, original: p.deal.original, save: p.deal.original - p.deal.price };
}
function costPerPerson(p) {
  if (p.avgPrice === 0) return 0;
  if (p.deal) return p.deal.price;
  return p.avgPrice;
}
function buildDay(dayPlaces, startMin, people) {
  const steps = [];
  let clock = startMin;
  let transitTotal = 0;
  for (let i = 0; i < dayPlaces.length; i++) {
    const place = dayPlaces[i];
    let transit = null;
    if (i > 0) {
      transit = transitBetween(dayPlaces[i - 1], place, people);
      clock += transit.timeMin;
      transitTotal += transit.pricePerPerson;
    }
    const dur = visitDuration(place);
    const arrive = clock;
    const leave = place.overnight ? clock : clock + dur;
    steps.push({
      place,
      transit,
      arrive: fmtClock(arrive),
      leave: place.overnight ? "入住" : fmtClock(leave),
      costPerPerson: costPerPerson(place),
      overnight: !!place.overnight,
      deal: dealFor(place),
    });
    clock = place.overnight ? clock : leave;
  }
  return { steps, transitPerPerson: Math.round(transitTotal), visitPerPerson: steps.reduce((s, x) => s + x.costPerPerson, 0), durationMin: clock - startMin };
}
function distribute(ordered, days) {
  const per = Math.ceil(ordered.length / Math.max(1, days));
  const chunks = [];
  for (let i = 0; i < ordered.length; i += per) chunks.push(ordered.slice(i, i + per));
  return chunks;
}
function bucket(category) {
  if (["美食", "小吃夜市", "咖啡甜品"].includes(category)) return "餐饮";
  if (["景点地标", "看海沙滩", "文化展馆", "亲子娱乐", "夜生活"].includes(category)) return "门票/景点";
  if (category === "住宿") return "住宿";
  return "其他";
}
function cheaperAlternative(place, allPlaces, ids) {
  const opts = allPlaces
    .filter((p) => p.category === place.category && p.id !== place.id && !ids.includes(p.id) && p.avgPrice > 0 && p.avgPrice < place.avgPrice)
    .sort((a, b) => a.avgPrice - b.avgPrice);
  const best = opts[0];
  if (!best) return null;
  return { name: best.name, altPrice: best.avgPrice, save: Math.round(place.avgPrice - best.avgPrice) };
}
function buildReminders(selectedIds, allPlaces, days) {
  const weather = getWeather(days);
  const reservations = [];
  for (const id of selectedIds) {
    const note = RESERVE[id];
    if (note) { const p = allPlaces.find((x) => x.id === id); if (p) reservations.push({ name: p.name, note }); }
  }
  const traffic = [];
  const cats = selectedIds.map((id) => allPlaces.find((x) => x.id === id)?.category);
  if (cats.some((c) => c === "看海沙滩" || c === "景点地标")) traffic.push("海边景点建议避开节假日高峰，清晨或傍晚光线好、人也少。");
  if (selectedIds.includes("laoshan")) traffic.push("崂山索道旺季可能排队，建议早到。");
  if (cats.some((c) => c === "夜生活" || c === "小吃夜市")) traffic.push("夜市与酒吧街晚 6 点后更热闹，留意末班地铁时间。");
  if (weather.some((w) => w.cond.includes("雨"))) traffic.push("预报有雨，记得带伞。");
  if (weather.some((w) => w.tempLow <= 2)) traffic.push("早晚偏冷，海边风大，注意保暖。");
  return { weather, reservations, traffic };
}

function planTrip({ ids = [], requirement = "", opts = {} } = {}) {
  const { days = 1, budget, interests = [], group } = opts;
  const parsed = parseRequirement(requirement);
  const groupInfo = GROUP_MAP[group] || {};
  const gBudget = Number(budget) || parsed.budget || groupInfo.defaultBudget || 800;
  const people = parsed.people || groupInfo.people || 2;
  const dayCount = Math.min(3, Math.max(1, Number(days) || 1));
  const startMin = (parsed.startHour || 10) * 60;

  let selectedIds = ids.map((id) => places.find((p) => p.id === id)).filter(Boolean).map((p) => p.id);
  const target = Math.min(9, Math.max(3, Math.round(dayCount * 3)));
  if (selectedIds.length < target) {
    const more = suggestPlaces(places, { interests, group, days: dayCount, budget: gBudget }).filter((id) => !selectedIds.includes(id));
    selectedIds = selectedIds.concat(more).slice(0, Math.max(selectedIds.length, Math.min(target, selectedIds.length + more.length)));
  }

  const selected = selectedIds.map((id) => places.find((p) => p.id === id)).filter(Boolean);
  if (!selected.length) throw new Error("请先选择至少一个地点");

  const overnights = selected.filter((p) => p.overnight);
  const regular = selected.filter((p) => !p.overnight);
  const ordered = orderPlaces(regular);
  const chunks = distribute(ordered, dayCount);
  overnights.forEach((o, i) => { const idx = i % Math.max(1, chunks.length); chunks[idx].push(o); });

  const daysOut = [];
  let flatSteps = [];
  const deals = [];
  const tips = [];
  let totalVisit = 0, totalTransit = 0, totalDuration = 0;

  chunks.forEach((chunk, di) => {
    if (!chunk.length) return;
    const d = buildDay(chunk, startMin, people);
    for (const s of d.steps) if (s.deal) deals.push({ place: s.place.name, ...s.deal });
    totalVisit += d.visitPerPerson;
    totalTransit += d.transitPerPerson;
    totalDuration += d.durationMin;
    daysOut.push({ day: di + 1, ...d });
    flatSteps = flatSteps.concat(d.steps.map((s) => ({ ...s, day: di + 1 })));
  });

  const breakdown = { 交通: 0, 餐饮: 0, 门票: 0, 住宿: 0, 其他: 0 };
  for (const s of flatSteps) breakdown[bucket(s.place.category)] += s.costPerPerson;
  breakdown["交通"] = Math.round(totalTransit);

  const alternatives = [];
  for (const s of [...flatSteps].filter((x) => x.costPerPerson > 0 && !x.overnight).sort((a, b) => b.costPerPerson - a.costPerPerson).slice(0, 3)) {
    const alt = cheaperAlternative(s.place, places, selectedIds);
    if (alt) alternatives.push({ place: s.place.name, current: s.costPerPerson, alt: alt.name, altPrice: alt.altPrice, save: alt.save });
  }

  for (const s of flatSteps) {
    if (s.place.openHours === "全天" || s.overnight) continue;
    const m = s.place.openHours.match(/(\d{1,2}):(\d{2})/g);
    if (m && m[0]) {
      const [oh, om] = m[0].split(":").map(Number);
      const [ah, am] = s.arrive.split(":").map(Number);
      if (ah * 60 + am < oh * 60 + om) tips.push(`${s.place.name} ${m[0]} 才开门，当前预计 ${s.arrive} 到达，可稍作调整。`);
    }
  }

  const grandTotal = Math.round(totalVisit + totalTransit);
  if (gBudget && grandTotal > gBudget) tips.push(`预计人均 ${grandTotal} 元，超出预算 ${gBudget} 元，可参考下方「省钱备选」替换。`);
  else if (gBudget) tips.push(`预计人均 ${grandTotal} 元，在你的预算 ${gBudget} 元以内，稳稳的。`);
  if (gBudget <= 400) tips.push("已开启「穷游/学生」偏好：优先免费景点与团购价。");
  if (interests.length) tips.push(`已根据兴趣「${interests.join("、")}」为你优先推荐。`);

  const summary = `已为你规划好${daysOut.length > 1 ? ` ${daysOut.length} 天` : " 一日"}共 ${flatSteps.length} 个地点，总时长约 ${fmtMin(totalDuration)}，人均约 ${grandTotal} 元（含交通）。${deals.length ? `共比到 ${deals.length} 个团购优惠。` : ""}`;

  const route = flatSteps.map((s) => ({ name: s.place.name, emoji: s.place.emoji, lat: s.place.lat, lng: s.place.lng, day: s.day, id: s.place.id }));

  return {
    city: "青岛",
    requirement,
    parsed: { budget: gBudget, people, startHour: parsed.startHour, interests, group: group || null, days: dayCount },
    summary,
    days: daysOut,
    steps: flatSteps,
    route,
    deals,
    breakdown,
    alternatives,
    reminders: buildReminders(selectedIds, places, daysOut.length || 1),
    totals: { perPerson: totalVisit, transitPerPerson: Math.round(totalTransit), grandTotal, durationMin: totalDuration, durationText: fmtMin(totalDuration), placesCount: flatSteps.length, daysCount: daysOut.length },
    tips,
  };
}
