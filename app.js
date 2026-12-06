const DATA_URL = "./data/exams.json";
const STORAGE_PREFIX = "employment-service-exam:";
const OFFICIAL_URL = "https://owinform.wdasec.gov.tw/ExamNet/owInform/PastQuestions.aspx";
const markers = ["①", "②", "③", "④"];
let exams = [];
let selectedYear = 115;
let activeExam = null;
let result = null;
let timerHandle = null;
let reviewFilter = "wrong";

const $ = (selector) => document.querySelector(selector);
const homeView = $("#home-view");
const examView = $("#exam-view");
const resultView = $("#result-view");

function storageKey(id) { return STORAGE_PREFIX + id; }
function saveProgress() {
  if (!activeExam) return;
  localStorage.setItem(storageKey(activeExam.paper.id), JSON.stringify({
    index: activeExam.index,
    answers: activeExam.answers,
    expiresAt: activeExam.expiresAt,
  }));
}
function readProgress(paper) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(paper.id)) || "null");
    if (!saved || saved.expiresAt <= Date.now()) return null;
    return saved;
  } catch (_) { return null; }
}

function renderHome() {
  const years = Array.from(new Set(exams.map((paper) => paper.year))).sort((a, b) => b - a);
  $("#paper-count").textContent = exams.length;
  $("#question-count").textContent = exams.reduce((sum, paper) => sum + paper.questionCount, 0).toLocaleString("zh-TW");
  $("#year-list").innerHTML = years.map((year) => '<button type="button" class="year-chip ' + (year === selectedYear ? "active" : "") + '" data-year="' + year + '" aria-pressed="' + (year === selectedYear) + '">' + year + " 年</button>").join("");
  const yearPapers = exams.filter((paper) => paper.year === selectedYear);
  $("#paper-select").innerHTML = yearPapers.map((paper) => {
    const saved = readProgress(paper);
    return '<option value="' + paper.id + '">' + paper.label + (saved ? "・可繼續作答" : "") + "</option>";
  }).join("");
  const selected = getSelectedPaper();
  $("#start-button").textContent = selected && readProgress(selected) ? "繼續作答" : "進入考試";
}
function getSelectedPaper() {
  return exams.find((paper) => paper.id === $("#paper-select").value) || exams.find((paper) => paper.year === selectedYear);
}
function setView(view) {
  homeView.classList.toggle("hidden", view !== "home");
  examView.classList.toggle("hidden", view !== "exam");
  resultView.classList.toggle("hidden", view !== "result");
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function startExam() {
  const paper = getSelectedPaper();
  if (!paper) return;
  const saved = readProgress(paper);
  activeExam = saved ? {
    paper,
    index: Math.min(saved.index || 0, paper.questions.length - 1),
    answers: saved.answers || {},
    expiresAt: saved.expiresAt,
  } : {
    paper,
    index: 0,
    answers: {},
    expiresAt: Date.now() + paper.timeLimitMinutes * 60 * 1000,
  };
  $("#exam-label").textContent = paper.label;
  setView("exam");
  renderQuestion();
  renderNavigator();
  tickTimer();
  clearInterval(timerHandle);
  timerHandle = setInterval(tickTimer, 1000);
  saveProgress();
}
function selectedAnswers(question) {
  return activeExam.answers[String(question.number)] || [];
}
function setAnswer(question, values) {
  activeExam.answers[String(question.number)] = values.slice().sort();
  saveProgress();
  renderNavigator();
  renderQuestion();
}
function renderQuestion() {
  const paper = activeExam.paper;
  const question = paper.questions[activeExam.index];
  const currentNumber = activeExam.index + 1;
  const selected = selectedAnswers(question);
  $("#question-type").textContent = question.type === "single" ? "單選題" : "複選題";
  $("#question-type").classList.toggle("multiple", question.type === "multiple");
  $("#question-points").textContent = question.points + " 分";
  $("#question-progress").textContent = String(currentNumber).padStart(2, "0") + " / " + paper.questionCount;
  $("#progress-fill").style.width = (currentNumber / paper.questionCount * 100) + "%";
  const graphicNote = question.hasGraphicChoice ? '<aside class="graphic-note"><span>▧</span><p>本題部分選項是原卷圖片，請先查看官方試題 PDF 再作答。</p><a href="' + encodeURI(paper.pdfPath) + '" target="_blank" rel="noreferrer">開啟本梯次原卷 PDF</a></aside>' : "";
  $("#question-area").innerHTML = graphicNote + '<h1 class="question-stem">' + escapeHtml(question.stem) + '</h1><div class="question-options">' + question.options.map((option, index) => {
    const value = index + 1;
    const checked = selected.includes(value);
    const inputType = question.type === "single" ? "radio" : "checkbox";
    return '<label class="option-label ' + (checked ? "selected" : "") + '"><input type="' + inputType + '" name="question-' + question.number + '" value="' + value + '" ' + (checked ? "checked" : "") + '><span class="option-marker">' + markers[index] + '</span><span class="option-text">' + escapeHtml(option) + "</span></label>";
  }).join("") + "</div>";
  $("#prev-button").disabled = activeExam.index === 0;
  $("#next-button").textContent = currentNumber === paper.questionCount ? "回到第 1 題" : "下一題";
  $("#question-area").querySelectorAll("input").forEach((input) => input.addEventListener("change", () => {
    const value = Number(input.value);
    if (question.type === "single") setAnswer(question, [value]);
    else {
      const next = new Set(selectedAnswers(question));
      if (input.checked) next.add(value); else next.delete(value);
      setAnswer(question, Array.from(next));
    }
  }));
}
function renderNavigator() {
  const paper = activeExam.paper;
  const answered = Object.values(activeExam.answers).filter((values) => values && values.length).length;
  $("#answered-count").textContent = answered + " / " + paper.questionCount;
  $("#question-nav").innerHTML = paper.questions.map((question, index) => {
    const divider = index === 60 ? '<span class="nav-divider" aria-hidden="true"></span>' : "";
    const done = selectedAnswers(question).length > 0;
    return divider + '<button type="button" class="nav-number ' + (done ? "answered " : "") + (index === activeExam.index ? "current" : "") + '" data-index="' + index + '" aria-label="第 ' + (index + 1) + ' 題' + (done ? "，已作答" : "，未作答") + '">' + (index + 1) + "</button>";
  }).join("");
}
function tickTimer() {
  if (!activeExam) return;
  const seconds = Math.max(0, Math.ceil((activeExam.expiresAt - Date.now()) / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  $("#timer").textContent = String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
  $("#timer").closest(".timer-box").classList.toggle("warning", seconds <= 300);
  if (seconds === 0) finishExam(true);
}
function isCorrect(question, values) {
  const selected = (values || []).slice().sort();
  return selected.length === question.answer.length && selected.every((value, index) => value === question.answer[index]);
}
function finishExam(timeUp) {
  if (!activeExam) return;
  const blankCount = activeExam.paper.questions.filter((question) => !selectedAnswers(question).length).length;
  if (!timeUp && blankCount && !window.confirm("還有 " + blankCount + " 題未作答，確定要交卷嗎？")) return;
  if (!timeUp && !window.confirm("確定交卷並查看成績嗎？交卷後不能再修改答案。")) return;
  clearInterval(timerHandle);
  const paper = activeExam.paper;
  let score = 0, singleScore = 0, multipleScore = 0, correctCount = 0;
  paper.questions.forEach((question) => {
    if (isCorrect(question, selectedAnswers(question))) {
      score += question.points;
      correctCount += 1;
      if (question.type === "single") singleScore += question.points;
      else multipleScore += question.points;
    }
  });
  result = { paper, answers: activeExam.answers, score, singleScore, multipleScore, correctCount, blankCount, timeUp };
  localStorage.removeItem(storageKey(paper.id));
  activeExam = null;
  renderResult();
  setView("result");
}
function renderResult() {
  const paper = result.paper;
  $("#result-title").textContent = paper.label + "・模擬考成績";
  $("#score-value").textContent = result.score;
  $("#score-message").textContent = result.score >= 60 ? "達到 60 分門檻" : "再練一回，會更穩。";
  $("#score-detail").textContent = (result.timeUp ? "時間到，系統已自動交卷。" : "作答已完成。") + "本回合 " + result.correctCount + " 題全對，共得 " + result.score + " 分。";
  $("#correct-count").textContent = result.correctCount + " / 80";
  $("#single-score").textContent = result.singleScore + " / 60";
  $("#multiple-score").textContent = result.multipleScore + " / 40";
  $("#blank-count").textContent = result.blankCount + " 題";
  $("#paper-archive-link").href = paper.archiveUrl;
  renderReview();
}
function renderReview() {
  const allQuestions = result.paper.questions;
  const list = reviewFilter === "all" ? allQuestions : allQuestions.filter((question) => !isCorrect(question, result.answers[String(question.number)] || []));
  $("#review-title").textContent = reviewFilter === "wrong" ? "錯題與答案" : "全部 80 題";
  document.querySelectorAll(".filter-button").forEach((button) => button.classList.toggle("active", button.dataset.filter === reviewFilter));
  if (!list.length) {
    $("#review-list").innerHTML = '<div class="review-empty">全部答對！這回合沒有錯題。</div>';
    return;
  }
  $("#review-list").innerHTML = list.map((question) => {
    const user = result.answers[String(question.number)] || [];
    const correct = isCorrect(question, user);
    const options = question.options.map((option, index) => {
      const value = index + 1;
      const isAnswer = question.answer.includes(value);
      const isUserWrong = user.includes(value) && !isAnswer;
      return '<div class="review-option ' + (isAnswer ? "is-answer " : "") + (isUserWrong ? "is-user-wrong" : "") + '"><span>' + markers[index] + '</span><span>' + escapeHtml(option) + "</span></div>";
    }).join("");
    const answerText = question.answer.map((value) => markers[value - 1]).join("、");
    const userText = user.length ? user.map((value) => markers[value - 1]).join("、") : "未作答";
    return '<article class="review-card ' + (correct ? "correct" : "") + '"><div class="review-top"><span>第 ' + question.number + " 題・" + (question.type === "single" ? "單選" : "複選") + "・" + question.points + ' 分</span><span class="review-status">' + (correct ? "答對" : "答錯") + "</span></div><h3>" + escapeHtml(question.stem) + '</h3><div class="review-options">' + options + '</div><div class="review-explanation">你的答案：' + userText + "　 正確答案：" + answerText + "</div></article>";
  }).join("");
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

$("#year-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-year]");
  if (!button) return;
  selectedYear = Number(button.dataset.year);
  renderHome();
});
$("#paper-select").addEventListener("change", () => {
  const paper = getSelectedPaper();
  $("#start-button").textContent = paper && readProgress(paper) ? "繼續作答" : "進入考試";
});
$("#start-button").addEventListener("click", startExam);
$("#prev-button").addEventListener("click", () => { if (activeExam && activeExam.index > 0) { activeExam.index -= 1; saveProgress(); renderQuestion(); renderNavigator(); } });
$("#next-button").addEventListener("click", () => { if (!activeExam) return; activeExam.index = (activeExam.index + 1) % activeExam.paper.questionCount; saveProgress(); renderQuestion(); renderNavigator(); });
$("#question-nav").addEventListener("click", (event) => { const button = event.target.closest("[data-index]"); if (button && activeExam) { activeExam.index = Number(button.dataset.index); saveProgress(); renderQuestion(); renderNavigator(); } });
$("#submit-button").addEventListener("click", () => finishExam(false));
$("#back-home").addEventListener("click", () => { clearInterval(timerHandle); activeExam = null; renderHome(); setView("home"); });
$("#result-home").addEventListener("click", () => { renderHome(); setView("home"); });
$("#review-button").addEventListener("click", () => $("#review-list").scrollIntoView({ behavior: "smooth", block: "start" }));
document.querySelectorAll(".filter-button").forEach((button) => button.addEventListener("click", () => { reviewFilter = button.dataset.filter; renderReview(); }));

fetch(DATA_URL).then((response) => {
  if (!response.ok) throw new Error("題目資料讀取失敗");
  return response.json();
}).then((data) => {
  exams = data;
  selectedYear = Math.max(...exams.map((paper) => paper.year));
  renderHome();
}).catch(() => {
  $("#home-view").innerHTML = '<div class="note-panel"><div class="note-icon">!</div><div><h3>題庫載入失敗</h3><p>請重新整理頁面，或使用本機 HTTP 網頁伺服器開啟，直接開啟 HTML 檔可能無法讀取題目資料。</p></div></div>';
});
