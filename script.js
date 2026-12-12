/* 共有参加者名簿: チップ清算とラスベガスで同じ名簿（安定ID付き）を使う */
const ROSTER_KEY = "golfChipRoster.v1";
const CHIP_SETTINGS_KEY = "golfChipSettings.v1";

function makeParticipantId() {
return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function createParticipant(name) {
return { id: makeParticipantId(), name: name, good: 0, bad: 0};
}

function renameParticipantInRoster(roster, id, name) {
const participant = roster.find((p) => p.id === id);
if (participant) participant.name = name;
return participant || null;
}

function moveParticipantInRoster(roster, index, delta) {
const target = index + delta;
if (index < 0 || index >= roster.length || target < 0 || target >= roster.length) {
return false;
}
const moved = roster.splice(index, 1)[0];
roster.splice(target, 0, moved);
return true;
}

function canRemoveParticipant(roster, id, selectedIds) {
if (roster.length <= 2) {
return { ok: false, reason: "参加者は2人以上必要です。"};
}
if (Array.isArray(selectedIds) && selectedIds.includes(id)) {
return { ok: false, reason: "ラスベガスで選択中の参加者は削除できません。先にラスベガスの選択を変更してください。"};
}
return { ok: true, reason: ""};
}

function storageGet(key) {
try {
return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
} catch (e) {
return null;
}
}

function storageSet(key, value) {
try {
if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
} catch (e) { /* 保存できない環境では無視 */ }
}

function loadRoster() {
try {
const raw = storageGet(ROSTER_KEY);
if (raw) {
const list = JSON.parse(raw);
if (Array.isArray(list) && list.length >= 2) {
return list.map((p) => ({
id: typeof p.id === "string" && p.id ? p.id : makeParticipantId(),
name: String(p.name || "参加者"),
good: Number.isInteger(p.good) && p.good >= 0 ? p.good : 0,
bad: Number.isInteger(p.bad) && p.bad >= 0 ? p.bad : 0
}));
}
}
} catch (e) { /* 壊れた保存データは初期値で開始 */ }
// 初回は、旧ラスベガス保存データの名前があればそれを名簿の初期値にする
try {
const lvRaw = storageGet("golfChipLasVegasState.v1");
if (lvRaw) {
const lvData = JSON.parse(lvRaw);
if (Array.isArray(lvData.players) && lvData.players.length === 4) {
return lvData.players.map((name) => createParticipant(String(name)));
}
}
} catch (e) { /* ignore */ }
return ["Aさん", "Bさん", "Cさん", "Dさん"].map((name) => createParticipant(name));
}

let players = loadRoster();
let lastResultText = "";
let lastFinalText = "";
let lastChipCalculated = false;
let chipSettingsState = { rate: 100, goodMultiplier: 5, badMultiplier: 3};

try {
const savedSettings = JSON.parse(storageGet(CHIP_SETTINGS_KEY) || "null");
if (savedSettings && Number.isInteger(savedSettings.rate) && savedSettings.rate >= 10 &&
Number.isInteger(savedSettings.goodMultiplier) && savedSettings.goodMultiplier >= 0 &&
Number.isInteger(savedSettings.badMultiplier) && savedSettings.badMultiplier >= 0) {
chipSettingsState = savedSettings;
}
} catch (e) { /* ignore */ }

function saveRoster() {
storageSet(ROSTER_KEY, JSON.stringify(players.map((p) => ({
id: p.id, name: p.name, good: p.good, bad: p.bad
}))));
}

function saveChipSettings() {
storageSet(CHIP_SETTINGS_KEY, JSON.stringify(chipSettingsState));
}

function getParticipant(id) {
return players.find((p) => p.id === id) || null;
}

function participantName(id) {
const participant = getParticipant(id);
return participant ? participant.name : null;
}

function computeChipNet(playersList, settings) {
const goodValue = settings.rate * settings.goodMultiplier;
const badValue = settings.rate * settings.badMultiplier;
const net = playersList.map(() => 0);
playersList.forEach((player, actor) => {
playersList.forEach((other, payer) => {
if (actor !== payer) {
net[actor] += goodValue * (player.good || 0);
net[payer] -= goodValue * (player.good || 0);
net[actor] -= badValue * (player.bad || 0);
net[payer] += badValue * (player.bad || 0);
}
});
});
return net;
}

function readChipSettingsSilent() {
if (typeof document === "undefined") return chipSettingsState;
const rate = Number(document.getElementById("rate").value);
const goodMultiplier = Number(document.getElementById("goodMultiplier").value);
const badMultiplier = Number(document.getElementById("badMultiplier").value);
if (!Number.isInteger(rate) || rate < 10 ||
!Number.isInteger(goodMultiplier) || goodMultiplier < 0 ||
!Number.isInteger(badMultiplier) || badMultiplier < 0) {
return null;
}
return { rate, goodMultiplier, badMultiplier};
}

function computeChipNetById() {
const settings = readChipSettingsSilent();
if (!settings) return null;
const net = computeChipNet(players, settings);
const byId = {};
players.forEach((player, index) => { byId[player.id] = net[index];});
return byId;
}

function buildFinalRows(rosterList, chipById, lvById) {
return rosterList.map((participant) => {
const chip = chipById[participant.id] || 0;
const lasVegas = lvById[participant.id] || 0;
return {
id: participant.id,
name: participant.name,
chip: chip,
lasVegas: lasVegas,
total: chip + lasVegas
};
});
}


function escapeHtml(text) {
return String(text)
.replace(/&/g, "&amp;")
.replace(/</g, "&lt;")
.replace(/>/g, "&gt;")
.replace(/"/g, "&quot;")
.replace(/'/g, "&#39;");
}

function showError(id, message) {
document.getElementById(id).textContent = message;
}

function readNonNegativeInteger(input, label) {
const raw = input.value.trim();

if (raw === "") {
return { error: `${label}を入力してください。`};
}

const value = Number(raw);

if (!Number.isFinite(value) || value < 0 ||!Number.isInteger(value)) {
return { error: `${label}は0以上の整数で入力してください。`};
}

return { value};
}

function validateSettings() {
const rateInput = document.getElementById("rate");
const goodInput = document.getElementById("goodMultiplier");
const badInput = document.getElementById("badMultiplier");

const rate = readNonNegativeInteger(rateInput, "レート");
if (rate.error) {
showError("setupError", rate.error);
rateInput.focus();
return null;
}
if (rate.value < 10) {
showError("setupError", "レートは10円以上で入力してください。");
rateInput.focus();
return null;
}

const goodMultiplier = readNonNegativeInteger(goodInput, "GOOD倍率");
if (goodMultiplier.error) {
showError("setupError", goodMultiplier.error);
goodInput.focus();
return null;
}

const badMultiplier = readNonNegativeInteger(badInput, "BAD倍率");
if (badMultiplier.error) {
showError("setupError", badMultiplier.error);
badInput.focus();
return null;
}

showError("setupError", "");

return {
rate: rate.value,
goodMultiplier: goodMultiplier.value,
badMultiplier: badMultiplier.value
};
}

function renderPlayers() {
const container = document.getElementById("players");
if (!container) return;

container.innerHTML = "";

players.forEach((player, index) => {
const selected = typeof lvIsParticipantSelected === "function" &&
lvIsParticipantSelected(player.id);

const div = document.createElement("div");
div.className = "player";

div.innerHTML = `
<input
type="text"
value="${escapeHtml(player.name)}"
placeholder="参加者名"
aria-label="参加者${index + 1}の名前"
oninput="renamePlayer(${index}, this.value)"
>

<button
type="button"
class="moveButton"
aria-label="${escapeHtml(player.name)}を上へ移動"
${index === 0 ? "disabled" : ""}
onclick="movePlayer(${index}, -1)"
>
↑
</button>

<button
type="button"
class="moveButton"
aria-label="${escapeHtml(player.name)}を下へ移動"
${index === players.length - 1 ? "disabled" : ""}
onclick="movePlayer(${index}, 1)"
>
↓
</button>

<button
type="button"
class="remove"
aria-label="${escapeHtml(player.name)}を削除"
onclick="removePlayer(${index})"
>
×
</button>
${selected ? '<span class="lvSelectedBadge">ラスベガス選択中</span>' : ""}
`;

container.appendChild(div);
});
}

function renderChipRosterSummary() {
const container = typeof document !== "undefined"
? document.getElementById("chipRosterSummary") : null;
if (!container) return;
const names = players.map((player) =>
`<span class="rosterChip">${escapeHtml(player.name)}</span>`).join("");
const guide = players.length < 4
? `<p class="lvWarning">⚠ 参加者が${players.length}人です。ラスベガスには4人必要なので、「参加者」タブで登録してください。</p>`
: "";
container.innerHTML =
`<p class="lvNote">登録済み ${players.length}人（変更は「参加者」タブから）</p>` +
`<div class="rosterChips">${names}</div>` + guide;
}

function refreshRosterViews() {
renderChipRosterSummary();
if (typeof document !== "undefined" &&
document.getElementById("chipInputs") &&
!document.getElementById("chipScreen").classList.contains("hidden")) {
renderChipInputs();
}
if (typeof lvSyncRosterNames === "function") lvSyncRosterNames();
renderFinalSummary();
}

function renamePlayer(index, value) {
if (!players[index]) return;
renameParticipantInRoster(players, players[index].id, value);
saveRoster();
refreshRosterViews();
}

function addPlayer() {
let suffix = players.length + 1;
while (players.some((p) => p.name === `参加者${suffix}`)) suffix++;
players.push(createParticipant(`参加者${suffix}`));
saveRoster();
showError("playersError", "");
renderPlayers();
refreshRosterViews();
}

function movePlayer(index, delta) {
if (!moveParticipantInRoster(players, index, delta)) return;
saveRoster();
showError("playersError", "");
renderPlayers();
refreshRosterViews();
}

function removePlayer(index) {
const selectedIds = typeof lvPlayerIds !== "undefined" ? lvPlayerIds : [];
const check = canRemoveParticipant(players, players[index] && players[index].id, selectedIds);
if (!check.ok) {
showError("playersError", check.reason);
return;
}
players.splice(index, 1);
saveRoster();
showError("playersError", "");
renderPlayers();
refreshRosterViews();
}

function goToChips() {

if (!validateSettings()) {
return;
}

players.forEach((player, index) => {

if (!player.name.trim()) {
player.name = `参加者${index + 1}`;
}

});
saveRoster();
renderPlayers();
refreshRosterViews();

document.getElementById("setupScreen")
.classList.add("hidden");

document.getElementById("chipScreen")
.classList.remove("hidden");

renderChipInputs();
}


function stepperHtml(index, type, label, value) {
return `
<div class="stepper">
<span class="stepperLabel">${label}</span>
<div class="stepperControls">
<button
type="button"
class="stepButton"
aria-label="${label}を1枚減らす"
onclick="changeChip(${index}, '${type}', -1)"
>−</button>
<input
type="number"
id="${type}-${index}"
value="${value}"
min="0"
step="1"
inputmode="numeric"
aria-label="${label}の枚数"
onchange="setChip(${index}, '${type}', this.value)"
>
<button
type="button"
class="stepButton"
aria-label="${label}を1枚増やす"
onclick="changeChip(${index}, '${type}', 1)"
>＋</button>
</div>
</div>
`;
}

function renderChipInputs() {

const container = document.getElementById("chipInputs");

container.innerHTML = "";

players.forEach((player, index) => {

const row = document.createElement("div");

row.className = "chipRow";

row.innerHTML = `
<strong class="chipPlayerName">${escapeHtml(player.name)}</strong>
${stepperHtml(index, "good", "GOOD", player.good)}
${stepperHtml(index, "bad", "BAD", player.bad)}
`;

container.appendChild(row);
});
}

function changeChip(index, type, delta) {
const next = Math.max(0, players[index][type] + delta);
players[index][type] = next;
document.getElementById(`${type}-${index}`).value = next;
showError("chipError", "");
saveRoster();
renderFinalSummary();
}

function setChip(index, type, rawValue) {
const raw = String(rawValue).trim();
const value = Number(raw);

if (raw === "" ||!Number.isFinite(value) || value < 0 ||!Number.isInteger(value)) {
showError("chipError", "チップの枚数は0以上の整数で入力してください。");
document.getElementById(`${type}-${index}`).value = players[index][type];
return;
}

players[index][type] = value;
showError("chipError", "");
saveRoster();
renderFinalSummary();
}

function readChipCounts() {
for (let index = 0; index < players.length; index++) {
for (const type of ["good", "bad"]) {
const input = document.getElementById(`${type}-${index}`);
const result = readNonNegativeInteger(
input,
`${players[index].name}の${type === "good"? "GOOD": "BAD"}枚数`
);

if (result.error) {
showError("chipError", result.error);
input.focus();
return false;
}

players[index][type] = result.value;
}
}

showError("chipError", "");
return true;
}


function calculate() {

const settings = validateSettings();
if (!settings ||!readChipCounts()) {
return;
}

const net = computeChipNet(players, settings);
chipSettingsState = settings;
saveChipSettings();
saveRoster();
lastChipCalculated = true;


const payments = buildPayments(net);

showResults(net);
showPayments(payments);
lastResultText = buildResultText(settings, net, payments);
document.getElementById("copyStatus").textContent = "";
renderFinalSummary();
}


function buildPayments(net) {

const debtors = [];
const creditors = [];

net.forEach((value, index) => {

if (value < 0) {

debtors.push({
index: index,
amount: -value
});

}

if (value > 0) {

creditors.push({
index: index,
amount: value
});

}

});


/*
* 大きい金額から順番にマッチングし、
* 支払い回数を減らす
*/

debtors.sort((a, b) => b.amount - a.amount);
creditors.sort((a, b) => b.amount - a.amount);


const payments = [];
let d = 0;
let c = 0;

while (d < debtors.length && c < creditors.length) {

const debtor = debtors[d];
const creditor = creditors[c];

const amount =
Math.min(debtor.amount, creditor.amount);

payments.push({
from: debtor.index,
to: creditor.index,
amount: amount
});

debtor.amount -= amount;
creditor.amount -= amount;

if (debtor.amount === 0) d++;
if (creditor.amount === 0) c++;

}

return payments;
}


function formatYen(value) {
const sign = value > 0? "+": "";
return `${sign}${value.toLocaleString("ja-JP")}円`;
}


function showResults(net) {

const container = document.getElementById("results");

container.innerHTML = "";

players.forEach((player, index) => {

const value = net[index];

const row = document.createElement("div");

row.className = "resultRow";

row.innerHTML = `
<span>${escapeHtml(player.name)}</span>
<span class="${value >= 0? "plus": "minus"}">
${formatYen(value)}
</span>
`;

container.appendChild(row);

});

document.getElementById("chipScreen")
.classList.add("hidden");

document.getElementById("resultScreen")
.classList.remove("hidden");
}


function showPayments(payments) {

const container = document.getElementById("payments");

container.innerHTML = "";

if (payments.length === 0) {

container.innerHTML =
`<div class="empty">支払いはありません</div>`;

return;

}

payments.forEach((payment) => {

const row = document.createElement("div");

row.className = "payment";

row.innerHTML = `
${escapeHtml(players[payment.from].name)}
→
${escapeHtml(players[payment.to].name)}
　
<strong>${payment.amount.toLocaleString("ja-JP")}円</strong>
`;

container.appendChild(row);

});

}


function buildResultText(settings, net, payments) {

const lines = [
"⛳ GOLF CHIP 清算結果",
`レート ${settings.rate.toLocaleString("ja-JP")}円 / GOOD ${settings.goodMultiplier}倍 / BAD ${settings.badMultiplier}倍`,
"",
""
];

players.forEach((player, index) => {
lines.push(
`${player.name}（GOOD ${player.good}枚 / BAD ${player.bad}枚）: ${formatYen(net[index])}`
);
});

lines.push("", "");

if (payments.length === 0) {
lines.push("支払いはありません");
} else {
payments.forEach((payment) => {
lines.push(
`${players[payment.from].name} → ${players[payment.to].name}　${payment.amount.toLocaleString("ja-JP")}円`
);
});
}

return lines.join("\n");
}


async function copyResult() {

const status = document.getElementById("copyStatus");

if (!lastResultText) {
status.textContent = "コピーできる結果がありません。";
return;
}

try {
await navigator.clipboard.writeText(lastResultText);
status.textContent = "結果をコピーしました。";
} catch (error) {
// クリップボードAPIが使えない環境向けのフォールバック
const textarea = document.createElement("textarea");
textarea.value = lastResultText;
textarea.style.position = "fixed";
textarea.style.opacity = "0";
document.body.appendChild(textarea);
textarea.select();

let copied = false;
try {
copied = document.execCommand("copy");
} catch (fallbackError) {
copied = false;
}

document.body.removeChild(textarea);
status.textContent = copied
? "結果をコピーしました。"
: "コピーできませんでした。結果を長押しして選択してください。";
}

}


function backToSetup() {

document.getElementById("chipScreen")
.classList.add("hidden");

document.getElementById("setupScreen")
.classList.remove("hidden");

}


function backToChips() {

document.getElementById("resultScreen")
.classList.add("hidden");

document.getElementById("chipScreen")
.classList.remove("hidden");

renderChipInputs();

}


function newGame() {

players.forEach((player) => {
player.good = 0;
player.bad = 0;
});
lastResultText = "";
lastChipCalculated = false;
saveRoster();
refreshRosterViews();

document.getElementById("resultScreen")
.classList.add("hidden");

document.getElementById("setupScreen")
.classList.remove("hidden");

}


function changeSetting(id, delta, min) {
const input = document.getElementById(id);
const current = Number(input.value);
const base = Number.isFinite(current) ? current : min;
input.value = Math.max(min, base + delta);
showError("setupError", "");
const silent = readChipSettingsSilent();
if (silent) { chipSettingsState = silent; saveChipSettings(); }
renderFinalSummary();
}

/* 最終支払い: チップ清算 + ラスベガスの合計精算 */
function renderFinalSummary() {
const container = typeof document !== "undefined"
? document.getElementById("finalSummary") : null;
if (!container) return;

const chipById = computeChipNetById();
const lvInfo = typeof lvGetFinalInfo === "function"
? lvGetFinalInfo()
: { yenById: {}, complete: false, enteredHoles: 0, totalHoles: 0, selectedCount: 0};
const rows = buildFinalRows(players, chipById || {}, lvInfo.yenById || {});
const payments = buildPayments(rows.map((row) => row.total));

const notes = [];
if (!chipById) {
notes.push("チップ清算の設定（レート・倍率）が不正なため、チップ収支は0円で表示しています。");
} else if (!lastChipCalculated && players.every((p) => !p.good && !p.bad)) {
notes.push("チップ未入力（現時点の収支で表示）");
}
if (lvInfo.selectedCount < 4) {
notes.push(`ラスベガス参加者が${lvInfo.selectedCount}人しか選択されていません（4人必要、現時点の収支で表示）`);
} else if (!lvInfo.complete) {
notes.push(`ラスベガス未完了（${lvInfo.enteredHoles}/${lvInfo.totalHoles}ホール入力済み、現時点の収支で表示）`);
}

const moneyCell = (value) =>
`<span class="${value > 0 ? "plus" : value < 0 ? "minus" : ""}">${formatYen(value)}</span>`;

const rowsHtml = rows.map((row) => `
<div class="finalRow">
<span class="finalName">${escapeHtml(row.name)}</span>
${moneyCell(row.chip)}
${moneyCell(row.lasVegas)}
${moneyCell(row.total)}
</div>`).join("");

const paymentsHtml = payments.length
? payments.map((payment) => `
<div class="payment">${escapeHtml(rows[payment.from].name)} → ${escapeHtml(rows[payment.to].name)}　<strong>${payment.amount.toLocaleString("ja-JP")}円</strong></div>`).join("")
: `<div class="empty">支払いはありません</div>`;

container.innerHTML =
notes.map((note) => `<p class="lvWarning">⚠ ${escapeHtml(note)}</p>`).join("") +
`<div class="finalRow finalHead"><span>参加者</span><span>チップ</span><span>ラスベガス</span><span>合計</span></div>` +
rowsHtml +
`<h3>支払い（合計で最小化）</h3>${paymentsHtml}`;

const lines = ["⛳ 最終支払い（チップ清算＋ラスベガス）"];
notes.forEach((note) => lines.push(`※ ${note}`));
lines.push("");
rows.forEach((row) => {
lines.push(`${row.name}: チップ ${formatYen(row.chip)} / ラスベガス ${formatYen(row.lasVegas)} / 合計 ${formatYen(row.total)}`);
});
lines.push("", "支払い:");
if (payments.length === 0) lines.push("支払いはありません");
payments.forEach((payment) => {
lines.push(`${rows[payment.from].name} → ${rows[payment.to].name}　${payment.amount.toLocaleString("ja-JP")}円`);
});
lastFinalText = lines.join("\n");
}

async function copyTextWithFallback(text, statusId) {
const status = document.getElementById(statusId);
try {
await navigator.clipboard.writeText(text);
status.textContent = "結果をコピーしました。";
} catch (error) {
const textarea = document.createElement("textarea");
textarea.value = text;
textarea.style.position = "fixed";
textarea.style.opacity = "0";
document.body.appendChild(textarea);
textarea.select();
let copied = false;
try {
copied = document.execCommand("copy");
} catch (fallbackError) {
copied = false;
}
document.body.removeChild(textarea);
status.textContent = copied
? "結果をコピーしました。"
: "コピーできませんでした。結果を長押しして選択してください。";
}
}

async function copyFinalResult() {
renderFinalSummary();
await copyTextWithFallback(lastFinalText, "finalCopyStatus");
}


// タップ/フォーカス時に既存の数字を全選択し、そのまま打てば置き換わるようにする
function attachChipSelectOnFocus() {
document.querySelectorAll(".selectOnFocus").forEach((input) => {
let justFocused = false;

input.addEventListener("focus", () => {
justFocused = true;
setTimeout(() => {
input.select();
}, 0);
setTimeout(() => {
justFocused = false;
}, 500);
});

// フォーカス直後のタップでカーソル位置が数字の左へ移動して
// 全選択が解除されるのを防ぐ
input.addEventListener("mouseup", (event) => {
if (justFocused) {
event.preventDefault();
justFocused = false;
}
});
});
}

if (typeof document !== "undefined") {
document.getElementById("rate").value = chipSettingsState.rate;
document.getElementById("goodMultiplier").value = chipSettingsState.goodMultiplier;
document.getElementById("badMultiplier").value = chipSettingsState.badMultiplier;
["rate", "goodMultiplier", "badMultiplier"].forEach((id) => {
document.getElementById(id).addEventListener("change", () => {
const silent = readChipSettingsSilent();
if (silent) { chipSettingsState = silent; saveChipSettings(); }
renderFinalSummary();
});
});
attachChipSelectOnFocus();
renderPlayers();
renderChipRosterSummary();
}

if (typeof module !== "undefined" && module.exports) {
module.exports = {
createParticipant, renameParticipantInRoster, moveParticipantInRoster, canRemoveParticipant, computeChipNet, buildFinalRows, buildPayments
};
}
