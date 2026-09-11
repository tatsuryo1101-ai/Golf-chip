let players = [
  { name: "Aさん" },
  { name: "Bさん" },
  { name: "Cさん" },
  { name: "Dさん" }
];

function renderPlayers() {
  const container = document.getElementById("players");

  container.innerHTML = "";

  players.forEach((player, index) => {

    const div = document.createElement("div");
    div.className = "player";

    div.innerHTML = `
      <input
        type="text"
        value="${player.name}"
        placeholder="参加者名"
        oninput="players[${index}].name = this.value"
      >

      <button
        class="remove"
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
    name: `参加者${players.length + 1}`
  });

  renderPlayers();
}


function removePlayer(index) {

  if (players.length <= 2) {
    alert("参加者は2人以上必要です。");
    return;
  }

  players.splice(index, 1);

  renderPlayers();
}


function goToChips() {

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


function renderChipInputs() {

  const container = document.getElementById("chipInputs");

  container.innerHTML = "";

  players.forEach((player, index) => {

    const row = document.createElement("div");

    row.className = "chipRow";

    row.innerHTML = `
      <strong>${player.name}</strong>

      <input
        type="number"
        id="good-${index}"
        value="0"
        min="0"
      >

      <input
        type="number"
        id="bad-${index}"
        value="0"
        min="0"
      >
    `;

    container.appendChild(row);
  });
}


function calculate() {

  const rate =
    Number(document.getElementById("rate").value);

  const goodMultiplier =
    Number(document.getElementById("goodMultiplier").value);

  const badMultiplier =
    Number(document.getElementById("badMultiplier").value);

  const goodValue = rate * goodMultiplier;
  const badValue = rate * badMultiplier;

  const net = players.map(() => 0);

  const goodCounts = [];
  const badCounts = [];

  players.forEach((player, index) => {

    goodCounts.push(
      Number(document.getElementById(`good-${index}`).value) || 0
    );

    badCounts.push(
      Number(document.getElementById(`bad-${index}`).value) || 0
    );

  });


  /*
   * GOOD
   *
   * GOODチップ1枚につき、
   * 行動した本人以外の全員から
   * goodValueを受け取る
   */

  players.forEach((player, actor) => {

    for (let i = 0; i < goodCounts[actor]; i++) {

      players.forEach((other, payer) => {

        if (actor !== payer) {

          net[actor] += goodValue;
          net[payer] -= goodValue;

        }

      });

    }

  });


  /*
   * BAD
   *
   * BADチップ1枚につき、
   * 行動した本人が
   * 他の全員へbadValueを支払う
   */

  players.forEach((player, actor) => {

    for (let i = 0; i < badCounts[actor]; i++) {

      players.forEach((other, receiver) => {

        if (actor !== receiver) {

          net[actor] -= badValue;
          net[receiver] += badValue;

        }

      });

    }

  });


  showResults(net);

  showPayments(net);
}


function showResults(net) {

  const container = document.getElementById("results");

  container.innerHTML = "";

  players.forEach((player, index) => {

    const value = net[index];

    const row = document.createElement("div");

    row.className = "resultRow";

    const sign = value >= 0 ? "+" : "";

    row.innerHTML = `
      <span>${player.name}</span>
      <span class="${value >= 0 ? "plus" : "minus"}">
        ${sign}${value.toLocaleString()}円
      </span>
    `;

    container.appendChild(row);

  });

  document.getElementById("chipScreen")
    .classList.add("hidden");

  document.getElementById("resultScreen")
    .classList.remove("hidden");
}


function showPayments(net) {

  const container = document.getElementById("payments");

  container.innerHTML = "";

  /*
   * 支払者と受取者を分離
   */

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
   * 大きい金額から順番にマッチング
   */

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);


  let d = 0;
  let c = 0;

  while (d < debtors.length && c < creditors.length) {

    const debtor = debtors[d];
    const creditor = creditors[c];

    const amount =
      Math.min(debtor.amount, creditor.amount);

    const row = document.createElement("div");

    row.className = "payment";

    row.innerHTML = `
      ${players[debtor.index].name}
      → 
      ${players[creditor.index].name}
     　
      <strong>${amount.toLocaleString()}円</strong>
    `;

    container.appendChild(row);

    debtor.amount -= amount;
    creditor.amount -= amount;

    if (debtor.amount === 0) d++;
    if (creditor.amount === 0) c++;

  }


  if (container.innerHTML === "") {

    container.innerHTML =
      `<div class="empty">支払いはありません</div>`;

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

}


function newGame() {

  document.getElementById("resultScreen")
    .classList.add("hidden");

  document.getElementById("setupScreen")
    .classList.remove("hidden");

}


renderPlayers();
