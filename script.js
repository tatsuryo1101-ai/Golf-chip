let players = [
{ name: "Aさん", good: 0, bad: 0},
{ name: "Bさん", good: 0, bad: 0},
{ name: "Cさん", good: 0, bad: 0},
{ name: "Dさん", good: 0, bad: 0}
];

let lastResultText = "";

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

container.innerHTML = "";

players.forEach((player, index) => {

const div = document.createElement("div");
div.className = "player";

div.innerHTML = `
<input
type="text"
value="${escapeHtml(player.name)}"
placeholder="参加者名"
aria-label="参加者${index + 1}の名前"
oninput="players[${index}].name = this.value"
>

<button
type="button"
class="remove"
aria-label="${escapeHtml(player.name)}を削除"
onclick="removePlayer(${index})"
>
×
</button>
`;

container.appendChild(div);
});
}


function addPlayer() {

players.push({
name: `参加者${players.length + 1}`,
good: 0,
bad: 0
});

renderPlayers();
}


function removePlayer(index) {

if (players.length <= 2) {
showError("setupError", "参加者は2人以上必要です。");
return;
}

players.splice(index, 1);

renderPlayers();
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

const goodValue = settings.rate * settings.goodMultiplier;
const badValue = settings.rate * settings.badMultiplier;

const net = players.map(() => 0);

/*
* GOOD
*
* GOODチップ1枚につき、
* 行動した本人以外の全員から
* goodValueを受け取る
*/

players.forEach((player, actor) => {

players.forEach((other, payer) => {

if (actor!== payer) {

net[actor] += goodValue * player.good;
net[payer] -= goodValue * player.good;

}

});

});


/*
* BAD
*
* BADチップ1枚につき、
* 行動した本人が
* 他の全員へbadValueを支払う
*/

players.forEach((player, actor) => {

players.forEach((other, receiver) => {

if (actor!== receiver) {

net[actor] -= badValue * player.bad;
net[receiver] += badValue * player.bad;

}

});

});


const payments = buildPayments(net);

showResults(net);
showPayments(payments);
lastResultText = buildResultText(settings, net, payments);
document.getElementById("copyStatus").textContent = "";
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
}

// タップ/フォーカス時に既存の数字を全選択し、そのまま打てば置き換わるようにする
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


renderPlayers();
