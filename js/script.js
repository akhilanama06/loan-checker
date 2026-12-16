const $ = id => document.getElementById(id);
const num = id => Number($(id).value);
const rupees = n => "₹" + Math.round(n).toLocaleString("en-IN");

// ---------- Business logic ----------
function checkEligibility({ salary, score, existingEmi, age }) {
  const reasons = [];
  if (!(salary > 30000)) reasons.push("Insufficient income: salary must be above ₹30,000.");
  if (!(score > 700)) reasons.push("Low creditworthiness: credit score must be above 700.");
  if (!(existingEmi < 20000)) reasons.push("High existing obligations: current EMI must be below ₹20,000.");
  if (!(age >= 21)) reasons.push("Minimum age requirement: you must be at least 21.");
  const approved = reasons.length === 0;
  return {
    approved, reasons,
    amount: approved ? salary * 20 : 0,
    risk: !approved ? "High" : score >= 750 ? "Low" : "Medium"
  };
}

function analyzeScore(score) {
  if (score >= 750) return { band: "Excellent", tone: "good", tips: ["Keep paying every bill on time.", "Compare lenders and ask for a lower interest rate.", "Check your credit report once a year for errors."] };
  if (score >= 650) return { band: "Good", tone: "warn", tips: ["Pay EMIs and card bills before the due date.", "Keep card usage below 30% of your limit.", "Avoid applying for several loans at once."] };
  return { band: "Poor", tone: "bad", tips: ["Clear overdue payments first.", "Reduce existing debts before taking new credit.", "Keep card usage below 30% of your limit."] };
}

function calculateEmi(principal, annualRate, months) {
  const r = annualRate / 12 / 100;
  if (r === 0) return principal / months;
  const f = Math.pow(1 + r, months);
  return principal * r * f / (f - 1);
}

// ---------- UI helpers ----------
function show(tone, html) {
  const box = $("result");
  box.className = "glass result " + tone;
  box.innerHTML = html;
  box.hidden = false;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const list = items => "<ul>" + items.map(i => `<li>${i}</li>`).join("") + "</ul>";

// ---------- Claude AI (through the local Java server) ----------
async function askClaude(prompt) {
  const res = await fetch("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CONFIG.MODEL,
      max_tokens: 2000,
      system: "You are a financial guidance assistant for users in India. Reply in simple English, plain text without markdown, under 150 words. Do not promise loan approval.",
      messages: [{ role: "user", content: prompt }]
    })
  });
  if (!res.ok) throw new Error("AI unavailable (" + res.status + ")");
  const data = await res.json();
  const text = data.content.filter(c => c.type === "text").map(c => c.text).join("\n");
  if (!text) throw new Error("Empty AI reply");
  return text;
}

let latestRequest = 0;
async function addAdvice(prompt, fallback) {
  const id = ++latestRequest;
  const div = document.createElement("div");
  div.className = "ai";
  div.textContent = "Claude AI is analysing…";
  $("result").appendChild(div);
  try {
    const text = await askClaude(prompt);
    if (id === latestRequest) div.textContent = "Claude AI advice:\n" + text;
  } catch (e) {
    console.warn(e);
    div.textContent = "Built-in tip (Claude AI is not connected):\n" + fallback;
  }
}

// ---------- Google Sheets ----------
function saveToSheet(record) {
  if (!CONFIG.SHEETS_URL) return;
  // no-cors: Apps Script does not send CORS headers, so the reply cannot be read
  fetch(CONFIG.SHEETS_URL, { method: "POST", mode: "no-cors", body: JSON.stringify(record) })
    .catch(e => console.warn("Sheet save failed", e));
}

// ---------- Page handlers ----------
function onSubmit(formId, handler) {
  const form = $(formId);
  if (form) form.addEventListener("submit", e => { e.preventDefault(); handler(); });
}

onSubmit("eligibilityForm", () => {
  const input = { salary: num("salary"), score: num("score"), existingEmi: num("existingEmi"), age: num("age") };
  const r = checkEligibility(input);
  show(r.approved ? "good" : "bad",
    `<h2>${r.approved ? "Approved ✅" : "Rejected ❌"}</h2><p>Risk level: <b>${r.risk}</b></p>` +
    (r.approved ? `<p>Eligible loan amount</p><p class="big">${rupees(r.amount)}</p>` : list(r.reasons)));
  saveToSheet({ name: $("name").value.trim(), ...input, status: r.approved ? "Approved" : "Rejected", risk: r.risk, amount: r.amount });
  // The applicant's name is not sent to the AI
  addAdvice(
    `Monthly salary ₹${input.salary}, credit score ${input.score}, existing EMI ₹${input.existingEmi}, age ${input.age}. Result: ${r.approved ? "eligible for " + rupees(r.amount) : "rejected: " + r.reasons.join(" ")}. Explain the result and give next steps.`,
    r.approved ? "Borrow only what you need and keep total EMIs within about 40% of your salary." : "Work on the points listed above, then check again.");
});

onSubmit("creditForm", () => {
  const score = num("score");
  const r = analyzeScore(score);
  show(r.tone, `<p>Your score</p><p class="big">${score} · ${r.band}</p>${list(r.tips)}`);
  addAdvice(`My credit score is ${score} (${r.band}). How can I improve or maintain it?`, "Timely repayment and low credit usage matter the most.");
});

onSubmit("emiForm", () => {
  const p = num("principal"), rate = num("rate"), n = num("months");
  const emi = calculateEmi(p, rate, n);
  show("good", `<p>Monthly EMI</p><p class="big">${rupees(emi)}</p><p>Loan: ${rupees(p)} at ${rate}% for ${n} months<br>Total interest: ${rupees(emi * n - p)}<br>Total payment: ${rupees(emi * n)}</p>`);
  addAdvice(`Loan ₹${p} at ${rate}% yearly for ${n} months, EMI ${rupees(emi)}. Suggest ways to reduce the cost.`, "A shorter tenure or part-prepayment usually reduces total interest.");
});

onSubmit("tipsForm", async () => {
  const button = document.querySelector("#tipsForm button");
  button.disabled = true;
  show("", "<h2>Your tips</h2>");
  await addAdvice($("question").value.trim(),
    "Save an emergency fund of 3 to 6 months of expenses, pay bills on time, and keep total EMIs within about 40% of income.");
  button.disabled = false;
});
