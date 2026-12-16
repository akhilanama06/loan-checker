// Google Sheet > Extensions > Apps Script > paste this > Deploy as Web app
function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Timestamp", "Name", "Salary", "Credit Score", "Existing EMI", "Age", "Status", "Risk", "Eligible Amount"]);
  }
  // Stops text such as "=..." from being run as a spreadsheet formula
  const safe = v => (typeof v === "string" && /^[=+\-@]/.test(v)) ? "'" + v : v;
  sheet.appendRow([new Date(), d.name, d.salary, d.score, d.existingEmi, d.age, d.status, d.risk, d.amount].map(safe));
  return ContentService.createTextOutput("OK");
}
