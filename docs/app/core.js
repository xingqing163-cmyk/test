/* 優待クロス帳 — 計算エンジン（Python 版 yutai_cross の移植）
 * 日付はすべて "YYYY-MM-DD" の文字列で扱う。ブラウザでも Node でも動く。 */
(function (root) {
  "use strict";

  // ---------- 日付 ----------
  const DAY = 86400000;
  const dn = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (s, k) => iso(dn(s) + k);
  const ymd = (s) => s.split("-").map(Number);
  const mkISO = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const weekday = (s) => (new Date(dn(s) * DAY).getUTCDay() + 6) % 7; // 月=0 … 日=6
  const daysBetween = (a, b) => dn(b) - dn(a);
  const WEEKDAY_JA = "月火水木金土日";
  const fmtDate = (s) => (s ? `${s}(${WEEKDAY_JA[weekday(s)]})` : "-");
  const shortDate = (s) => { if (!s) return "-"; const [, m, d] = ymd(s); return `${m}/${String(d).padStart(2, "0")}(${WEEKDAY_JA[weekday(s)]})`; };
  const todayISO = () => { const t = new Date(); return mkISO(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // ---------- 祝日（2020〜2099年） ----------
  function nthWeekday(y, m, wd, n) {
    const first = mkISO(y, m, 1);
    const off = (wd - weekday(first) + 7) % 7;
    return addDays(first, off + 7 * (n - 1));
  }
  const vernal = (y) => mkISO(y, 3, Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4)));
  const autumnal = (y) => mkISO(y, 9, Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4)));
  const holidayCache = new Map();
  function holidays(y) {
    if (holidayCache.has(y)) return holidayCache.get(y);
    if (y < 2020 || y > 2099) throw new Error(`${y}年は対象外です（2020〜2099年に対応）`);
    const base = new Map([
      [mkISO(y, 1, 1), "元日"], [nthWeekday(y, 1, 0, 2), "成人の日"], [mkISO(y, 2, 11), "建国記念の日"],
      [mkISO(y, 2, 23), "天皇誕生日"], [vernal(y), "春分の日"], [mkISO(y, 4, 29), "昭和の日"],
      [mkISO(y, 5, 3), "憲法記念日"], [mkISO(y, 5, 4), "みどりの日"], [mkISO(y, 5, 5), "こどもの日"],
      [autumnal(y), "秋分の日"], [nthWeekday(y, 9, 0, 3), "敬老の日"], [mkISO(y, 11, 3), "文化の日"],
      [mkISO(y, 11, 23), "勤労感謝の日"],
    ]);
    if (y === 2020) { base.set("2020-07-23", "海の日"); base.set("2020-07-24", "スポーツの日"); base.set("2020-08-10", "山の日"); }
    else if (y === 2021) { base.set("2021-07-22", "海の日"); base.set("2021-07-23", "スポーツの日"); base.set("2021-08-08", "山の日"); }
    else { base.set(nthWeekday(y, 7, 0, 3), "海の日"); base.set(mkISO(y, 8, 11), "山の日"); base.set(nthWeekday(y, 10, 0, 2), "スポーツの日"); }
    const result = new Map(base);
    const sorted = [...base.keys()].sort();
    for (const d of sorted) {
      const between = addDays(d, 1);
      if (!base.has(between) && base.has(addDays(d, 2)) && weekday(between) !== 6) result.set(between, "国民の休日");
    }
    for (const d of sorted) {
      if (weekday(d) === 6) {
        let sub = addDays(d, 1);
        while (result.has(sub)) sub = addDays(sub, 1);
        result.set(sub, "振替休日");
      }
    }
    holidayCache.set(y, result);
    return result;
  }
  function closedByRule(s) {
    if (weekday(s) >= 5) return true;
    const [y, m, d] = ymd(s);
    if ((m === 12 && d === 31) || (m === 1 && d <= 3)) return true;
    return holidays(y).has(s);
  }

  function makeCalendar(extraHolidays, settlementDays) {
    const extra = new Set(extraHolidays || []);
    const sd = settlementDays || 2;
    const isBiz = (s) => !(closedByRule(s) || extra.has(s));
    const add = (s, n) => {
      const step = n >= 0 ? 1 : -1; let left = Math.abs(n); let cur = s;
      while (left) { cur = addDays(cur, step); if (isBiz(cur)) left--; }
      return cur;
    };
    const onOrBefore = (s) => { while (!isBiz(s)) s = addDays(s, -1); return s; };
    const onOrAfter = (s) => { while (!isBiz(s)) s = addDays(s, 1); return s; };
    const next = (s) => add(s, 1);
    const bdBetween = (a, b) => {
      if (b < a) return -bdBetween(b, a);
      let c = 0, cur = a;
      while (cur < b) { cur = addDays(cur, 1); if (isBiz(cur)) c++; }
      return c;
    };
    const settle = (s) => add(s, sd);
    const rights = (record) => {
      const eff = onOrBefore(record);
      const last = add(eff, -sd);
      return { record, effective: eff, last, ex: next(last) };
    };
    return { isBiz, add, onOrBefore, onOrAfter, next, bdBetween, settle, rights, settlementDays: sd };
  }

  function recordDateFor(y, m, daySpec) {
    const last = lastDayOfMonth(y, m);
    const spec = String(daySpec == null ? "末" : daySpec).trim();
    if (["", "末", "末日", "end", "END", "last"].includes(spec)) return mkISO(y, m, last);
    const d = parseInt(spec.replace(/日$/, ""), 10);
    if (!(d >= 1)) throw new Error(`基準日の日付が不正です: ${daySpec}`);
    return mkISO(y, m, Math.min(d, last));
  }

  // ---------- 設定 ----------
  const DIVIDEND_TAX_RATE = 0.20315;
  const SEIDO_ADJ = 0.84685;
  function defaultMethods() {
    const m = (o) => Object.assign({ kind: "ippan", lending_rate: 0.039, max_hold_days: null, hold_basis: "business",
      day_count: "both", commission_buy: 0, commission_short: 0, dividend_adj_rate: null, enabled: true }, o);
    return [
      m({ id: "sbi_short", broker: "SBI", label: "SBI証券 一般信用(短期)", lending_rate: 0.039, max_hold_days: 15, hold_basis: "business" }),
      m({ id: "sbi_long", broker: "SBI", label: "SBI証券 一般信用(無期限)", lending_rate: 0.011 }),
      m({ id: "rakuten_short", broker: "楽天", label: "楽天証券 一般信用(短期)", lending_rate: 0.039, max_hold_days: 14, hold_basis: "calendar" }),
      m({ id: "rakuten_long", broker: "楽天", label: "楽天証券 一般信用(無期限)", lending_rate: 0.011 }),
      m({ id: "seido", broker: "制度", label: "制度信用（逆日歩リスクあり）", kind: "seido", lending_rate: 0.0115 }),
    ];
  }
  function defaultSettings() {
    return {
      methods: defaultMethods(), valuation: "benefit", min_profit_yen: 300, horizon_days: 60,
      inventory_premium_ratio: 0.3, popularity_premium: { "高": 0.5, "中": 0.3, "低": 0.0 },
      max_lookback_business_days: 10, dividend_tax_recovered: true, benefit_tax_rate: 0.0, margin_rate: 0.30,
      seido_risk_basis: "worst", seido_worst_multiplier: 4.0, settlement_days: 2, extra_market_holidays: [],
      exclude_codes: [], include_long_term: false, capital_budget_yen: 0, min_margin_deposit_yen: 300000,
      auto_popularity: true, rates_checked_on: "2026-09-30", rates_stale_days: 90,
    };
  }
  function normalizeSettings(saved) {
    const s = Object.assign(defaultSettings(), saved || {});
    s.methods = (saved && Array.isArray(saved.methods) && saved.methods.length ? saved.methods : defaultMethods())
      .map((m) => Object.assign({ kind: "ippan", lending_rate: 0.039, max_hold_days: null, hold_basis: "business",
        day_count: "both", commission_buy: 0, commission_short: 0, dividend_adj_rate: null, enabled: true }, m));
    s.popularity_premium = Object.assign({ "高": 0.5, "中": 0.3, "低": 0.0 }, (saved && saved.popularity_premium) || {});
    s.exclude_codes = (s.exclude_codes || []).map(normalizeCode).filter(Boolean);
    return s;
  }
  const isSeido = (m) => m.kind === "seido";
  const isShortTerm = (m) => !isSeido(m) && m.max_hold_days != null;
  const adjRate = (m) => (m.dividend_adj_rate != null ? m.dividend_adj_rate : isSeido(m) ? SEIDO_ADJ : 1.0);
  const termLabel = (m) => isSeido(m) ? "制度(6ヶ月)" : m.max_hold_days == null ? "無期限"
    : `短期(${m.max_hold_days}${m.hold_basis === "calendar" ? "日" : "営業日"})`;
  const enabledMethods = (s) => s.methods.filter((m) => m.enabled);
  const premiumRatioFor = (s, pop) => (Object.prototype.hasOwnProperty.call(s.popularity_premium, pop) ? s.popularity_premium[pop] : s.inventory_premium_ratio);
  function ratesWarning(s, today) {
    if (!s.rates_checked_on) return "料率をいつ確認したかが未入力です。証券会社の最新の料率を確認してください";
    const days = daysBetween(s.rates_checked_on, today);
    if (days > s.rates_stale_days) return `料率を確認した日（${s.rates_checked_on}）から${days}日たっています。証券会社の最新の貸株料・手数料・返済期限を確認し、設定を更新してください`;
    return null;
  }

  // ---------- 入力の正規化 ----------
  const nfkc = (t) => String(t == null ? "" : t).normalize("NFKC").trim();
  const normalizeCode = (c) => nfkc(c).toUpperCase();
  const NUM_NONE = new Set(["", "-", "−", "ー", "―", "なし", "無", "n/a", "na"]);
  function toNumber(text) {
    const t = nfkc(text).replace(/[,\s円¥\\]/g, "");
    if (NUM_NONE.has(t.toLowerCase())) return null;
    const v = Number(t);
    if (!Number.isFinite(v)) throw new Error(`数字として読めません: '${text}'（例: 1000。「相当」などの文字は入れない）`);
    return v;
  }

  // ---------- コスト ----------
  const BANDS = [500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000, 15000, 20000, 30000, 50000, 70000,
    100000, 150000, 200000, 300000, 500000];
  function approxMaxGyakuhibu(price) {
    const upper = BANDS.find((b) => b >= price);
    return Math.round((upper != null ? upper : price) * 0.002 * 100) / 100;
  }
  const lendingDays = (open, close, dc) => { const d = daysBetween(open, close); return dc === "both" ? d + 1 : Math.max(d, 1); };
  const lendingFee = (notional, rate, days) => Math.floor(notional * rate * days / 365);
  function pyRound(x) { // Python の round（偶数丸め）
    const f = Math.floor(x), diff = x - f;
    if (diff > 0.5) return f + 1;
    if (diff < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  }
  function dividendCost(dps, shares, adj, recovered) {
    const gross = dps * shares, paid = gross * adj;
    let net;
    if (recovered) { const taxable = Math.max(gross - paid, 0); net = gross - paid - taxable * DIVIDEND_TAX_RATE; }
    else net = gross * (1 - DIVIDEND_TAX_RATE) - paid;
    return pyRound(-net) || 0;
  }
  const itemValue = (it, valuation) => (valuation === "resale" && it.resale_value != null ? it.resale_value : it.benefit_value);
  const taxBase = (it) => Math.max(it.benefit_value, it.resale_value || 0);

  function quote(it, rd, m, entry, cal, s, price) {
    const px = price != null ? price : it.price;
    if (px == null) throw new Error(`${it.code}: 株価が未設定です`);
    if (entry > rd.last) throw new Error("権利付最終日より後にクロスしても権利は取れません");
    const notional = px * it.shares;
    const openS = cal.settle(entry), closeS = cal.settle(rd.ex);
    const lDays = lendingDays(openS, closeS, m.day_count);
    let gDays = 0, gExp = 0, gWorst = 0;
    if (isSeido(m)) {
      gDays = daysBetween(openS, closeS);
      const worstRate = it.gyakuhibu_worst != null ? it.gyakuhibu_worst : approxMaxGyakuhibu(px) * s.seido_worst_multiplier;
      const est = it.gyakuhibu_est != null ? it.gyakuhibu_est : worstRate;
      gExp = Math.floor(est * it.shares * gDays);
      gWorst = Math.max(gExp, Math.floor(worstRate * it.shares * gDays));
    }
    const value = itemValue(it, s.valuation);
    const q = {
      method: m, entry, openSettle: openS, closeSettle: closeS, notional: pyRound(notional), lendingDays: lDays,
      lendingFee: lendingFee(notional, m.lending_rate, lDays), gDays, gExp, gWorst,
      commissions: (m.commission_buy || 0) + (m.commission_short || 0),
      dividendCost: dividendCost(it.dividend || 0, it.shares, adjRate(m), s.dividend_tax_recovered),
      value, benefitTax: Math.floor(Math.max(value, taxBase(it)) * s.benefit_tax_rate),
    };
    q.costExpected = q.lendingFee + q.gExp + q.commissions + q.dividendCost;
    q.costWorst = q.lendingFee + q.gWorst + q.commissions + q.dividendCost;
    q.netExpected = q.value - q.benefitTax - q.costExpected;
    q.netWorst = q.value - q.benefitTax - q.costWorst;
    return q;
  }
  const decisionNet = (q, s) => (isSeido(q.method) && s.seido_risk_basis === "worst" ? q.netWorst : q.netExpected);

  // ---------- 判定 ----------
  function shortWindowStart(cal, ex, m) {
    const n = m.max_hold_days;
    return m.hold_basis === "calendar" ? cal.onOrAfter(addDays(ex, -(n - 1))) : cal.add(ex, -n);
  }
  function shortDueDate(cal, entry, m) {
    const n = m.max_hold_days;
    return m.hold_basis === "calendar" ? cal.onOrBefore(addDays(entry, n - 1)) : cal.add(entry, n);
  }
  function brokerNames(m) {
    const b = m.broker.toLowerCase();
    const names = new Set([m.id.toLowerCase(), b, b + "証券"]);
    const terms = isShortTerm(m) ? ["短期"] : ["無期限", "長期"];
    for (const t of terms) { names.add(b + t); names.add(b + "証券" + t); }
    return names;
  }
  function methodsFor(it, s) {
    const out = [];
    for (const m of enabledMethods(s)) {
      if (isSeido(m)) { if (it.taishaku) out.push(m); continue; }
      if (it.ippan_brokers == null) { out.push(m); continue; }
      const names = brokerNames(m);
      if (it.ippan_brokers.some((b) => names.has(String(b).toLowerCase()))) out.push(m);
    }
    return out;
  }
  function unknownBrokers(it, s) {
    if (!it.ippan_brokers || !it.ippan_brokers.length) return [];
    const known = new Set();
    for (const m of enabledMethods(s)) if (!isSeido(m)) for (const n of brokerNames(m)) known.add(n);
    return it.ippan_brokers.filter((b) => !known.has(String(b).toLowerCase()));
  }
  function upcomingRights(it, today, cal) {
    const [ty] = ymd(today);
    const found = [];
    for (const month of it.record_months) {
      for (const y of [ty, ty + 1]) {
        const rd = cal.rights(recordDateFor(y, month, it.record_day));
        if (rd.ex >= today) { found.push(rd); break; }
      }
    }
    return found.sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : 0));
  }
  function* bizDays(cal, start, end) { let d = cal.onOrAfter(start); while (d <= end) { yield d; d = cal.next(d); } }

  function planMethod(it, rd, m, today, cal, s, price, popularity) {
    const last = rd.last;
    let ws;
    if (isSeido(m)) ws = last;
    else if (isShortTerm(m)) ws = shortWindowStart(cal, rd.ex, m);
    else ws = cal.add(last, -s.max_lookback_business_days);
    const tOn = cal.onOrAfter(today);
    const first = ws > tOn ? ws : tOn;
    const q = (d) => quote(it, rd, m, d, cal, s, price);
    const cheapest = q(last);
    const cheapNet = decisionNet(cheapest, s);
    let breakeven = null;
    for (const d of bizDays(cal, ws, last)) { if (decisionNet(q(d), s) >= s.min_profit_yen) { breakeven = d; break; } }
    const mp = { method: m, windowStart: ws, firstPossible: first, cheapest, breakeven, recommended: null, reason: "" };
    if (first > last) { mp.reason = "権利付最終日を過ぎています"; return mp; }
    if (cheapNet < s.min_profit_yen) { mp.reason = `利益が最低ライン(${s.min_profit_yen.toLocaleString()}円)未満`; return mp; }
    const ratio = premiumRatioFor(s, popularity == null ? it.popularity : popularity);
    const target = Math.max(s.min_profit_yen, Math.ceil(cheapNet * (1 - ratio)));
    let rec = cheapest;
    for (const d of bizDays(cal, first, last)) { const c = q(d); if (decisionNet(c, s) >= target) { rec = c; break; } }
    mp.recommended = rec;
    mp.reason = rec.entry === last ? "コスト最小の権利付最終日" : `在庫確保のため先回り（利益の${Math.round(ratio * 100)}%までを貸株料に充当）`;
    return mp;
  }

  const COMMON_INVENTORY_WARNING = "一般信用の売り在庫は証券会社の画面で要確認（在庫がないと注文不可）";

  function phaseOf(today, crossed, rd, rec, cal) {
    if (today > rd.ex) return "終了";
    if (today === rd.ex) return "本日現渡し";
    if (today > rd.last) return `現渡し待ち（${fmtDate(rd.ex)}）`;
    if (crossed) { const [, m, d] = ymd(rd.ex); return `クロス済み（現渡しは${m}/${d}）`; }
    if (!rec) return "見送り";
    if (today === rd.last) return "本日が権利付最終日";
    if (today >= rec.entry) return "エントリー期間中";
    return `待機（あと${cal.bdBetween(today, rec.entry)}営業日）`;
  }

  function scoreGreater(a, b) { // 辞書順で a > b
    for (let i = 0; i < a.length; i++) { if (a[i] > b[i]) return true; if (a[i] < b[i]) return false; }
    return false;
  }
  function maxBy(list, key) {
    let best = null, bestKey = null;
    for (const x of list) { const k = key(x); if (best === null || scoreGreater(k, bestKey)) { best = x; bestKey = k; } }
    return best;
  }

  function planEvent(it, rd, today, cal, s, price, position) {
    const warnings = [...(it.notes || [])];
    const methods = methodsFor(it, s);
    let popularity = it.popularity || "", popularityAuto = false;
    if (!popularity && s.auto_popularity) {
      const y = price > 0 ? it.benefit_value / (price * it.shares) : 0;
      const month = ymd(rd.record)[1];
      popularity = month === 3 || month === 9 || y >= 0.01 ? "高" : "中";
      popularityAuto = true;
    }
    const mplans = methods.map((m) => planMethod(it, rd, m, today, cal, s, price, popularity));
    let viable = mplans.some((mp) => decisionNet(mp.cheapest, s) >= s.min_profit_yen);
    if (it.long_term && !s.include_long_term) {
      viable = false;
      for (const mp of mplans) { mp.recommended = null; mp.reason = "長期保有条件があるため見送り"; }
    }
    const score = (mp, q) => [decisionNet(q, s), isSeido(mp.method) ? 0 : 1, q.netWorst];
    const usable = mplans.filter((mp) => mp.recommended);
    const best = usable.length ? maxBy(usable, (mp) => score(mp, mp.recommended)) : null;
    const reference = !best && mplans.length ? maxBy(mplans, (mp) => score(mp, mp.cheapest)) : null;
    const notional = price * it.shares;
    const capital = Math.ceil(notional + notional * s.margin_rate);
    const unknown = unknownBrokers(it, s);
    if (unknown.length) warnings.push(`「一般信用」の ${unknown.join("、")} を読めません`);
    if (!methods.length) warnings.push("売建できる方法がありません（一般信用の取扱いなし・貸借銘柄でもない）");
    if (it.long_term) warnings.push(`長期保有条件あり（${it.long_term}）→ 1回のクロスでは優待が出ない可能性`);
    if (it.record_day !== "末") warnings.push(`基準日が${String(it.record_day).replace(/日$/, "")}日（月末ではない）`);
    const shown = best || reference;
    if (shown) {
      const q = shown.recommended || shown.cheapest;
      if (isSeido(shown.method)) {
        const basis = it.gyakuhibu_worst != null ? "入力した逆日歩の見積もり" : `最高料率×${s.seido_worst_multiplier}倍`;
        warnings.push(`制度信用: 逆日歩を${basis}で見積もると ${q.gWorst.toLocaleString()}円（${q.gDays}日分）。臨時措置で10倍になるとさらに増える（上限ではない）`);
        if (q.gDays >= 3) warnings.push(`権利付最終日の後に休日があり逆日歩が${q.gDays}日分かかる`);
      } else warnings.push(COMMON_INVENTORY_WARNING);
      if (q.dividendCost > 0 && !s.dividend_tax_recovered) warnings.push(`配当の源泉税ズレ ${q.dividendCost.toLocaleString()}円`);
    }
    const crossed = !!it.crossed || !!position;
    const plan = { item: it, rights: rd, methodPlans: mplans, best, reference, capital, warnings, notional,
      popularity, popularityAuto, viable, position: position || null, excludedReason: "", price };
    plan.phase = phaseOf(today, crossed, rd, best ? best.recommended : null, cal);
    return plan;
  }
  const recOf = (p) => (p.best && !p.excludedReason ? p.best.recommended : null);
  const crossedOf = (p) => !!p.item.crossed || !!p.position;
  const roiOf = (p) => { const q = recOf(p); return q && p.capital > 0 ? q.netExpected / p.capital : null; };

  function buildPlan(items, today, settings, positions, prices) {
    const s = settings;
    const cal = makeCalendar(s.extra_market_holidays, s.settlement_days);
    positions = positions || [];
    prices = prices || {};
    const openByEvent = new Map(positions.filter((p) => p.status === "保有中").map((p) => [`${p.code}|${p.record_date}`, p]));
    const excluded = new Set(s.exclude_codes);
    const plans = [], skipped = [];
    const horizonEnd = addDays(today, s.horizon_days);
    for (const it of items) {
      if (it.enabled === false) continue;
      if (excluded.has(it.code)) { skipped.push(`${it.code} ${it.name}: 除外リストに含まれるためスキップ`); continue; }
      const price = prices[it.code] != null ? prices[it.code] : it.price;
      if (price == null || !(price > 0)) { skipped.push(`${it.code} ${it.name}: 株価が未設定のためスキップ`); continue; }
      for (const rd of upcomingRights(it, today, cal)) {
        if (rd.last > horizonEnd) continue;
        plans.push(planEvent(it, rd, today, cal, s, price, openByEvent.get(`${it.code}|${rd.record}`)));
      }
    }
    const result = { today, plans, skipped, positions, settings: s, cal };
    if (s.capital_budget_yen > 0) applyBudget(result);
    plans.sort((a, b) => {
      const qa = recOf(a), qb = recOf(b);
      const ka = [qa ? 0 : 1, -(qa ? qa.netExpected : -1e9)], kb = [qb ? 0 : 1, -(qb ? qb.netExpected : -1e9)];
      if (ka[0] !== kb[0]) return ka[0] - kb[0];
      if (ka[1] !== kb[1]) return ka[1] - kb[1];
      return a.rights.last < b.rights.last ? -1 : a.rights.last > b.rights.last ? 1 : 0;
    });
    return result;
  }
  const recommendedPlans = (r) => r.plans.filter((p) => recOf(p));
  const passedPlans = (r) => r.plans.filter((p) => !recOf(p) && r.today <= p.rights.last);
  const settlingPlans = (r) => r.plans.filter((p) => r.today > p.rights.last);
  const openPositions = (r) => r.positions.filter((p) => p.status === "保有中");

  // ---------- 資金 ----------
  function capitalUsage(notionals, s) {
    const total = notionals.reduce((a, b) => a + b, 0);
    if (total <= 0) return 0;
    return Math.ceil(total + Math.max(s.min_margin_deposit_yen, total * s.margin_rate));
  }
  function intervals(r) {
    const out = [];
    for (const p of r.plans) {
      const q = recOf(p);
      if (p.position || !q) continue;
      out.push([crossedOf(p) ? r.today : q.entry, q.closeSettle, p.notional]);
    }
    for (const pos of openPositions(r)) {
      const ex = r.cal.rights(pos.record_date).ex;
      out.push([pos.entry_date, r.cal.settle(ex > r.today ? ex : r.today), pos.price * pos.shares]);
    }
    return out;
  }
  function peakOver(ivs, start, end, s) {
    const pts = new Set([start]);
    for (const [st] of ivs) if (st >= start && st <= end) pts.add(st);
    let mx = 0;
    for (const d of pts) mx = Math.max(mx, capitalUsage(ivs.filter(([a, b]) => a <= d && d <= b).map((x) => x[2]), s));
    return mx;
  }
  function peakCapital(r) {
    const ivs = intervals(r);
    let peak = 0, day = null;
    for (const d of [...new Set(ivs.map((x) => x[0]))].sort()) {
      const u = capitalUsage(ivs.filter(([a, b]) => a <= d && d <= b).map((x) => x[2]), r.settings);
      if (u > peak) { peak = u; day = d; }
    }
    return { peak, day };
  }
  function applyBudget(r) {
    const s = r.settings, budget = s.capital_budget_yen;
    const committed = [];
    for (const pos of openPositions(r)) {
      const ex = r.cal.rights(pos.record_date).ex;
      committed.push([pos.entry_date, r.cal.settle(ex > r.today ? ex : r.today), pos.price * pos.shares]);
    }
    for (const p of r.plans) { const q = recOf(p); if (q && crossedOf(p) && !p.position) committed.push([r.today, q.closeSettle, p.notional]); }
    const cands = r.plans.filter((p) => recOf(p) && !crossedOf(p)).sort((a, b) => (roiOf(b) || 0) - (roiOf(a) || 0));
    const chosen = committed.slice();
    for (const p of cands) {
      const q = recOf(p);
      const iv = [q.entry, q.closeSettle, p.notional];
      if (peakOver([...chosen, iv], iv[0], iv[1], s) <= budget) chosen.push(iv);
      else { p.excludedReason = `資金枠（${budget.toLocaleString()}円）に収まらないため見送り（同じ時期に利回りの高い候補を優先）`; p.phase = "見送り（資金枠）"; }
    }
  }

  // ---------- やること ----------
  const methodById = (s, id) => s.methods.find((m) => m.id === id) || null;
  function positionDue(r, pos) {
    const m = methodById(r.settings, pos.method_id);
    return m && isShortTerm(m) ? shortDueDate(r.cal, pos.entry_date, m) : null;
  }
  const orderText = (label, shares) => `①${label} 売り(寄成) ${shares.toLocaleString()}株 → ②現物買い(寄成・預り区分「特定」) ${shares.toLocaleString()}株`;

  function actionsOn(day, r) {
    const acts = [];
    const ledger = r.positions.length > 0;
    for (const pos of openPositions(r)) {
      if (day !== r.cal.rights(pos.record_date).ex) continue;
      const m = methodById(r.settings, pos.method_id);
      const due = positionDue(r, pos);
      acts.push({ day, kind: "現渡し", code: pos.code, name: pos.name, position: pos,
        text: `保有中の建玉（${m ? m.label : pos.method_id}・${fmtDate(pos.entry_date)}建て・${pos.shares.toLocaleString()}株・${due ? "返済期日 " + fmtDate(due) : "返済期日なし"}）を「現渡し（品渡し）」で決済。返済買いではない` });
    }
    for (const p of r.plans) {
      const rd = p.rights, it = p.item;
      if (day === rd.ex && p.methodPlans.length && !p.position && (it.crossed || (!ledger && p.viable)))
        acts.push({ day, kind: "現渡し", code: it.code, name: it.name, plan: p, text: "権利落ち日。クロスした建玉があれば「現渡し（品渡し）」で決済（返済買いではない）" });
      const q = recOf(p);
      if (!q || day > rd.last || crossedOf(p)) continue;
      const label = p.best.method.label, orders = orderText(label, it.shares);
      const alts = p.methodPlans.filter((mp) => mp.recommended && mp !== p.best && mp.firstPossible <= day)
        .sort((a, b) => b.recommended.netExpected - a.recommended.netExpected).map((mp) => mp.method.label);
      const alt = alts.length ? `（在庫がなければ ${alts.join(" → ")}）` : "";
      if (day === rd.last) acts.push({ day, kind: "最終日", code: it.code, name: it.name, plan: p,
        text: `権利付最終日。まだクロスしていなければ寄付前に「${orders}」の順で発注${alt}。寄付に間に合わなければ、両方とも引成・同じ株数で続けて発注（取引時間中に成行や指値で売り買いしない）` });
      else if (day >= q.entry) acts.push({ day, kind: "エントリー", code: it.code, name: it.name, plan: p,
        text: `${day === q.entry ? "エントリー目安日" : "エントリー期間中"}（まだクロスしていなければ）。在庫を確認して「${orders}」の順で発注${alt}。見込み利益 ${q.netExpected.toLocaleString()}円・最終日 ${fmtDate(rd.last)}` });
      for (const mp of p.methodPlans) {
        if (!isShortTerm(mp.method) || day !== mp.windowStart) continue;
        if (mp === p.best && q.entry === day) continue;
        acts.push({ day, kind: "短期初日", code: it.code, name: it.name, plan: p,
          text: `${mp.method.label} で建てられる初日。人気銘柄は前夜〜寄付前に在庫がなくなりやすい（参考。目安は ${fmtDate(q.entry)} の ${label}）` });
      }
    }
    const order = { "現渡し": 0, "最終日": 1, "エントリー": 2, "短期初日": 3 };
    return acts.sort((a, b) => (order[a.kind] - order[b.kind]) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  }
  function nextActionDay(r, after, limit) {
    let d = r.cal.next(after);
    const end = addDays(after, limit || 120);
    while (d <= end) { const a = actionsOn(d, r); if (a.length) return { day: d, actions: a }; d = r.cal.next(d); }
    return null;
  }
  const BENEFIT_REMINDER_DAYS = 60;
  function positionAlerts(r) {
    const out = [];
    for (const pos of r.positions) {
      const rd = r.cal.rights(pos.record_date);
      const label = `#${pos.no} ${pos.code} ${pos.name}`;
      if (pos.status === "保有中") {
        const due = positionDue(r, pos);
        if (due && r.today > due) out.push({ position: pos, text: `${label}: 返済期日（${fmtDate(due)}）を過ぎています。強制決済されていないか証券会社の画面で確認してください` });
        else if (r.today > rd.ex) out.push({ position: pos, text: `${label}: 権利落ち日（${fmtDate(rd.ex)}）を過ぎても保有中のままです。現渡ししたら「現渡しした」を押してください` });
      } else if (pos.status === "現渡し済" && daysBetween(rd.record, r.today) >= BENEFIT_REMINDER_DAYS) {
        out.push({ position: pos, text: `${label}: 権利確定日から${daysBetween(rd.record, r.today)}日。優待が届いたら「優待が届いた」で記録してください` });
      }
    }
    return out;
  }

  // ---------- ウォッチリスト CSV ----------
  const HEADER_ALIASES = {
    code: "code", "コード": "code", "銘柄コード": "code", name: "name", "銘柄名": "name", "銘柄": "name",
    record_month: "record_month", "権利月": "record_month", record_day: "record_day", "権利日": "record_day", "基準日": "record_day",
    shares: "shares", "必要株数": "shares", "株数": "shares", price: "price", "株価": "price",
    benefit_value: "benefit_value", "優待価値": "benefit_value", resale_value: "resale_value", "換金価値": "resale_value",
    benefit: "benefit", "優待内容": "benefit", dividend: "dividend", "1株配当": "dividend", "配当": "dividend",
    taishaku: "taishaku", "貸借": "taishaku", "貸借銘柄": "taishaku", ippan: "ippan", "一般信用": "ippan", "一般売り": "ippan",
    long_term: "long_term", "長期条件": "long_term", "長期保有条件": "long_term", popularity: "popularity", "人気": "popularity",
    gyakuhibu_est: "gyakuhibu_est", "逆日歩想定": "gyakuhibu_est", gyakuhibu_worst: "gyakuhibu_worst", "逆日歩最悪": "gyakuhibu_worst",
    crossed: "crossed", "クロス済": "crossed", "クロス済み": "crossed", memo: "memo", "メモ": "memo", enabled: "enabled", "有効": "enabled",
  };
  const TRUE = new Set(["1", "true", "yes", "y", "○", "〇", "◯", "有", "あり", "可", "貸借", "済"]);
  const FALSE = new Set(["0", "false", "no", "n", "×", "✕", "無", "なし", "不可", "-", "−", "ー"]);
  const NONE_BROKERS = new Set(["なし", "無", "-", "−", "ー", "×", "✕", "none", "no", "不可"]);
  const ALL_BROKERS = new Set(["○", "〇", "◯", "あり", "有", "可", "全部", "全社", "all"]);
  const POP = { "高": "高", high: "高", h: "高", "大": "高", "中": "中", mid: "中", m: "中", "普通": "中", "低": "低", low: "低", l: "低", "小": "低" };

  function csvRows(text) {
    text = String(text).replace(/^\ufeff/, "");
    const rows = []; let row = [], cell = "", q = false, line = 1, startLine = 1;
    const push = () => { row.push(cell); cell = ""; };
    const end = () => { push(); rows.push({ line: startLine, cells: row }); row = []; };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else { if (c === "\n") line++; cell += c; }
      } else if (c === '"') q = true;
      else if (c === ",") push();
      else if (c === "\r" || c === "\n") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        end(); line++; startLine = line;
      } else cell += c;
    }
    if (cell !== "" || row.length) end();
    return rows.filter((r) => r.cells.some((c) => c.trim()) && !/^\s*[#＃]/.test(r.cells[0]));
  }
  function toBool(t, dflt) {
    const v = nfkc(t).toLowerCase();
    if (!v) return dflt;
    if (TRUE.has(v)) return true;
    if (FALSE.has(v)) return false;
    throw new Error(`○か×で書いてください: '${t}'`);
  }
  function parseMonths(t) {
    const parts = nfkc(t).replace(/月/g, " ").split(/[,;/・、\s]+/).filter(Boolean);
    const ms = [...new Set(parts.map((p) => { if (!/^\d+$/.test(p)) throw new Error(`権利月が読めません: '${t}'（例: 3、3・9。Excelが日付に変えた場合は「3・9」と書き直してください）`); return Number(p); }))].sort((a, b) => a - b);
    if (!ms.length) throw new Error("権利月が空です");
    for (const m of ms) if (m < 1 || m > 12) throw new Error(`権利月は1〜12で書いてください: '${t}'`);
    return ms;
  }
  function parseRecordDay(t) {
    let v = nfkc(t).toLowerCase();
    if (["", "末", "末日", "月末", "月末日", "end", "last"].includes(v)) return "末";
    v = v.replace(/日$/, "");
    if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 31) throw new Error(`権利日は「末」か 1〜31 の日付で書いてください: '${t}'`);
    return String(Number(v));
  }
  function parseBrokers(t) {
    let v = nfkc(t);
    if (!v || ALL_BROKERS.has(v.toLowerCase())) return null;
    if (NONE_BROKERS.has(v.toLowerCase())) return [];
    v = v.replace(/一般信用|一般/g, " ").replace(/証券/g, "").replace(/[()[\]「」]/g, " ");
    const out = [];
    for (const tok of v.split(/[,;/・、\s]+/).filter(Boolean)) {
      if (["短期", "無期限", "長期"].includes(tok) && out.length) out[out.length - 1] += tok; else out.push(tok);
    }
    return out;
  }
  function normHeader(h) {
    h = nfkc(h);
    if (HEADER_ALIASES[h]) return HEADER_ALIASES[h];
    const base = h.replace(/\(.*?\)$/, "").trim();
    return HEADER_ALIASES[base] || h;
  }
  function itemFromRecord(rec) {
    const get = (k) => (rec[k] || "").trim();
    const code = normalizeCode(get("code"));
    if (!code) throw new Error("コードが空です");
    const bv = toNumber(get("benefit_value"));
    if (bv == null) throw new Error("優待価値が空です");
    const resale = toNumber(get("resale_value"));
    const shares = toNumber(get("shares"));
    if (shares != null && (shares <= 0 || shares !== Math.floor(shares))) throw new Error(`必要株数は正の整数で書いてください: '${get("shares")}'`);
    const notes = [];
    const popRaw = nfkc(get("popularity")).toLowerCase();
    const popularity = POP[popRaw] || "";
    if (popRaw && !popularity) notes.push(`「人気」の '${get("popularity")}' は読めないので空欄（自動判定）として扱いました`);
    return {
      code, name: get("name") || code, record_months: parseMonths(get("record_month")), record_day: parseRecordDay(get("record_day")),
      shares: shares ? shares : 100, price: toNumber(get("price")), benefit_value: Math.trunc(bv),
      resale_value: resale != null ? Math.trunc(resale) : null, benefit: get("benefit"), dividend: toNumber(get("dividend")) || 0,
      taishaku: toBool(get("taishaku"), false), ippan_brokers: parseBrokers(get("ippan")), long_term: get("long_term"),
      popularity, gyakuhibu_est: toNumber(get("gyakuhibu_est")), gyakuhibu_worst: toNumber(get("gyakuhibu_worst")),
      crossed: toBool(get("crossed"), false), memo: get("memo"), enabled: toBool(get("enabled"), true), notes,
    };
  }
  function parseWatchlistCSV(text) {
    const rows = csvRows(text);
    const items = [], errors = [];
    if (!rows.length) return { items, errors };
    const header = rows[0].cells.map(normHeader);
    const missing = [["code", "コード"], ["record_month", "権利月"], ["benefit_value", "優待価値"]].filter(([k]) => !header.includes(k)).map(([, l]) => l);
    if (missing.length) return { items, errors: [`必須の列がありません: ${missing.join("、")}`] };
    for (const r of rows.slice(1)) {
      const rec = {}; header.forEach((h, j) => { rec[h] = r.cells[j] != null ? r.cells[j] : ""; });
      try { items.push(itemFromRecord(rec)); } catch (e) { errors.push(`${r.line}行目: ${e.message}`); }
    }
    return { items, errors };
  }
  const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function watchlistToCSV(items) {
    const head = ["コード", "銘柄名", "権利月", "権利日", "必要株数", "株価", "優待内容", "優待価値", "換金価値", "1株配当", "貸借", "一般信用", "長期条件", "人気", "逆日歩想定", "逆日歩最悪", "クロス済", "メモ", "有効"];
    const lines = [head.join(",")];
    for (const it of items) {
      lines.push([it.code, it.name, it.record_months.join("・"), it.record_day, it.shares, it.price, it.benefit, it.benefit_value,
        it.resale_value, it.dividend || "", it.taishaku ? "○" : "×", it.ippan_brokers == null ? "" : it.ippan_brokers.length ? it.ippan_brokers.join(";") : "なし",
        it.long_term, it.popularity, it.gyakuhibu_est, it.gyakuhibu_worst, it.crossed ? "○" : "", it.memo, it.enabled === false ? "×" : "○"].map(csvCell).join(","));
    }
    return lines.join("\n") + "\n";
  }

  // ---------- カレンダー（ics） ----------
  function icsEscape(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function icsFold(line) {
    const enc = new TextEncoder(); const out = []; let cur = "";
    for (const c of line) {
      const limit = out.length ? 74 : 75;
      if (enc.encode(cur + c).length > limit) { out.push(cur); cur = c; } else cur += c;
    }
    out.push(cur);
    return [out[0], ...out.slice(1).map((x) => " " + x)];
  }
  function renderICS(r, now) {
    const stamp = (now || new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//yutai-cross-app//JA", "CALSCALE:GREGORIAN", "X-WR-CALNAME:優待クロス"];
    const ev = (day, key, summary, desc) => {
      for (const raw of ["BEGIN:VEVENT", `UID:${key}@yutai-cross`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`,
        `DTEND;VALUE=DATE:${addDays(day, 1).replace(/-/g, "")}`, `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape(desc)}`, "END:VEVENT"]) lines.push(...icsFold(raw));
    };
    for (const p of recommendedPlans(r)) {
      if (p.position) continue;
      const it = p.item, rd = p.rights, mp = p.best, q = mp.recommended;
      const base = `${it.code}-${it.shares}-${rd.record}`;
      const info = `${it.name}（${it.benefit || "優待"}）\n方法: ${mp.method.label}\n見込み利益: ${q.netExpected.toLocaleString()}円\n権利付最終日: ${fmtDate(rd.last)}\n現渡し: ${fmtDate(rd.ex)}`;
      if (crossedOf(p)) { ev(rd.ex, `${base}-ex`, `【優待クロス】${it.code} ${it.name} 現渡し`, info); continue; }
      if (q.entry !== rd.last) ev(q.entry, `${base}-entry`, `【優待クロス】${it.code} ${it.name} エントリー目安`, info);
      ev(rd.last, `${base}-last`, `【優待クロス】${it.code} ${it.name} 権利付最終日`, info);
      ev(rd.ex, `${base}-ex`, `【優待クロス】${it.code} ${it.name} 現渡し`, info);
      if (isShortTerm(mp.method) && mp.windowStart >= r.today && mp.windowStart !== q.entry)
        ev(mp.windowStart, `${base}-open`, `【優待クロス】${it.code} ${it.name} 短期初日`, info);
    }
    for (const pos of openPositions(r)) {
      const rd = r.cal.rights(pos.record_date), due = positionDue(r, pos);
      const info = `建玉 #${pos.no}（${pos.method_id}・${fmtDate(pos.entry_date)}建て・${pos.shares}株）\n権利落ち日に現渡し${due ? "\n返済期日: " + fmtDate(due) : ""}`;
      ev(rd.ex, `pos-${pos.id}-ex`, `【優待クロス】${pos.code} ${pos.name} 現渡し（保有中）`, info);
      if (due && due !== rd.ex) ev(due, `pos-${pos.id}-due`, `【優待クロス】${pos.code} ${pos.name} 返済期日`, info);
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  // ---------- 確定申告メモ ----------
  const incomeOf = (r) => (r.value ? r.value : r.sold || 0);
  function taxSummary(records, year) {
    const rows = records.filter((r) => Number(r.received.slice(0, 4)) === year).sort((a, b) => (a.received < b.received ? -1 : 1));
    const sum = (f) => rows.reduce((a, r) => a + (f(r) || 0), 0);
    const cautions = [];
    for (const r of rows) {
      if (incomeOf(r) <= 0) cautions.push(`${r.received} ${r.code}: 評価額も売却額も0円です。受け取った時の時価を入れてください`);
      else if (r.sold != null && r.value && r.sold !== r.value) cautions.push(`${r.received} ${r.code}: 売却額と評価額に${Math.abs(r.sold - r.value).toLocaleString()}円の差があります。受取直後に売ったなら評価額を売却額に合わせてください。時間をおいて売った差額の扱いは税理士に確認`);
    }
    return { rows, income: sum(incomeOf), crossCost: sum((r) => (r.lending || 0) + (r.gyakuhibu || 0) + (r.commission || 0)),
      dividend: sum((r) => r.dividend), adjustment: sum((r) => r.adjustment), sold: sum((r) => r.sold), cautions };
  }

  root.YC = {
    dn, iso, addDays, daysBetween, weekday, fmtDate, shortDate, todayISO, mkISO, ymd, holidays, makeCalendar, recordDateFor,
    defaultSettings, defaultMethods, normalizeSettings, isSeido, isShortTerm, termLabel, enabledMethods, ratesWarning, adjRate,
    nfkc, normalizeCode, toNumber, approxMaxGyakuhibu, dividendCost, quote, decisionNet, shortWindowStart, shortDueDate,
    methodsFor, unknownBrokers, upcomingRights, planMethod, buildPlan, recOf, crossedOf, roiOf, recommendedPlans, passedPlans,
    settlingPlans, openPositions, capitalUsage, peakCapital, methodById, positionDue, actionsOn, nextActionDay, positionAlerts,
    parseWatchlistCSV, watchlistToCSV, csvCell, renderICS, taxSummary, incomeOf, COMMON_INVENTORY_WARNING, pyRound,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.YC;
})(typeof window !== "undefined" ? window : globalThis);
