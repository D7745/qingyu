/* 青屿 浏览器端应用（免 Node / 免 fetch，纯前端）
   依赖全局：DATA（地点/攻略数据）、planTrip、INTERESTS、GROUPS、parseRequirement
   部署时通过 <script> 顺序加载：data-global.js -> planner-global.js -> browser-app.js
   数据持久化用 localStorage（评论/发布/收藏/行程这些"单机功能"存本地）。 */

/* ================= 状态 ================= */
const state = {
  allPlaces: DATA.places,
  posts: DATA.posts.map((p) => ({ ...p, comments: p.comments || [] })),
  category: "全部",
  district: "全部",
  sort: "",
  maxPrice: "",
  q: "",
  favs: new Set(safeParse(localStorage.getItem("qingyu_favs")) || []),
  selected: new Map(),
  days: 1,
  interests: [],
  group: "",
  meta: { name: DATA.name, city: DATA.city, slogan: DATA.slogan, categories: cats(), districts: dis(), interests: INTERESTS, groups: GROUPS, weather: weather(3) },
  myPostIds: safeParse(localStorage.getItem("qingyu_myposts")) || [],
  nick: localStorage.getItem("qingyu_nick") || "",
};

function cats() {
  return [...new Set(DATA.places.map((p) => p.category))];
}
function dis() {
  return [...new Set(DATA.places.map((p) => p.district))].sort();
}
function weather(days) {
  const conds = [{ c: "晴", i: "☀️" }, { c: "多云", i: "⛅" }, { c: "阴", i: "☁️" }, { c: "小雨", i: "🌦️" }, { c: "大风", i: "🌬️" }];
  const out = [];
  const base = new Date();
  for (let n = 0; n < days; n++) { const d = new Date(base.getTime() + n * 864e5); const w = conds[(d.getDate() + n * 3) % 5]; out.push({ date: (d.getMonth() + 1) + "月" + d.getDate() + "日", cond: w.c, icon: w.i, tempLow: [2, 3, 1, 3, 0][(d.getDate() + n * 3) % 5], tempHigh: [9, 8, 7, 6, 6][(d.getDate() + n * 3) % 5] }); }
  return out;
}

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), 1800); }
function fmtPrice(p) { if (p.avgPrice === 0) return "免费"; return p.deal ? `¥${p.deal.price} 起` : `¥${p.avgPrice} 起`; }
function persist(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/* ================= 地点链接 ================= */
function linksFor(p) {
  const kw = encodeURIComponent(p.name);
  return {
    amapSearch: `https://uri.amap.com/search?keyword=${kw}&city=370200`,
    amapNavigate: `https://uri.amap.com/navigation?from=my_location,我的位置&to=${p.lng},${p.lat},${kw}`,
    amapH5: `https://uri.amap.com/navigation?to=${p.lng},${p.lat},${kw}&callnative=0`,
    meituanScheme: `meituan://www.meituan.com/web/?searchkey=${kw}&lng=${p.lng}&lat=${p.lat}`,
  };
}
function navHref(p) { return isMobile() ? linksFor(p).amapNavigate : linksFor(p).amapH5; }
function navBtn(p, label = "🧭 从我这导航") { return `<a class="btn-line" target="_blank" rel="noopener" href="${navHref(p)}">${label}</a>`; }
function orderBtn(p, links) {
  const l = links || linksFor(p); const mobile = isMobile();
  const href = mobile ? l.meituanScheme : l.amapSearch;
  const extra = mobile ? ` target="_self"` : ` target="_blank" rel="noopener"`;
  return `<a class="btn-line" href="${href}" ${extra}>${mobile ? "🛒 美团下单" : "🛒 去美团/找店"}</a>`;
}
function orderHint() { return isMobile() ? `<div style="font-size:11px;color:var(--muted);text-align:center;grid-column:1/-1">未装美团会自动打开高德地点页</div>` : ""; }

/* ================= 收藏 ================= */
function toggleFav(id) { if (state.favs.has(id)) state.favs.delete(id); else state.favs.add(id); persist("qingyu_favs", [...state.favs]); $("#favCount").textContent = state.favs.size; renderPlaces(); renderFavs(); updateModalFav(); }
function updateModalFav() { if ($("#modal").hidden || !state.modalId) return; const b = $("#modalFav"); if (b) b.textContent = state.favs.has(state.modalId) ? "♥ 已收藏" : "♡ 收藏"; }

/* ================= 筛选/渲染 ================= */
function filteredPlaces() {
  let l = state.allPlaces;
  if (state.category !== "全部") l = l.filter((p) => p.category === state.category);
  if (state.district !== "全部") l = l.filter((p) => p.district === state.district);
  if (state.q) { const k = state.q.toLowerCase(); l = l.filter((p) => [p.name, p.desc, ...p.tags, p.district, p.category].join(" ").toLowerCase().includes(k)); }
  if (state.maxPrice) l = l.filter((p) => p.avgPrice === 0 || p.avgPrice <= Number(state.maxPrice));
  if (state.sort === "rating") l = l.slice().sort((a, b) => b.rating - a.rating);
  else if (state.sort === "priceAsc") l = l.slice().sort((a, b) => a.avgPrice - b.avgPrice);
  else if (state.sort === "priceDesc") l = l.slice().sort((a, b) => b.avgPrice - a.avgPrice);
  return l;
}
function renderChips() { $("#chips").innerHTML = ["全部", ...state.meta.categories].map((c) => `<button class="chip ${c === state.category ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join(""); }
function renderDistricts() { const cur = state.district; $("#districtSelect").innerHTML = ['<option value="全部">全部区域</option>'].concat(state.meta.districts.map((d) => `<option value="${esc(d)}" ${d === cur ? "selected" : ""}>${esc(d)}</option>`)).join(""); }
function placeCard(p) {
  const l = linksFor(p); const added = state.selected.has(p.id); const fav = state.favs.has(p.id);
  const deal = p.deal ? `<span class="deal-tag">团购省¥${p.deal.save}</span>` : "";
  return `<article class="card" data-id="${esc(p.id)}"><div class="card-emoji">${p.emoji}<button class="card-fav ${fav ? "active" : ""}" data-fav="${esc(p.id)}">${fav ? "♥" : "♡"}</button></div><div class="card-body"><div class="card-top"><h3>${esc(p.name)}</h3><span class="rating">★ ${p.rating}</span></div><div class="card-meta">${esc(p.category)} · ${esc(p.district)} · ${esc(p.openHours)}</div><p class="card-desc">${esc(p.desc)}</p><div class="card-tags">${p.tags.slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div><div class="card-foot"><span class="price">${fmtPrice(p)}</span>${deal}<button class="ghost add-btn ${added ? "added" : ""}" data-id="${esc(p.id)}">${added ? "✓ 已加入" : "+ 加入行程"}</button></div></div></article>`;
}
function renderPlaces() { const l = filteredPlaces(); $("#placeHint").textContent = l.length ? `共 ${l.length} 个地点` : ""; $("#placesGrid").innerHTML = l.length ? l.map(placeCard).join("") : `<div class="empty">没有找到相关地点，换个关键词试试～</div>`; }
function renderInterests() { $("#interests").innerHTML = state.meta.interests.map((i) => `<button class="interest ${state.interests.includes(i) ? "active" : ""}" data-int="${esc(i)}">${esc(i)}</button>`).join(""); }
function renderGroups() { $("#groupSelect").innerHTML = ['<option value="">不限</option>'].concat(state.meta.groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`)).join(""); }

function postCard(post) {
  const places = (post.placeIds || []).map((id) => state.allPlaces.find((p) => p.id === id)).filter(Boolean).map((p) => `<span class="tag post-place" data-id="${esc(p.id)}">${p.emoji} ${esc(p.name)}</span>`).join("");
  return `<article class="post" data-post="${esc(post.id)}"><div class="post-head"><div class="post-avatar">${post.emoji || "🍃"}</div><div><div class="post-title">${esc(post.title)}</div><div class="post-author">${esc(post.author)} · ${esc(post.createdAt)}</div></div></div><div class="post-content">${esc(post.content)}</div><div class="post-foot"><span class="post-likes">♥ ${post.likes}</span><span class="post-likes" style="color:var(--muted)">💬 ${(post.comments || []).length}</span><div class="post-places">${places}</div></div></article>`;
}
function renderPosts() { $("#postsFeed").innerHTML = state.posts.length ? state.posts.map(postCard).join("") : `<div class="empty">还没有攻略，来发第一篇吧～</div>`; }

/* ================= 地点详情 ================= */
function openModal(p) {
  const l = linksFor(p);
  const rows = [["分类", p.category], ["区域", p.district], ["地址", p.address], ["开放时间", p.openHours], ["人均 / 门票", p.avgPrice === 0 ? "免费" : p.overnight ? `参考价 ¥${p.avgPrice}/晚` : `¥${p.avgPrice}`], ["团购", p.deal ? `${p.deal.source} ¥${p.deal.price}（省¥${p.deal.save}）` : "暂无"]].map(([k, v]) => `<div class="mrow"><span class="k">${k}</span><span class="v">${v}</span></div>`).join("");
  const added = state.selected.has(p.id); const fav = state.favs.has(p.id);
  $("#modalCard").innerHTML = `<button class="modal-close" id="modalClose">×</button><div class="modal-emoji">${p.emoji}</div><h2>${esc(p.name)}</h2><div class="modal-rating">★ ${p.rating} · ${esc(p.category)}</div><div class="modal-rows">${rows}</div><p class="modal-desc">${esc(p.desc)}</p><div class="modal-tags">${p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div><div class="modal-actions"><button class="btn-line" id="modalFav">${fav ? "♥ 已收藏" : "♡ 收藏"}</button><button class="btn-solid" id="modalAdd">${added ? "✓ 已加入行程" : "+ 加入行程"}</button><a class="btn-line" href="${l.amapSearch}" target="_blank" rel="noopener">📍 地点</a>${orderBtn(p, l)}${navBtn(p, "🧭 从我这导航")}${orderHint()}</div>`;
  state.modalId = p.id; $("#modal").hidden = false;
  $("#modalClose").onclick = () => { $("#modal").hidden = true; }; $("#modalMask").onclick = () => { $("#modal").hidden = true; };
  $("#modalAdd").onclick = () => toggleSelect(p.id); $("#modalFav").onclick = () => toggleFav(p.id);
}

/* ================= 攻略详情 ================= */
function openPost(id) { const post = state.posts.find((p) => p.id === id); if (post) { renderPostModal(post); $("#postModal").hidden = false; } }
function renderPostModal(post) {
  const places = (post.placeIds || []).map((id) => state.allPlaces.find((p) => p.id === id)).filter(Boolean).map((p) => `<span class="tag post-place" data-id="${esc(p.id)}">${p.emoji} ${esc(p.name)}</span>`).join("");
  const likesBtnDesc = post._liked ? "♥ 已赞" : "♥ 点赞";
  const comments = (post.comments || []).map((c) => `<div class="comment"><div class="ca">${(c.author || "客").slice(0, 1)}</div><div class="cb"><div class="cn">${esc(c.author)} · ${esc(c.createdAt)}</div><div class="ct">${esc(c.content)}</div></div></div>`).join("");
  $("#postModalCard").innerHTML = `<button class="modal-close" id="postClose">×</button><div class="post-detail-head"><div class="post-avatar">${post.emoji || "🍃"}</div><div><div class="post-author">${esc(post.author)} · ${esc(post.createdAt)}</div><div class="post-likes">♥ ${post.likes} 喜欢</div></div></div><div class="post-detail-title">${esc(post.title)}</div><div class="post-detail-content">${esc(post.content)}</div><div class="post-detail-tags">${(post.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>${places ? `<div class="post-detail-places">${places}</div>` : ""}<div class="like-row"><button class="like-btn" id="likeBtn">${likesBtnDesc}</button></div><div class="comment-list"><h3>评论（${(post.comments || []).length}）</h3>${comments || `<div class="empty" style="text-align:left">还没有评论</div>`}<div class="comment-form"><input id="commentInput" placeholder="写下你的评论…" /><button id="commentBtn">发送</button></div></div>`;
  $("#postClose").onclick = () => ($("#postModal").hidden = true); $("#postModalMask").onclick = () => ($("#postModal").hidden = true);
  $("#likeBtn").onclick = () => { post.likes = (post.likes || 0) + 1; post._liked = true; renderPostModal(post); renderPosts(); };
  $("#commentBtn").onclick = () => { const inC = $("#commentInput"); const c = inC.value.trim(); if (!c) return toast("写点内容再发～"); (post.comments = post.comments || []).push({ author: state.nick || "游客", content: c, createdAt: new Date().toISOString().slice(0, 10) }); renderPostModal(post); renderPosts(); inC.value = ""; };
}

/* ================= 行程选择 ================= */
function toggleSelect(id) { const p = state.allPlaces.find((x) => x.id === id); if (!p) return; if (state.selected.has(id)) { state.selected.delete(id); toast(`已移除「${p.name}」`); } else { state.selected.set(id, p); toast(`已加入「${p.name}」`); } refreshAfterSelect(); }
function refreshAfterSelect() { $("#basketCount").textContent = state.selected.size; $("#selectedCount").textContent = state.selected.size; renderPlaces(); renderPicker(); renderSelected(); if (!$("#modal").hidden && state.modalId) { const a = state.selected.has(state.modalId); const b = $("#modalAdd"); if (b) b.textContent = a ? "✓ 已加入行程" : "+ 加入行程"; } }
function renderPicker() {
  const cats = [...new Set(state.allPlaces.map((p) => p.category))];
  $("#planPicker").innerHTML = cats.map((c) => `<div style="padding:6px 12px 2px;font-size:12px;color:var(--muted)">${esc(c)}</div>` + state.allPlaces.filter((p) => p.category === c).map((p) => `<div class="picker-item"><span class="pe">${p.emoji}</span><span class="pn">${esc(p.name)}</span><span class="pc">${fmtPrice(p)}</span><button data-pick="${esc(p.id)}">+</button></div>`).join("")).join("");
}
function renderSelected() {
  const list = [...state.selected.values()];
  $("#selectedList").innerHTML = list.length ? list.map((p) => `<div class="sel-item"><span>${p.emoji}</span><span>${esc(p.name)}</span><span style="color:var(--muted);font-size:12px">${fmtPrice(p)}</span><button class="rm" data-rm="${esc(p.id)}">×</button></div>`).join("") : `<div class="sel-empty">还没有选择地点，从左侧「+」加入，或在首页点「加入行程」。</div>`;
}

/* ================= 行程生成（本地） ================= */
async function generate(seedText) {
  const ids = [...state.selected.keys()];
  if (!ids.length) return toast("请先选择至少一个地点");
  const req = seedText != null ? seedText : $("#requirement").value.trim();
  const budget = Number($("#budgetInput").value) || null;
  const btn = $("#generateBtn"); btn.disabled = true; btn.textContent = "规划中…";
  try {
    const plan = planTrip({ ids, requirement: req, opts: { days: state.days, budget, interests: state.interests, group: state.group } });
    state.plan = plan; renderPlan(plan);
    toast(ids.length < 3 ? "已根据你的兴趣自动补充推荐地点 ✨" : "行程已生成");
  } catch (e) { toast("生成失败：" + e.message); }
  finally { btn.disabled = false; btn.textContent = "✨ 生成行程"; }
}

function stepHtml(s) {
  const l = linksFor(s.place);
  if (s.overnight) return `<div class="step"><div class="step-time">${s.arrive}</div><div class="step-body"><div class="step-title">${s.place.emoji} 入住：${esc(s.place.name)}</div><div class="step-transit">参考价 ¥${s.place.avgPrice}/晚</div></div><div class="step-actions"><a class="btn-line" href="${l.amapSearch}" target="_blank" rel="noopener">📍 地点</a>${orderBtn(s.place, l)}${navBtn(s.place)}</div></div>`;
  const transit = s.transit ? `<div class="step-transit">${s.transit.mode} · ${s.transit.distance}km · ${s.transit.timeMin}分钟 · ¥${s.transit.pricePerPerson}/人</div>` : `<div class="step-transit">从这里出发</div>`;
  const cost = s.costPerPerson > 0 ? `人均 ¥${s.costPerPerson}` : "免费"; const save = s.deal ? `<span class="save">团购省 ¥${s.deal.save}</span>` : "";
  return `<div class="step"><div class="step-time">${s.arrive}<br>↓<br>${s.leave}</div><div class="step-body"><div class="step-title">${s.place.emoji} ${esc(s.place.name)}</div>${transit}<div class="step-cost">${cost}${save}</div></div><div class="step-actions"><a class="btn-line" href="${l.amapSearch}" target="_blank" rel="noopener">📍 地点</a>${orderBtn(s.place, l)}${navBtn(s.place)}</div></div>`;
}
function renderRouteMap(route) {
  if (!route || route.length < 2) return "";
  const KMLAT = 111, KMLNG = 89.8, W = 720, H = 240, pad = 40;
  const pts = route.map((p) => ({ ...p, x: p.lng * KMLNG, y: p.lat * KMLAT }));
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const scale = Math.min((W - pad * 2) / (maxX - minX || 1), (H - pad * 2) / (maxY - minY || 1));
  const offX = (W - (maxX - minX) * scale) / 2, offY = (H - (maxY - minY) * scale) / 2;
  const X = (p) => offX + (p.x - minX) * scale, Y = (p) => offY + (maxY - p.y) * scale;
  const poly = pts.map((p) => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`).join(" ");
  const nodes = pts.map((p, i) => `<circle class="node" cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="7"/><text class="lbl" x="${X(p).toFixed(1)}" y="${(Y(p) - 10).toFixed(1)}" text-anchor="middle">${i + 1}·${p.emoji}</text>`).join("");
  return `<div class="map-card"><svg class="route-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"><polyline class="edge" points="${poly}"/>${nodes}</svg></div>`;
}
function renderPlan(plan) {
  const totals = `<div class="totals"><span class="total">📍 ${plan.totals.placesCount} 个地点</span><span class="total">📅 ${plan.totals.daysCount} 天</span><span class="total">⏱ 总时长 ${plan.totals.durationText}</span><span class="total">💰 人均约 ¥${plan.totals.grandTotal}</span><span class="total">🚕 交通人均 ¥${plan.totals.transitPerPerson}</span></div>`;
  const breakdown = plan.breakdown ? `<div class="breakdown"><div class="bd-head">💰 预算明细（人均）</div>${Object.keys(plan.breakdown).filter((k) => plan.breakdown[k] > 0).map((k) => `<div class="bd-row"><span>${k}</span><span>¥${plan.breakdown[k]}</span></div>`).join("")}<div class="bd-total"><span>合计</span><span>¥${plan.totals.grandTotal}</span></div></div>` : "";
  const alts = plan.alternatives && plan.alternatives.length ? `<div class="alt-box"><h3>🪙 省钱备选方案</h3>${plan.alternatives.map((a) => `<div class="alt-item">「${esc(a.place)}」¥${a.current} → 换成「${esc(a.alt)}」¥${a.altPrice}，省 ¥${a.save}/人</div>`).join("")}</div>` : "";
  const reminders = plan.reminders ? `<div class="reminders"><h3>🗓 一站式出行提醒</h3>${plan.reminders.weather ? `<div class="weather">${plan.reminders.weather.map((w) => `<div class="w-item"><div class="w-icon">${w.icon}</div><b>${w.cond} ${w.tempLow}~${w.tempHigh}°</b><div>${esc(w.date)}</div></div>`).join("")}</div>` : ""}${plan.reminders.reservations && plan.reminders.reservations.length ? `<div class="rem-group"><div class="rem-title">🎫 预约提醒</div>${plan.reminders.reservations.map((r) => `<div class="rem-item">· ${esc(r.name)}：${esc(r.note)}</div>`).join("")}</div>` : ""}${plan.reminders.traffic && plan.reminders.traffic.length ? `<div class="rem-group"><div class="rem-title">🚇 交通提示</div>${plan.reminders.traffic.map((t) => `<div class="rem-item">· ${esc(t)}</div>`).join("")}</div>` : ""}</div>` : "";
  const tweak = `<div class="tweak-box"><input id="tweakInput" placeholder="想怎么调整？如：加个看日落的、预算降到 500" /><button id="tweakBtn">🔄 微调</button></div>`;
  const days = []; for (const s of plan.steps) { const d = (s.day || 1) - 1; (days[d] = days[d] || []).push(s); }
  const stepsHtml = days.map((arr, di) => { const head = days.length > 1 ? `<div class="day-head"><span class="pill">第 ${di + 1} 天</span></div>` : ""; return head + arr.map(stepHtml).join(""); }).join("");
  const deals = plan.deals && plan.deals.length ? `<div class="deals-box"><h3>🛍 比价结果（团购/优惠券）</h3><ul>${plan.deals.map((d) => `<li>${esc(d.place)}：原价 ¥${d.original} → 团购 ¥${d.price}，省 ¥${d.save}（${esc(d.source)}）</li>`).join("")}</ul></div>` : "";
  const tips = plan.tips && plan.tips.length ? `<div class="tips">💡 ${plan.tips.map(esc).join("　")}</div>` : "";
  const collab = state.share ? `<div class="collab-bar">👥 协作中 · ${state.share.members.map(esc).join("、")}</div>` : "";
  $("#planResult").innerHTML = `<div class="plan-top"><button class="ghost" id="savePlanBtn">💾 保存</button>${collab}</div>${plan.summary ? `<div class="plan-summary">${esc(plan.summary)}</div>` : ""}${totals}${renderRouteMap(plan.route)}${stepsHtml}${breakdown}${alts}${deals}${reminders}${tweak}${tips}`;
  $("#savePlanBtn").onclick = () => savePlan(plan);
  $("#tweakBtn").onclick = () => { const t = $("#tweakInput").value.trim(); if (!t) return toast("告诉我想怎么调整～"); const merged = [plan.requirement, t].filter(Boolean).join("，"); $("#tweakInput").value = ""; generate(merged); };
  $("#planResult").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function savePlan(plan) { const s = { id: "sp" + Date.now(), createdAt: new Date().toLocaleString("zh-CN"), requirement: plan.requirement, summary: plan.summary, totals: plan.totals, steps: plan.steps }; state.saved = state.saved || []; state.saved.unshift(s); if (state.saved.length > 20) state.saved = state.saved.slice(0, 20); persist("qingyu_plans", state.saved); renderSavedPlans(); toast("行程已保存 💾"); }

/* ================= 我的 ================= */
function renderFavs() { const favs = [...state.favs].map((id) => state.allPlaces.find((p) => p.id === id)).filter(Boolean); $("#favHint").textContent = favs.length ? `共 ${favs.length} 个收藏` : ""; $("#favGrid").innerHTML = favs.length ? favs.map(placeCard).join("") : `<div class="empty">还没有收藏，去首页点心形 ♡ 收藏心动的店吧～</div>`; }
function renderSavedPlans() { const el = $("#savedPlans"); const sp = state.saved || []; el.innerHTML = sp.length ? sp.map((p) => `<div class="saved-plan"><div class="sp-head"><div class="sp-title">${esc(p.requirement || "我的行程")}</div><span class="tag">${esc(p.createdAt)}</span></div><div class="sp-meta">${esc(p.summary || "")}</div><div class="sp-actions"><button data-view="${esc(p.id)}">查看</button><button data-del="${esc(p.id)}">删除</button></div></div>`).join("") : `<div class="empty">还没有保存的行程，去「做行程」生成并保存吧～</div>`; }
function renderMyPosts() { const mine = state.posts.filter((p) => state.myPostIds.includes(p.id)); $("#myPosts").innerHTML = mine.length ? mine.map(postCard).join("") : `<div class="empty">还没有发布过攻略，去「发布」写一篇吧～</div>`; }

/* ================= 发布 ================= */
function submitPost(e) { e.preventDefault(); const f = e.target; const data = { title: f.title.value.trim(), content: f.content.value.trim(), tags: f.tags.value.trim().split(/\s+/).filter(Boolean), emoji: f.emoji.value.trim() || "🍃", author: f.author.value.trim() || "匿名" }; state.nick = data.author; localStorage.setItem("qingyu_nick", data.author); const post = { ...data, id: "u" + Date.now(), likes: 0, comments: [], createdAt: new Date().toISOString().slice(0, 10), placeIds: [] }; state.posts = [post, ...state.posts]; state.myPostIds.unshift(post.id); persist("qingyu_myposts", state.myPostIds); renderPosts(); renderMyPosts(); f.reset(); f.emoji.value = "🍃"; toast("发布成功 🎉"); switchTab("home"); }

/* ================= 切换 ================= */
function switchTab(tab) { state.tab = tab; $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab)); $("#view-home").hidden = tab !== "home"; $("#view-plan").hidden = tab !== "plan"; $("#view-publish").hidden = tab !== "publish"; $("#view-mine").hidden = tab !== "mine"; if (tab === "plan") renderPicker(); if (tab === "mine") { renderFavs(); renderSavedPlans(); renderMyPosts(); } if (tab === "publish" && !$("#authorInput").value) $("#authorInput").value = state.nick; }

/* ================= 绑定 ================= */
function bind() {
  $$(".tab").forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
  $("#chips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (!c) return; state.category = c.dataset.cat; renderChips(); renderPlaces(); });
  $("#districtSelect").addEventListener("change", (e) => { state.district = e.target.value; renderPlaces(); });
  $("#sortSelect").addEventListener("change", (e) => { state.sort = e.target.value; renderPlaces(); });
  $("#priceSelect").addEventListener("change", (e) => { state.maxPrice = e.target.value; renderPlaces(); });
  $("#searchBtn").onclick = () => { state.q = $("#searchInput").value.trim(); renderPlaces(); };
  $("#searchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { state.q = $("#searchInput").value.trim(); renderPlaces(); } });
  $("#placesGrid").addEventListener("click", (e) => {
    const fav = e.target.closest("[data-fav]"); if (fav) { e.stopPropagation(); return toggleFav(fav.dataset.fav); }
    const add = e.target.closest(".add-btn"); if (add) { e.stopPropagation(); return toggleSelect(add.dataset.id); }
    const card = e.target.closest(".card"); if (card) { const p = state.allPlaces.find((x) => x.id === card.dataset.id); if (p) openModal(p); }
  });
  $("#favGrid").addEventListener("click", (e) => {
    const fav = e.target.closest("[data-fav]"); if (fav) { e.stopPropagation(); return toggleFav(fav.dataset.fav); }
    const add = e.target.closest(".add-btn"); if (add) { e.stopPropagation(); return toggleSelect(add.dataset.id); }
    const card = e.target.closest(".card"); if (card) { const p = state.allPlaces.find((x) => x.id === card.dataset.id); if (p) openModal(p); }
  });
  $("#postsFeed").addEventListener("click", (e) => { const tag = e.target.closest(".post-place"); if (tag) { const p = state.allPlaces.find((x) => x.id === tag.dataset.id); if (p) return openModal(p); } const po = e.target.closest(".post"); if (po) openPost(po.dataset.post); });
  $("#myPosts").addEventListener("click", (e) => { const tag = e.target.closest(".post-place"); if (tag) { const p = state.allPlaces.find((x) => x.id === tag.dataset.id); if (p) return openModal(p); } const po = e.target.closest(".post"); if (po) openPost(po.dataset.post); });
  $("#modalCard").addEventListener("click", (e) => { const tag = e.target.closest(".post-place"); if (tag) { const p = state.allPlaces.find((x) => x.id === tag.dataset.id); if (p) openModal(p); } });
  $("#postModalCard").addEventListener("click", (e) => { const tag = e.target.closest(".post-place"); if (tag) { const p = state.allPlaces.find((x) => x.id === tag.dataset.id); if (p) openModal(p); } });
  $("#planPicker").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) toggleSelect(b.dataset.pick); });
  $("#selectedList").addEventListener("click", (e) => { const r = e.target.closest("[data-rm]"); if (r) toggleSelect(r.dataset.rm); });
  $("#daysSelector").addEventListener("click", (e) => { const b = e.target.closest(".day"); if (!b) return; state.days = Number(b.dataset.days); $$(".day").forEach((x) => x.classList.toggle("active", x === b)); });
  $("#interests").addEventListener("click", (e) => { const b = e.target.closest(".interest"); if (!b) return; const it = b.dataset.int; state.interests = state.interests.includes(it) ? state.interests.filter((x) => x !== it) : [...state.interests, it]; renderInterests(); });
  $("#groupSelect").addEventListener("change", (e) => { state.group = e.target.value; });
  $("#generateBtn").onclick = generate;
  $("#publishForm").addEventListener("submit", submitPost);
  $("#savedPlans").addEventListener("click", (e) => {
    const v = e.target.closest("[data-view]"); const d = e.target.closest("[data-del]");
    if (v) { const p = (state.saved || []).find((x) => x.id === v.dataset.view); if (p) { switchTab("plan"); renderPlan(p); } }
    if (d) { state.saved = (state.saved || []).filter((x) => x.id !== d.dataset.del); persist("qingyu_plans", state.saved); renderSavedPlans(); toast("已删除"); }
  });
}

/* ================= 启动 ================= */
function init() {
  $("#slogan").textContent = state.meta.slogan; document.title = `${state.meta.name} · ${state.meta.city}攻略与AI行程`;
  $("#favCount").textContent = state.favs.size; $("#authorInput").value = state.nick;
  renderChips(); renderDistricts(); renderInterests(); renderGroups();
  renderPlaces(); renderPosts(); renderPicker(); renderSelected(); renderFavs(); renderSavedPlans(); renderMyPosts(); bind();
}
document.addEventListener("DOMContentLoaded", init);
