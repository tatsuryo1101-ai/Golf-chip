"use strict";
/* ラスベガスモード: 計算エンジン + UI。外部ライブラリ不使用。 */

function lvDefaultSettings() {
  return {
    pointYen: 100,
    holesCount: 18,
    teamMode: "14", // 14 | 13 | 12 | fixed | manual
    tieOrder: "keep", // keep | registration | reverse
    cutEnabled: true,
    cutLimit: 9,
    orderScoreType: "capped", // capped | raw
    carryEnabled: false,
    carryMultiplier: 2,
    carryMode: "fixed", // fixed | add | multiply
    carryAcrossHalf: false,
    designatedEnabled: false,
    designatedHoles: "",
    designatedMultiplier: 2,
    finalMultiplierEnabled: false,
    finalMultiplier: 2,
    multiplierCombine: "multiply", // multiply | max | priority
    pointCapEnabled: false,
    pointCap: 50
  };
}

function lvClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function lvParseDesignatedHoles(text, holesCount) {
  const holes = [];
  const errors = [];
  String(text || "").split(/[,\s、]+/).filter(Boolean).forEach((part) => {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 1 || n > holesCount) {
      errors.push(`指定ホール「${part}」は1〜${holesCount}の整数で入力してください。`);
    } else if (holes.includes(n)) {
      errors.push(`指定ホール${n}が重複しています。`);
    } else {
      holes.push(n);
    }
  });
  return { holes, errors };
}

function lvValidateSettings(s) {
  const errors = [];
  const warnings = [];
  const num = (v) => typeof v === "number" && Number.isFinite(v);
  if (!num(s.pointYen) || s.pointYen <= 0) errors.push("1ポイントあたりの金額は0より大きい数で入力してください。");
  if (![9, 18].includes(s.holesCount)) errors.push("ホール数は9または18を選んでください。");
  if (!["14", "13", "12", "fixed", "manual"].includes(s.teamMode)) errors.push("チーム分け方式が不正です。");
  if (!["keep", "registration", "reverse"].includes(s.tieOrder)) errors.push("同スコア時の打順設定が不正です。");
  if (!Number.isInteger(s.cutLimit) || s.cutLimit < 1 || s.cutLimit > 9) errors.push("カット上限は1〜9の整数で入力してください。");
  if (!["capped", "raw"].includes(s.orderScoreType)) errors.push("打順判定スコアの設定が不正です。");
  if (!num(s.carryMultiplier) || s.carryMultiplier <= 0) errors.push("引き分け持ち越し倍率は0より大きい数で入力してください。");
  if (!["fixed", "add", "multiply"].includes(s.carryMode)) errors.push("連続引き分け時の倍率方式が不正です。");
  if (!num(s.designatedMultiplier) || s.designatedMultiplier <= 0) errors.push("指定ホール倍率は0より大きい数で入力してください。");
  if (!num(s.finalMultiplier) || s.finalMultiplier <= 0) errors.push("最終ホール倍率は0より大きい数で入力してください。");
  if (!["multiply", "max", "priority"].includes(s.multiplierCombine)) errors.push("倍率の重複処理が不正です。");
  if (s.pointCapEnabled && (!num(s.pointCap) || s.pointCap <= 0)) errors.push("ポイント上限は0より大きい数で入力してください。");

  const designated = lvParseDesignatedHoles(s.designatedHoles, s.holesCount || 18);
  errors.push(...designated.errors);

  if (s.carryEnabled && s.carryMultiplier === 1) warnings.push("引き分け持ち越しがONですが倍率が1倍のため、持ち越してもポイントは増えません。");
  if (s.carryAcrossHalf && s.holesCount === 9) warnings.push("9ホール設定では前半から後半への持ち越しは使われません。");
  if (!s.cutEnabled && s.orderScoreType === "capped") warnings.push("9カットがOFFのため、打順判定は実スコアと同じになります。");
  if (s.designatedEnabled && designated.holes.length === 0) warnings.push("指定ホール倍付けがONですが、対象ホールが入力されていません。");
  if (s.designatedEnabled && s.finalMultiplierEnabled && designated.holes.includes(s.holesCount)) {
    warnings.push("最終ホールが指定ホールと重なっています。重複処理の設定に従って計算します。");
  }
  if (s.pointCapEnabled && s.pointCap < 1) warnings.push("ポイント上限が1未満のため、ほとんどのホールで上限が適用されます。");
  return { errors, warnings, designatedHoles: designated.holes };
}

function lvCarryMultiplierFor(settings, streak) {
  if (!settings.carryEnabled || streak <= 0) return 1;
  const m = settings.carryMultiplier;
  if (settings.carryMode === "add") return m + (streak - 1);
  if (settings.carryMode === "multiply") return Math.pow(m, streak);
  return m; // fixed
}

function lvTeamsFromOrder(order, teamMode) {
  const pos = (n) => order[n - 1];
  if (teamMode === "13") return [[pos(1), pos(3)], [pos(2), pos(4)]];
  if (teamMode === "12") return [[pos(1), pos(2)], [pos(3), pos(4)]];
  return [[pos(1), pos(4)], [pos(2), pos(3)]]; // 14
}

function lvPairingFromPartner(partner) {
  const rest = [1, 2, 3].filter((i) => i !== partner);
  return [[0, partner], rest];
}

function lvNextOrder(prevOrder, prevScoresForOrder, tieOrder) {
  const prevPos = new Map(prevOrder.map((player, i) => [player, i]));
  return [0, 1, 2, 3].slice().sort((a, b) => {
    if (prevScoresForOrder[a] !== prevScoresForOrder[b]) {
      return prevScoresForOrder[a] - prevScoresForOrder[b];
    }
    if (tieOrder === "registration") return a - b;
    if (tieOrder === "reverse") return prevPos.get(b) - prevPos.get(a);
    return prevPos.get(a) - prevPos.get(b); // keep
  });
}

function lvCombineMultipliers(list, mode) {
  // list: [{key,label,value}] 優先順位は manual > final > designated > carry
  const active = list.filter((m) => m.value !== 1);
  if (active.length === 0) return 1;
  if (mode === "max") return Math.max(...active.map((m) => m.value));
  if (mode === "priority") {
    const priority = ["manual", "final", "designated", "carry"];
    for (const key of priority) {
      const found = active.find((m) => m.key === key);
      if (found) return found.value;
    }
    return 1;
  }
  return active.reduce((acc, m) => acc * m.value, 1);
}

function lvBuildPayments(netYen) {
  const debtors = [];
  const creditors = [];
  netYen.forEach((value, index) => {
    if (value < 0) debtors.push({ index, amount: -value });
    if (value > 0) creditors.push({ index, amount: value });
  });
  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);
  const payments = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].amount, creditors[c].amount);
    if (amount > 0) payments.push({ from: debtors[d].index, to: creditors[c].index, amount });
    debtors[d].amount -= amount;
    creditors[c].amount -= amount;
    if (debtors[d].amount === 0) d++;
    if (creditors[c].amount === 0) c++;
  }
  return payments;
}


function lvIsPermutationOfFour(value) {
  return Array.isArray(value) && value.length === 4 &&
    [0, 1, 2, 3].every((n) => value.includes(n));
}

function lvIsValidTeams(value) {
  return Array.isArray(value) && value.length === 2 &&
    value.every((team) => Array.isArray(team) && team.length === 2) &&
    lvIsPermutationOfFour(value.flat());
}

/* 2人の「番手（order内の位置）」と「チーム内の位置」を入れ替える */
function lvSwapInOrderAndTeams(order, teams, a, b) {
  const nextOrder = order.slice();
  const ia = nextOrder.indexOf(a);
  const ib = nextOrder.indexOf(b);
  if (ia >= 0 && ib >= 0) {
    nextOrder[ia] = b;
    nextOrder[ib] = a;
  }
  const nextTeams = teams.map((team) => team.map((p) => (p === a ? b : p === b ? a : p)));
  return { order: nextOrder, teams: nextTeams };
}

/*
 * holes: [{scores:[raw|null x4], manualPartner:1|2|3|null, manualMultiplier:number,
 *          settings: snapshot}]
 * firstTeams: [[a,b],[c,d]]
 */
function lvCompute(holes, firstTeams) {
  const details = [];
  const totals = {
    frontPoints: [0, 0, 0, 0],
    backPoints: [0, 0, 0, 0],
    totalPoints: [0, 0, 0, 0],
    frontYen: [0, 0, 0, 0],
    backYen: [0, 0, 0, 0],
    totalYen: [0, 0, 0, 0]
  };
  let order = [0, 1, 2, 3];
  const effectiveFirstTeams = holes[0] && lvIsValidTeams(holes[0].teamsOverride)
    ? lvClone(holes[0].teamsOverride) : firstTeams;
  let carryStreak = 0;
  let blocked = false; // 前ホール未入力で打順が決まらない

  holes.forEach((hole, i) => {
    const s = Object.assign(lvDefaultSettings(), hole.settings || {});
    const holeNo = i + 1;
    const isFinal = i === holes.length - 1;
    const raw = hole.scores.slice();
    const complete = raw.every((v) => Number.isInteger(v) && v >= 1 && v <= 9);
    const capped = raw.map((v) => (v == null ? null : (s.cutEnabled ? Math.min(v, s.cutLimit) : v)));

    let teams = null;
    if (lvIsValidTeams(hole.teamsOverride)) teams = lvClone(hole.teamsOverride);
    else if (i === 0) teams = lvClone(firstTeams);
    else if (s.teamMode === "fixed") teams = lvClone(effectiveFirstTeams);
    else if (s.teamMode === "manual") teams = lvPairingFromPartner(hole.manualPartner || 1);
    else if (!blocked) teams = lvTeamsFromOrder(order, s.teamMode);
    const holeOrder = lvIsPermutationOfFour(hole.orderOverride)
      ? hole.orderOverride.slice()
      : (blocked && i > 0 && s.teamMode !== "fixed" && s.teamMode !== "manual" && !teams ? null : order.slice());

    const detail = {
      holeNo, settings: s, raw, capped, complete, teams,
      order: holeOrder,
      hasOverride: lvIsValidTeams(hole.teamsOverride) || lvIsPermutationOfFour(hole.orderOverride),
      teamNumbers: null, basePoints: null, draw: false,
      carryStreakBefore: carryStreak, multipliers: [], appliedMultiplier: 1,
      pointsBeforeCap: null, capApplied: false, finalPoints: null,
      playerPoints: [0, 0, 0, 0], playerYen: [0, 0, 0, 0],
      cumulativePoints: totals.totalPoints.slice(),
      note: ""
    };

    if (!complete) {
      detail.note = "スコア未入力";
      details.push(detail);
      blocked = true;
      return;
    }
    if (!teams) {
      detail.note = "前ホールが未入力のため打順・チームを決められません";
      details.push(detail);
      blocked = true;
      return;
    }

    const teamNumber = (team) => {
      const a = capped[team[0]];
      const b = capped[team[1]];
      return Math.min(a, b) * 10 + Math.max(a, b);
    };
    detail.teamNumbers = [teamNumber(teams[0]), teamNumber(teams[1])];
    detail.basePoints = Math.abs(detail.teamNumbers[0] - detail.teamNumbers[1]);
    detail.draw = detail.basePoints === 0;

    const designated = lvParseDesignatedHoles(s.designatedHoles, holes.length).holes;
    const multipliers = [];
    if (!detail.draw && carryStreak > 0) {
      multipliers.push({ key: "carry", label: "引き分け持ち越し", value: lvCarryMultiplierFor(s, carryStreak) });
    }
    if (s.designatedEnabled && designated.includes(holeNo)) {
      multipliers.push({ key: "designated", label: "指定ホール", value: s.designatedMultiplier });
    }
    if (s.finalMultiplierEnabled && isFinal) {
      multipliers.push({ key: "final", label: "最終ホール", value: s.finalMultiplier });
    }
    const manualMultiplier = Number(hole.manualMultiplier);
    if (Number.isFinite(manualMultiplier) && manualMultiplier > 0 && manualMultiplier !== 1) {
      multipliers.push({ key: "manual", label: "手動倍率", value: manualMultiplier });
    }
    detail.multipliers = multipliers;
    detail.appliedMultiplier = detail.draw ? 1 : lvCombineMultipliers(multipliers, s.multiplierCombine);
    detail.pointsBeforeCap = detail.basePoints * detail.appliedMultiplier;
    detail.finalPoints = detail.pointsBeforeCap;
    if (s.pointCapEnabled && detail.finalPoints > s.pointCap) {
      detail.finalPoints = s.pointCap;
      detail.capApplied = true;
    }

    if (!detail.draw && detail.finalPoints > 0) {
      const winner = detail.teamNumbers[0] < detail.teamNumbers[1] ? 0 : 1;
      teams[winner].forEach((p) => { detail.playerPoints[p] = detail.finalPoints; });
      teams[1 - winner].forEach((p) => { detail.playerPoints[p] = -detail.finalPoints; });
    }
    detail.playerYen = detail.playerPoints.map((p) => p * s.pointYen);

    const bucket = holeNo <= 9 ? "front" : "back";
    detail.playerPoints.forEach((p, idx) => {
      totals[bucket + "Points"][idx] += p;
      totals.totalPoints[idx] += p;
      totals[bucket + "Yen"][idx] += detail.playerYen[idx];
      totals.totalYen[idx] += detail.playerYen[idx];
    });
    detail.cumulativePoints = totals.totalPoints.slice();

    // 次ホールへの持ち越し判定
    if (detail.draw) {
      if (isFinal) {
        detail.note = "最終ホール引き分けのため持ち越し分は消滅";
        carryStreak = 0;
      } else if (!s.carryEnabled) {
        carryStreak = 0;
      } else if (holeNo === 9 && holes.length === 18 && !s.carryAcrossHalf) {
        detail.note = "前半最終ホール引き分け。前半→後半持ち越し不可のため消滅";
        carryStreak = 0;
      } else {
        carryStreak += 1;
        detail.note = `引き分け。次ホールへ持ち越し（連続${carryStreak}回）`;
      }
    } else {
      carryStreak = 0;
    }

    // 次ホールの打順
    const orderScores = s.orderScoreType === "raw" ? raw : capped;
    order = lvNextOrder(holeOrder || order, orderScores, s.tieOrder);
    blocked = false;
    details.push(detail);
  });

  totals.payments = lvBuildPayments(totals.totalYen);
  return { details, totals };
}

function lvResetHolesScores(holes) {
  return (Array.isArray(holes) ? holes : []).map((hole) => {
    const next = Object.assign({}, hole);
    next.scores = [null, null, null, null];
    delete next.orderOverride;
    delete next.teamsOverride;
    return next;
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    lvDefaultSettings, lvValidateSettings, lvCompute, lvCarryMultiplierFor,
    lvCombineMultipliers, lvBuildPayments, lvParseDesignatedHoles,
    lvSwapInOrderAndTeams, lvIsValidTeams, lvIsPermutationOfFour, lvResetHolesScores
  };
}

/* ---------------- UI ---------------- */
const LV_STATE_KEY = "golfChipLasVegasState.v1";
const LV_PRESET_KEY = "golfChipLasVegasPresets.v1";

let lvPlayers = ["Aさん", "Bさん", "Cさん", "Dさん"];
let lvPlayerIds = [null, null, null, null];
let lvSettings = lvDefaultSettings();
let lvFirstPartner = 3; // A+D vs B+C を選べる初期表示。開始時に使用者が確認・変更する
let lvHoles = [];
let lvCurrentHole = 0;
let lvLastResultText = "";
let lvSwapSelection = null; // {holeIndex, player} 長押しで選択中
let lvSuppressSwapClickUntil = 0;

function lvRoster() {
return typeof players !== "undefined" && Array.isArray(players) ? players : [];
}
function lvSyncPlayerNamesFromRoster() {
lvPlayers = lvPlayerIds.map((id) => {
const name = id && typeof participantName === "function" ? participantName(id) : null;
return name || "未選択";
});
}
function lvIsParticipantSelected(id) {
return lvPlayerIds.includes(id);
}
function lvSelectedCount() {
return lvPlayerIds.filter((id) => id && lvRoster().some((p) => p.id === id)).length;
}

function lvMakeHole(settings) {
return { scores: [null, null, null, null], manualPartner: 1, manualMultiplier: 1, settings: lvClone(settings)};
}
function lvEnsureHoles() {
while (lvHoles.length < lvSettings.holesCount) lvHoles.push(lvMakeHole(lvSettings));
lvHoles = lvHoles.slice(0, lvSettings.holesCount);
}
function lvEsc(text) {
return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function lvFmt(n) {
const v = Math.round(n * 100) / 100;
return (v > 0? "+": "") + v.toLocaleString("ja-JP");
}
function lvSaveState() {
try {
localStorage.setItem(LV_STATE_KEY, JSON.stringify({
players: lvPlayers, playerIds: lvPlayerIds, settings: lvSettings,
firstPartner: lvFirstPartner, holes: lvHoles, currentHole: lvCurrentHole
}));
} catch (e) { /* 保存できない環境では無視 */}
}
function lvResolvePlayerIds(savedIds, savedNames) {
const roster = lvRoster();
const used = new Set();
const ids = [null, null, null, null];
if (Array.isArray(savedIds)) {
savedIds.slice(0, 4).forEach((id, i) => {
if (id && roster.some((p) => p.id === id) && !used.has(id)) {
ids[i] = id;
used.add(id);
}
});
}
if (Array.isArray(savedNames)) {
savedNames.slice(0, 4).forEach((name, i) => {
if (ids[i]) return;
const found = roster.find((p) => p.name === String(name) && !used.has(p.id));
if (found) {
ids[i] = found.id;
used.add(found.id);
}
});
}
// 空きスロットは名簿の先頭から未選択の人で埋める（初期は先頭4人）
for (let i = 0; i < 4; i++) {
if (ids[i]) continue;
const candidate = roster.find((p) => !used.has(p.id));
if (candidate) {
ids[i] = candidate.id;
used.add(candidate.id);
}
}
return ids;
}
function lvLoadState() {
let savedIds = null;
let savedNames = null;
try {
const raw = localStorage.getItem(LV_STATE_KEY);
if (raw) {
const data = JSON.parse(raw);
if (Array.isArray(data.playerIds)) savedIds = data.playerIds;
if (Array.isArray(data.players)) savedNames = data.players.map(String);
if (data.settings) lvSettings = Object.assign(lvDefaultSettings(), data.settings);
if ([1, 2, 3].includes(data.firstPartner)) lvFirstPartner = data.firstPartner;
if (Array.isArray(data.holes)) lvHoles = data.holes;
if (Number.isInteger(data.currentHole)) lvCurrentHole = data.currentHole;
}
} catch (e) { /* 壊れた保存データは初期値で開始 */ }
lvPlayerIds = lvResolvePlayerIds(savedIds, savedNames);
lvSyncPlayerNamesFromRoster();
lvEnsureHoles();
lvCurrentHole = Math.min(Math.max(0, lvCurrentHole), lvHoles.length - 1);
lvViewHole = lvCurrentHole;
}
function lvSyncRosterNames() {
// 共有名簿の変更（名前・追加・削除）をラスベガス側へ反映
lvPlayerIds = lvPlayerIds.map((id) =>
id && lvRoster().some((p) => p.id === id) ? id : null);
lvSyncPlayerNamesFromRoster();
if (typeof document !== "undefined" && document.getElementById("lvPlayerNames")) {
lvRenderPlayersAndFirstTeam();
lvRenderHolesAndSummary();
}
}
function lvGetFinalInfo() {
lvEnsureHoles();
const firstTeams = lvPairingFromPartner(lvFirstPartner);
const { details, totals } = lvCompute(lvHoles, firstTeams);
const yenById = {};
lvPlayerIds.forEach((id, slot) => {
if (id) yenById[id] = totals.totalYen[slot];
});
const enteredHoles = details.filter((d) => d.complete && d.teams).length;
return {
yenById: yenById,
selectedCount: lvSelectedCount(),
enteredHoles: enteredHoles,
totalHoles: lvHoles.length,
complete: lvSelectedCount() === 4 && enteredHoles === lvHoles.length
};
}

function lvLoadPresets() {
try {
const raw = localStorage.getItem(LV_PRESET_KEY);
if (raw) {
const list = JSON.parse(raw);
if (Array.isArray(list)) return list;
}
} catch (e) { /* fallthrough */}
const initial = [{ id: "initial", name: "初期プリセット", settings: lvDefaultSettings()}];
lvSavePresets(initial);
return initial;
}
function lvSavePresets(list) {
try { localStorage.setItem(LV_PRESET_KEY, JSON.stringify(list));} catch (e) { /* ignore */}
}

const LV_FIELDS = [
{ key: "pointYen", label: "1ポイントあたり（円）", type: "number", min: 1, step: 10},
{ key: "holesCount", label: "ホール数", type: "select", options: [[9, "9ホール"], [18, "18ホール"]]},
{ key: "teamMode", label: "チーム分け方式", type: "select", options: [["14", "1番手＋4番手 vs 2番手＋3番手"], ["13", "1番手＋3番手 vs 2番手＋4番手"], ["12", "1番手＋2番手 vs 3番手＋4番手"], ["fixed", "固定チーム（1ホール目の組分け）"], ["manual", "ホールごと手動設定"]]},
{ key: "tieOrder", label: "同スコア時の打順", type: "select", options: [["keep", "前の打順を維持"], ["registration", "登録順"], ["reverse", "前の打順を逆転"]]},
{ key: "cutEnabled", label: "9カット", type: "checkbox"},
{ key: "cutLimit", label: "カット上限打数（最大9）", type: "number", min: 1, max: 9, step: 1},
{ key: "orderScoreType", label: "打順判定に使うスコア", type: "select", options: [["capped", "カット後スコア"], ["raw", "実スコア"]]},
{ key: "carryEnabled", label: "引き分け持ち越し", type: "checkbox"},
{ key: "carryMultiplier", label: "持ち越し倍率", type: "number", min: 0, step: 0.5},
{ key: "carryMode", label: "連続引き分け時の倍率方式", type: "select", options: [["fixed", "固定方式（2倍、2倍、2倍）"], ["add", "加算方式（2倍、3倍、4倍）"], ["multiply", "乗算方式（2倍、4倍、8倍）"]]},
{ key: "carryAcrossHalf", label: "前半→後半へ持ち越し可", type: "checkbox"},
{ key: "designatedEnabled", label: "指定ホール倍付け", type: "checkbox"},
{ key: "designatedHoles", label: "指定ホール（例: 3,7,15）", type: "text"},
{ key: "designatedMultiplier", label: "指定ホール倍率", type: "number", min: 0, step: 0.5},
{ key: "finalMultiplierEnabled", label: "最終ホール倍付け", type: "checkbox"},
{ key: "finalMultiplier", label: "最終ホール倍率", type: "number", min: 0, step: 0.5},
{ key: "multiplierCombine", label: "倍率が重なった場合（優先順位: 手動＞最終＞指定＞持ち越し）", type: "select", options: [["multiply", "すべての倍率を乗算"], ["max", "最大倍率のみ適用"], ["priority", "優先順位に従って1つだけ適用"]]},
{ key: "pointCapEnabled", label: "1ホールあたりポイント上限", type: "checkbox"},
{ key: "pointCap", label: "ポイント上限（全倍率適用後）", type: "number", min: 0, step: 1}
];

function lvRenderSettingsForm() {
const form = document.getElementById("lvSettingsForm");
form.innerHTML = LV_FIELDS.map((f) => {
const v = lvSettings[f.key];
if (f.type === "checkbox") {
return `<label class="lvCheck"><input type="checkbox" id="lv-${f.key}" ${v? "checked": ""}> ${f.label}</label>`;
}
if (f.type === "select") {
const opts = f.options.map(([val, label]) =>
`<option value="${val}" ${String(v) === String(val)? "selected": ""}>${label}</option>`).join("");
return `<div class="settingField"><label for="lv-${f.key}">${f.label}</label><select id="lv-${f.key}" class="lvSelect">${opts}</select></div>`;
}
const inputmode = f.type === "number"? ' inputmode="decimal"': "";
return `<div class="settingField"><label for="lv-${f.key}">${f.label}</label>` +
`<input type="${f.type}" id="lv-${f.key}" class="lvInput selectOnFocus" value="${lvEsc(v)}"${inputmode}` +
`${f.min!= null? ` min="${f.min}"`: ""}${f.max!= null? ` max="${f.max}"`: ""}${f.step? ` step="${f.step}"`: ""}></div>`;
}).join("");
lvAttachSelectOnFocus(form);
}

function lvReadSettingsForm() {
const s = lvClone(lvSettings);
for (const f of LV_FIELDS) {
const el = document.getElementById("lv-" + f.key);
if (!el) continue;
if (f.type === "checkbox") s[f.key] = el.checked;
else if (f.key === "holesCount" || f.key === "cutLimit") s[f.key] = Number(el.value);
else if (f.type === "number") s[f.key] = el.value.trim() === ""? NaN: Number(el.value);
else s[f.key] = el.value;
}
return s;
}

function lvShowMessages(errors, warnings) {
const box = document.getElementById("lvMessages");
const parts = [];
errors.forEach((e) => parts.push(`<p class="error">⚠ ${lvEsc(e)}</p>`));
warnings.forEach((w) => parts.push(`<p class="lvWarning">注意: ${lvEsc(w)}</p>`));
box.innerHTML = parts.join("");
}

function lvApplySettingsFromForm() {
const draft = lvReadSettingsForm();
const { errors, warnings} = lvValidateSettings(draft);
lvShowMessages(errors, warnings);
if (errors.length) return false;
const scope = document.getElementById("lvApplyScope").value;
const holesChanged = draft.holesCount!== lvSettings.holesCount;
lvSettings = draft;
lvEnsureHoles();
lvHoles.forEach((hole, i) => {
if (scope === "all" || holesChanged || i > lvCurrentHole) {
hole.settings = lvClone(draft);
}
});
lvSaveState();
lvRenderAll();
return true;
}

function lvRenderPlayersAndFirstTeam() {
lvSyncPlayerNamesFromRoster();
const roster = lvRoster();
const names = document.getElementById("lvPlayerNames");
names.innerHTML = lvPlayerIds.map((id, i) => {
const options = [`<option value="" ${!id ? "selected" : ""}>未選択</option>`]
.concat(roster.map((p) =>
`<option value="${lvEsc(p.id)}" ${p.id === id ? "selected" : ""}>${lvEsc(p.name)}</option>`))
.join("");
const display = id
? `<span class="lvSelectedName">選択中：${lvEsc(lvPlayers[i])}</span>`
: `<span class="lvSelectedName lvNotSelected">未選択</span>`;
return `<div class="lvPlayerSelectRow">
<span class="lvSlotLabel">${i + 1}人目</span>
<select class="lvSelect" aria-label="ラスベガス参加者${i + 1}の選択" onchange="lvSelectPlayer(${i}, this.value)">${options}</select>
${display}
</div>`;
}).join("");
const guide = document.getElementById("lvRosterGuide");
if (roster.length < 4) {
guide.innerHTML = `<p class="lvWarning">⚠ 登録済み参加者が${roster.length}人しかいません。ラスベガスには4人必要です。</p>
<button type="button" class="secondary" onclick="switchMode('players')">「参加者」タブで登録する</button>`;
} else if (lvSelectedCount() < 4) {
guide.innerHTML = `<p class="lvWarning">⚠ ラスベガスの参加者を4人選択してください（現在${lvSelectedCount()}人）。</p>`;
} else {
guide.innerHTML = "";
}
const sel = document.getElementById("lvFirstPartner");
sel.innerHTML = [1, 2, 3].map((partner) => {
const rest = [1, 2, 3].filter((i) => i !== partner);
const label = `${lvPlayers[0]}＋${lvPlayers[partner]} vs ${lvPlayers[rest[0]]}＋${lvPlayers[rest[1]]}`;
return `<option value="${partner}" ${partner === lvFirstPartner ? "selected" : ""}>${lvEsc(label)}</option>`;
}).join("");
const cur = document.getElementById("lvCurrentHole");
cur.innerHTML = lvHoles.map((_, i) =>
`<option value="${i}" ${i === lvCurrentHole ? "selected" : ""}>${i + 1}ホール目</option>`).join("");
}

function lvSelectPlayer(slot, id) {
const nextId = id || null;
if (nextId) {
const otherSlot = lvPlayerIds.indexOf(nextId);
if (otherSlot >= 0 && otherSlot !== slot) {
// すでに選ばれている人を選んだらスロット同士を入れ替える
lvPlayerIds[otherSlot] = lvPlayerIds[slot];
}
}
lvPlayerIds[slot] = nextId;
lvSyncPlayerNamesFromRoster();
lvSaveState();
lvRenderPlayersAndFirstTeam();
lvRenderHolesAndSummary();
if (typeof renderPlayers === "function") renderPlayers();
if (typeof renderFinalSummary === "function") renderFinalSummary();
}
function lvAddParticipantFromGuide() {
switchMode("players");
}

function lvSetFirstPartner(value) {
lvFirstPartner = Number(value);
lvSaveState();
lvRenderHolesAndSummary();
}
function lvSetCurrentHole(value) {
lvCurrentHole = Number(value);
lvSaveState();
}

function lvPairingOptions(selectedPartner) {
return [1, 2, 3].map((partner) => {
const rest = [1, 2, 3].filter((i) => i!== partner);
const label = `${lvPlayers[0]}＋${lvPlayers[partner]} vs ${lvPlayers[rest[0]]}＋${lvPlayers[rest[1]]}`;
return `<option value="${partner}" ${partner === selectedPartner? "selected": ""}>${lvEsc(label)}</option>`;
}).join("");
}

function lvDetailText(d) {
if (!d.complete) return d.note;
if (!d.teams) return d.note;
const lines = [];
const teamLabel = (t) => t.map((p) => lvPlayers[p]).join("＋");
lines.push(`${teamLabel(d.teams[0])}：${d.teamNumbers[0]}`);
lines.push(`${teamLabel(d.teams[1])}：${d.teamNumbers[1]}`);
lines.push(`基本ポイント：${d.basePoints}`);
d.multipliers.forEach((m) => lines.push(`${m.label}：×${m.value}`));
lines.push(`適用倍率：×${d.appliedMultiplier}`);
if (d.capApplied) lines.push(`上限適用：${d.pointsBeforeCap} → ${d.finalPoints}ポイント`);
lines.push(`最終ポイント：${d.finalPoints}`);
lines.push(d.playerPoints.map((p, i) => `${lvPlayers[i]} ${lvFmt(p)}pt`).join(" / "));
if (d.note) lines.push(d.note);
return lines.join("\n");
}

/* 組分けの長押し入れ替え */
function lvTeamChipsHtml(d, holeIndex) {
if (!d.teams) return "";
const positionOf = (player) => d.order ? d.order.indexOf(player) + 1 : null;
const chip = (player) => {
const selected = lvSwapSelection &&
lvSwapSelection.holeIndex === holeIndex && lvSwapSelection.player === player;
const pos = positionOf(player);
return `<button type="button" class="lvNameChip${selected ? " lvNameChipSelected" : ""}"
data-lv-hole="${holeIndex}" data-lv-player="${player}"
aria-pressed="${selected ? "true" : "false"}"
aria-label="${lvEsc(lvPlayers[player])}（${pos ? pos + "番手" : "番手未定"}）。長押しで入れ替え対象に選択">${pos ? pos + "番手 " : ""}${lvEsc(lvPlayers[player])}</button>`;
};
const selectedHere = lvSwapSelection && lvSwapSelection.holeIndex === holeIndex;
return `<div class="lvTeamChips">
<div class="lvTeamLine"><span class="lvTeamLabel">チームA</span>${d.teams[0].map(chip).join("")}</div>
<div class="lvTeamLine"><span class="lvTeamLabel">チームB</span>${d.teams[1].map(chip).join("")}</div>
<p class="lvSwapHint">${selectedHere
? `${lvEsc(lvPlayers[lvSwapSelection.player])} を選択中。入れ替えたい相手の名前をタップしてください。`
: "名前を長押しすると選択でき、別の名前をタップするとチームと番手を入れ替えます。"}</p>
${selectedHere ? `<button type="button" class="secondary lvSwapCancel" onclick="lvCancelSwap()">入れ替えをキャンセル</button>` : ""}
${d.hasOverride ? `<button type="button" class="secondary lvSwapCancel" onclick="lvClearHoleOverride(${holeIndex})">このホールの手動入れ替えを解除して自動組分けに戻す</button>` : ""}
</div>`;
}
function lvCancelSwap() {
lvSwapSelection = null;
lvRenderHolesAndSummary();
}
function lvClearHoleOverride(holeIndex) {
delete lvHoles[holeIndex].teamsOverride;
delete lvHoles[holeIndex].orderOverride;
lvSwapSelection = null;
lvSaveState();
lvRenderHolesAndSummary();
if (typeof renderFinalSummary === "function") renderFinalSummary();
}
function lvSwapPlayersInHole(holeIndex, a, b) {
const firstTeams = lvPairingFromPartner(lvFirstPartner);
const { details } = lvCompute(lvHoles, firstTeams);
const detail = details[holeIndex];
if (!detail || !detail.teams || !detail.order) return false;
const swapped = lvSwapInOrderAndTeams(detail.order, detail.teams, a, b);
lvHoles[holeIndex].orderOverride = swapped.order;
lvHoles[holeIndex].teamsOverride = swapped.teams;
lvSwapSelection = null;
lvSaveState();
lvRenderHolesAndSummary();
if (typeof renderFinalSummary === "function") renderFinalSummary();
return true;
}
function lvHandleSwapTap(holeIndex, player) {
if (!lvSwapSelection) return;
if (lvSwapSelection.holeIndex !== holeIndex) {
lvSwapSelection = null;
lvRenderHolesAndSummary();
return;
}
if (lvSwapSelection.player === player) {
lvCancelSwap();
return;
}
lvSwapPlayersInHole(holeIndex, lvSwapSelection.player, player);
}
function lvAttachSwapHandlers(root) {
root.querySelectorAll(".lvNameChip").forEach((chipEl) => {
const holeIndex = Number(chipEl.dataset.lvHole);
const player = Number(chipEl.dataset.lvPlayer);
let timer = null;
let startX = 0;
let startY = 0;
const clearTimer = () => {
if (timer) { clearTimeout(timer); timer = null; }
};
chipEl.addEventListener("pointerdown", (event) => {
startX = event.clientX;
startY = event.clientY;
clearTimer();
timer = setTimeout(() => {
timer = null;
lvSwapSelection = { holeIndex: holeIndex, player: player };
lvSuppressSwapClickUntil = Date.now() + 700;
if (navigator.vibrate) navigator.vibrate(30);
lvRenderHolesAndSummary();
}, 500);
});
chipEl.addEventListener("pointermove", (event) => {
if (Math.abs(event.clientX - startX) > 12 || Math.abs(event.clientY - startY) > 12) {
clearTimer();
}
});
["pointerup", "pointercancel", "pointerleave"].forEach((type) => {
chipEl.addEventListener(type, clearTimer);
});
chipEl.addEventListener("contextmenu", (event) => event.preventDefault());
chipEl.addEventListener("click", () => {
if (Date.now() < lvSuppressSwapClickUntil) return;
lvHandleSwapTap(holeIndex, player);
});
});
}

let lvViewHole = 0;
let lvSelectedScorePlayer = 0;

function lvNextScorePlayer(playerIndex) {
return Math.min(3, playerIndex + 1);
}
function lvApplyKeypadScore(holeIndex, playerIndex, value) {
if (!Number.isInteger(value) || value < 1 || value > 9) return null;
lvHoles[holeIndex].scores[playerIndex] = value;
return lvNextScorePlayer(playerIndex);
}
function lvSelectHole(holeIndex) {
lvViewHole = Math.min(Math.max(0, holeIndex), lvHoles.length - 1);
lvCurrentHole = lvViewHole;
const firstEmpty = lvHoles[lvViewHole].scores.findIndex((s) => s == null);
lvSelectedScorePlayer = firstEmpty >= 0 ? firstEmpty : 0;
lvSaveState();
lvRenderHolesAndSummary();
const cur = document.getElementById("lvCurrentHole");
if (cur) cur.value = String(lvCurrentHole);
}
function lvSelectScorePlayer(playerIndex) {
lvSelectedScorePlayer = playerIndex;
lvRenderHolesAndSummary();
}
function lvKeypadInput(value) {
const next = lvApplyKeypadScore(lvViewHole, lvSelectedScorePlayer, value);
if (next == null) return;
lvSelectedScorePlayer = next;
lvShowMessages([], []);
lvSaveState();
lvRenderHolesAndSummary();
}
function lvKeypadClear() {
lvHoles[lvViewHole].scores[lvSelectedScorePlayer] = null;
lvSaveState();
lvRenderHolesAndSummary();
}

function lvRenderHolesAndSummary() {
lvEnsureHoles();
lvViewHole = Math.min(Math.max(0, lvViewHole), lvHoles.length - 1);
const firstTeams = lvPairingFromPartner(lvFirstPartner);
const { details, totals} = lvCompute(lvHoles, firstTeams);
const container = document.getElementById("lvHoles");
const i = lvViewHole;
const d = details[i];
const hole = lvHoles[i];
const holeChips = details.map((hd, hi) => {
const done = hd.complete && hd.teams;
return `<button type="button" class="lvHoleChip${hi === i ? " lvHoleChipActive" : ""}"
aria-pressed="${hi === i ? "true" : "false"}" onclick="lvSelectHole(${hi})">${hi + 1}H${done ? `<span class="lvHoleChipPts">${lvFmt(hd.finalPoints)}pt</span>` : ""}</button>`;
}).join("");
const teamOf = (p) => {
if (!d.teams) return "";
return d.teams[0].includes(p) ? "チームA" : "チームB";
};
const scoreCells = lvPlayers.map((name, p) => {
const raw = hole.scores[p];
const cappedNote = raw != null && d.capped[p] !== raw ? `カット後 ${d.capped[p]}` : "";
const pos = d.order ? d.order.indexOf(p) + 1 : null;
return `<button type="button" class="lvScoreCell${p === lvSelectedScorePlayer ? " lvScoreCellSelected" : ""}"
aria-pressed="${p === lvSelectedScorePlayer ? "true" : "false"}"
aria-label="${lvEsc(name)}のスコア${raw == null ? "未入力" : raw}。タップして選択"
onclick="lvSelectScorePlayer(${p})">
<span class="lvScoreCellTeam">${teamOf(p)}${pos ? ` ・ ${pos}番手` : ""}</span>
<span class="lvScoreCellName">${lvEsc(name)}</span>
<span class="lvScoreCellValue">${raw == null ? "−" : raw}</span>
${cappedNote ? `<span class="lvCapped">${cappedNote}</span>` : ""}
</button>`;
}).join("");
const keypad = [1,2,3,4,5,6,7,8,9].map((n) =>
`<button type="button" class="lvKeyButton" aria-label="${n}打" onclick="lvKeypadInput(${n})">${n}</button>`).join("") +
`<button type="button" class="lvKeyButton lvKeyClear" onclick="lvKeypadClear()">消す</button>`;
const manualTeam = d.settings.teamMode === "manual" && i > 0
? `<div class="settingField"><label>このホールの組分け</label>
<select class="lvSelect" onchange="lvSetManualPartner(${i},this.value)">${lvPairingOptions(hole.manualPartner || 1)}</select></div>`
: "";
const halfLabel = lvHoles.length === 18 ? (i < 9 ? "前半" : "後半") : "";
container.innerHTML = `
<div class="lvHoleChips" role="group" aria-label="ホール選択">${holeChips}</div>
<div class="card lvHole lvCurrentHoleCard">
<div class="lvCurrentHoleHead">
<span class="lvHalfLabel">${halfLabel}</span>
<span class="lvCurrentHoleNo">${i + 1}H</span>
<span class="lvCurrentHolePts">${d.complete && d.teams ? lvFmt(d.finalPoints) + "pt" : ""}</span>
</div>
${lvTeamChipsHtml(d, i)}
<div class="lvScoreGrid">${scoreCells}</div>
<p class="lvKeypadHint">${lvEsc(lvPlayers[lvSelectedScorePlayer])} のスコアを入力（最大9）</p>
<div class="lvKeypad">${keypad}</div>
<div class="lvHoleNav">
<button type="button" class="secondary" ${i === 0 ? "disabled" : ""} onclick="lvSelectHole(${i - 1})">← 前のホール</button>
<button type="button" class="primary" ${i === lvHoles.length - 1 ? "disabled" : ""} onclick="lvSelectHole(${i + 1})">次のホール →</button>
</div>
<details class="lvDetailFold">
<summary>計算根拠・このホールの設定</summary>
${manualTeam}
<div class="settingField"><label>このホールの手動倍率（1で無効）</label>
<input type="number" class="lvInput selectOnFocus" inputmode="decimal" min="0" step="0.5"
value="${hole.manualMultiplier}" onchange="lvSetManualMultiplier(${i},this.value)"></div>
<pre class="lvDetail">${lvEsc(lvDetailText(d))}</pre>
<p class="lvCumulative">累計: ${d.cumulativePoints.map((p, idx) => `${lvPlayers[idx]} ${lvFmt(p)}pt`).join(" / ")}</p>
</details>
</div>`;
const activeChip = container.querySelector(".lvHoleChipActive");
if (activeChip && activeChip.scrollIntoView) {
activeChip.scrollIntoView({ block: "nearest", inline: "center" });
}
lvAttachSelectOnFocus(container);
lvAttachSwapHandlers(container);

const summary = document.getElementById("lvSummary");
const row = (label, points, yen) =>
`<div class="resultRow"><span>${label}</span><span>${points.map((p, idx) => `${lvEsc(lvPlayers[idx])} ${lvFmt(p)}pt（${lvFmt(yen[idx])}円）`).join("<br>")}</span></div>`;
const payments = totals.payments.length
? totals.payments.map((pay) =>
`<div class="payment">${lvEsc(lvPlayers[pay.from])} → ${lvEsc(lvPlayers[pay.to])}　<strong>${pay.amount.toLocaleString("ja-JP")}円</strong></div>`).join("")
: `<div class="empty">支払いはありません</div>`;
summary.innerHTML =
row("前半", totals.frontPoints, totals.frontYen) +
(lvHoles.length === 18? row("後半", totals.backPoints, totals.backYen): "") +
row("合計", totals.totalPoints, totals.totalYen) +
`<h3>支払い（最小化）</h3>${payments}`;

const lines = ["⛳ ラスベガス清算結果", ""];
details.forEach((hd) => { lines.push(``, lvDetailText(hd), "");});
lines.push("前半: " + totals.frontPoints.map((p, idx) => `${lvPlayers[idx]} ${lvFmt(p)}pt`).join(" / "));
if (lvHoles.length === 18) lines.push("後半: " + totals.backPoints.map((p, idx) => `${lvPlayers[idx]} ${lvFmt(p)}pt`).join(" / "));
lines.push("合計: " + totals.totalPoints.map((p, idx) => `${lvPlayers[idx]} ${lvFmt(p)}pt（${lvFmt(totals.totalYen[idx])}円）`).join(" / "), "", "支払い:");
if (totals.payments.length === 0) lines.push("支払いはありません");
totals.payments.forEach((pay) => lines.push(`${lvPlayers[pay.from]} → ${lvPlayers[pay.to]}　${pay.amount.toLocaleString("ja-JP")}円`));
lvLastResultText = lines.join("\n");
if (typeof renderFinalSummary === "function") renderFinalSummary();
}

function lvSetScore(holeIndex, playerIndex, rawValue) {
const raw = String(rawValue).trim();
if (raw === "") {
lvHoles[holeIndex].scores[playerIndex] = null;
} else {
const value = Number(raw);
if (!Number.isInteger(value) || value < 1 || value > 9) {
lvShowMessages([`スコアは1〜9の整数で入力してください（最大9）。`], []);
lvRenderHolesAndSummary();
return;
}
lvHoles[holeIndex].scores[playerIndex] = value;
}
lvShowMessages([], []);
lvSaveState();
lvRenderHolesAndSummary();
}
function lvChangeScore(holeIndex, playerIndex, delta) {
const current = lvHoles[holeIndex].scores[playerIndex];
const next = current == null? (delta > 0? 4: null): Math.min(9, Math.max(1, current + delta));
lvHoles[holeIndex].scores[playerIndex] = next;
lvSaveState();
lvRenderHolesAndSummary();
}
function lvSetManualPartner(holeIndex, value) {
lvHoles[holeIndex].manualPartner = Number(value);
lvSaveState();
lvRenderHolesAndSummary();
}
function lvSetManualMultiplier(holeIndex, rawValue) {
const value = Number(rawValue);
if (!Number.isFinite(value) || value <= 0) {
lvShowMessages(["手動倍率は0より大きい数で入力してください。"], []);
lvRenderHolesAndSummary();
return;
}
lvHoles[holeIndex].manualMultiplier = value;
lvShowMessages([], []);
lvSaveState();
lvRenderHolesAndSummary();
}

function lvRenderPresets() {
const list = lvLoadPresets();
const sel = document.getElementById("lvPresetSelect");
const current = sel.value;
sel.innerHTML = list.map((p) => `<option value="${lvEsc(p.id)}">${lvEsc(p.name)}</option>`).join("");
if (list.some((p) => p.id === current)) sel.value = current;
}
function lvSelectedPreset() {
const id = document.getElementById("lvPresetSelect").value;
return lvLoadPresets().find((p) => p.id === id) || null;
}
function lvLoadPreset() {
const preset = lvSelectedPreset();
if (!preset) return;
lvSettings = Object.assign(lvDefaultSettings(), lvClone(preset.settings));
lvEnsureHoles();
const scope = document.getElementById("lvApplyScope").value;
lvHoles.forEach((hole, i) => {
if (scope === "all" || i > lvCurrentHole) hole.settings = lvClone(lvSettings);
});
lvSaveState();
lvRenderAll();
}
function lvPresetNameFromInput(fallback) {
const name = document.getElementById("lvPresetName").value.trim();
return name || fallback;
}
function lvSavePresetAsNew() {
const draft = lvReadSettingsForm();
const { errors, warnings} = lvValidateSettings(draft);
lvShowMessages(errors, warnings);
if (errors.length) return;
const list = lvLoadPresets();
const preset = { id: "p" + Date.now(), name: lvPresetNameFromInput(`プリセット${list.length + 1}`), settings: draft};
list.push(preset);
lvSavePresets(list);
lvRenderPresets();
document.getElementById("lvPresetSelect").value = preset.id;
}
function lvOverwritePreset() {
const preset = lvSelectedPreset();
if (!preset) return;
const draft = lvReadSettingsForm();
const { errors, warnings} = lvValidateSettings(draft);
lvShowMessages(errors, warnings);
if (errors.length) return;
const list = lvLoadPresets().map((p) => p.id === preset.id
? { id: p.id, name: lvPresetNameFromInput(p.name), settings: draft}: p);
lvSavePresets(list);
lvRenderPresets();
document.getElementById("lvPresetSelect").value = preset.id;
}
function lvDuplicatePreset() {
const preset = lvSelectedPreset();
if (!preset) return;
const list = lvLoadPresets();
const copy = { id: "p" + Date.now(), name: preset.name + " のコピー", settings: lvClone(preset.settings)};
list.push(copy);
lvSavePresets(list);
lvRenderPresets();
document.getElementById("lvPresetSelect").value = copy.id;
}
function lvDeletePreset() {
const preset = lvSelectedPreset();
if (!preset) return;
const list = lvLoadPresets().filter((p) => p.id!== preset.id);
lvSavePresets(list);
lvRenderPresets();
}
function lvOpenResetDialog() {
const dialog = document.getElementById("lvResetDialog");
if (!dialog) return;
if (typeof dialog.showModal === "function") {
if (!dialog.open) dialog.showModal();
} else {
dialog.setAttribute("open", "");
}
}
function lvCloseResetDialog() {
const dialog = document.getElementById("lvResetDialog");
if (!dialog) return;
if (typeof dialog.close === "function" && dialog.open) dialog.close();
else dialog.removeAttribute("open");
}
function lvAfterReset() {
lvSwapSelection = null;
lvCurrentHole = 0;
lvViewHole = 0;
lvSelectedScorePlayer = 0;
lvSaveState();
lvRenderAll();
if (typeof renderFinalSummary === "function") renderFinalSummary();
// 1ホール目の組分け選択から始められるよう設定を開いて表示する
const fold = document.querySelector("#lvMode details.foldCard");
if (fold) fold.open = true;
const firstPartner = document.getElementById("lvFirstPartner");
if (firstPartner && typeof firstPartner.scrollIntoView === "function") {
firstPartner.scrollIntoView({ behavior: "smooth", block: "center" });
}
}
function lvResetScoresOnly() {
lvCloseResetDialog();
lvEnsureHoles();
lvHoles = lvResetHolesScores(lvHoles);
lvAfterReset();
}
function lvResetLasVegasAll() {
lvCloseResetDialog();
lvSettings = lvDefaultSettings();
lvFirstPartner = 3;
lvHoles = [];
lvEnsureHoles();
lvAfterReset();
const presetSelect = document.getElementById("lvPresetSelect");
if (presetSelect && Array.from(presetSelect.options).some((o) => o.value === "initial")) {
presetSelect.value = "initial";
}
}
function lvResetRound() {
lvOpenResetDialog();
}
async function lvCopyResult() {
const status = document.getElementById("lvCopyStatus");
try {
await navigator.clipboard.writeText(lvLastResultText);
status.textContent = "結果をコピーしました。";
} catch (e) {
const textarea = document.createElement("textarea");
textarea.value = lvLastResultText;
textarea.style.position = "fixed";
textarea.style.opacity = "0";
document.body.appendChild(textarea);
textarea.select();
let copied = false;
try { copied = document.execCommand("copy");} catch (err) { copied = false;}
document.body.removeChild(textarea);
status.textContent = copied? "結果をコピーしました。": "コピーできませんでした。結果を長押しして選択してください。";
}
}

function lvAttachSelectOnFocus(root) {
root.querySelectorAll(".selectOnFocus").forEach((input) => {
if (input.dataset.lvSelectAttached) return;
input.dataset.lvSelectAttached = "1";
let justFocused = false;
input.addEventListener("focus", () => {
justFocused = true;
setTimeout(() => input.select(), 0);
setTimeout(() => { justFocused = false;}, 500);
});
input.addEventListener("mouseup", (event) => {
if (justFocused) { event.preventDefault(); justFocused = false;}
});
});
}

function lvRenderAll() {
lvEnsureHoles();
lvRenderSettingsForm();
lvRenderPlayersAndFirstTeam();
lvRenderPresets();
lvRenderHolesAndSummary();
}

function switchMode(mode) {
document.getElementById("playersMode").classList.toggle("hidden", mode !== "players");
document.getElementById("chipMode").classList.toggle("hidden", mode !== "chip");
document.getElementById("lvMode").classList.toggle("hidden", mode !== "lasvegas");
document.getElementById("finalMode").classList.toggle("hidden", mode !== "final");
document.getElementById("tabPlayers").classList.toggle("activeTab", mode === "players");
document.getElementById("tabChip").classList.toggle("activeTab", mode === "chip");
document.getElementById("tabLasVegas").classList.toggle("activeTab", mode === "lasvegas");
document.getElementById("tabFinal").classList.toggle("activeTab", mode === "final");
if (mode === "players" && typeof renderPlayers === "function") renderPlayers();
if (mode === "chip") {
if (typeof renderChipRosterSummary === "function") renderChipRosterSummary();
if (!document.getElementById("chipScreen").classList.contains("hidden") &&
typeof renderChipInputs === "function") renderChipInputs();
}
if (mode === "lasvegas") lvSyncRosterNames();
if (mode === "final" && typeof renderFinalSummary === "function") renderFinalSummary();
}

if (typeof document!== "undefined") {
lvLoadState();
lvRenderAll();
if (typeof renderPlayers === "function") renderPlayers();
if (typeof renderChipRosterSummary === "function") renderChipRosterSummary();
if (typeof renderFinalSummary === "function") renderFinalSummary();
}
