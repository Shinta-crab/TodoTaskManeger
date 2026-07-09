/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import XLSX from "xlsx";
import nodemailer from "nodemailer";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { AppDataState, TaskEpic, TaskSubtask, NotificationSettings, NotificationLog, TaskStatus } from "./src/types";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

const EXCEL_PATH = path.join(process.cwd(), "tasks.xlsx");

// Default Notification settings
const defaultSettings: NotificationSettings = {
  email: "skani1117@gmail.com",
  alertOneWeek: true,
  alertThreeDays: true,
  alertOneDay: true,
};

// Initialize Gemini API
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// ---------------------------------------------------------
// Excel Data Handlers
// ---------------------------------------------------------

function saveToExcel(data: AppDataState) {
  try {
    const wb = XLSX.utils.book_new();

    // 1. Epics Sheet
    const epicsRows = data.epics.map((e) => ({
      "ID": e.id,
      "タイトル": e.title,
      "詳細説明": e.description,
      "期日": e.dueDate,
      "ステータス": e.status,
      "進捗率": e.progress,
      "作成日時": e.createdAt,
    }));
    const epicsWs = XLSX.utils.json_to_sheet(epicsRows);
    XLSX.utils.book_append_sheet(wb, epicsWs, "Epics");

    // 2. Subtasks Sheet
    const subtasksRows = data.subtasks.map((s) => ({
      "ID": s.id,
      "親タスクID": s.epicId,
      "タイトル": s.title,
      "期日": s.dueDate,
      "ステータス": s.status,
      "進捗率": s.progress,
      "作成日時": s.createdAt,
    }));
    const subtasksWs = XLSX.utils.json_to_sheet(subtasksRows);
    XLSX.utils.book_append_sheet(wb, subtasksWs, "Subtasks");

    // 3. Settings Sheet
    const settingsRows = [
      {
        "通知用メールアドレス": data.settings.email,
        "1週間前通知": data.settings.alertOneWeek ? "ON" : "OFF",
        "3日前通知": data.settings.alertThreeDays ? "ON" : "OFF",
        "1日前通知": data.settings.alertOneDay ? "ON" : "OFF",
      },
    ];
    const settingsWs = XLSX.utils.json_to_sheet(settingsRows);
    XLSX.utils.book_append_sheet(wb, settingsWs, "Settings");

    // 4. Logs Sheet
    const logsRows = data.logs.map((l) => ({
      "ID": l.id,
      "送信日時": l.timestamp,
      "送信先": l.email,
      "対象タスク": l.taskTitle,
      "タスク種類": l.taskType,
      "残り日数": l.daysBefore,
      "送信状況": l.status,
      "メッセージ内容": l.message,
    }));
    const logsWs = XLSX.utils.json_to_sheet(logsRows);
    XLSX.utils.book_append_sheet(wb, logsWs, "Logs");

    XLSX.writeFile(wb, EXCEL_PATH);
    console.log("Successfully saved tasks to Excel:", EXCEL_PATH);
  } catch (error) {
    console.error("Failed to save data to Excel:", error);
  }
}

function loadFromExcel(): AppDataState {
  if (!fs.existsSync(EXCEL_PATH)) {
    // Generate initial demo data if Excel does not exist
    const demoDateOffset = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return d.toISOString().split("T")[0];
    };

    const initialData: AppDataState = {
      epics: [
        {
          id: "epic-demo-1",
          title: "仕事のプレゼン資料を作成する",
          description: "来期の営業戦略に関するプレゼンテーション。スライド構成からデザイン、リハーサルまでを含む。",
          dueDate: demoDateOffset(10), // 10 days later
          status: "in_progress",
          progress: 25,
          createdAt: new Date().toISOString(),
        },
        {
          id: "epic-demo-2",
          title: "健康診断の再検査を予約する",
          description: "最寄りの提携クリニックに連絡し、再検査の予約を取り、必要な問診票を記入する。",
          dueDate: demoDateOffset(3), // 3 days later
          status: "not_started",
          progress: 0,
          createdAt: new Date().toISOString(),
        }
      ],
      subtasks: [
        {
          id: "sub-demo-1",
          epicId: "epic-demo-1",
          title: "全体のアジェンダ・構成案をまとめる",
          dueDate: demoDateOffset(2),
          status: "completed",
          progress: 100,
          createdAt: new Date().toISOString(),
        },
        {
          id: "sub-demo-2",
          epicId: "epic-demo-1",
          title: "各スライドのテキスト原稿を作成する",
          dueDate: demoDateOffset(5),
          status: "in_progress",
          progress: 50,
          createdAt: new Date().toISOString(),
        },
        {
          id: "sub-demo-3",
          epicId: "epic-demo-1",
          title: "スライドのデザイン調整とグラフ挿入",
          dueDate: demoDateOffset(8),
          status: "not_started",
          progress: 0,
          createdAt: new Date().toISOString(),
        },
        {
          id: "sub-demo-4",
          epicId: "epic-demo-2",
          title: "クリニックの診察スケジュール確認＆電話予約",
          dueDate: demoDateOffset(1),
          status: "not_started",
          progress: 0,
          createdAt: new Date().toISOString(),
        }
      ],
      settings: defaultSettings,
      logs: [
        {
          id: "log-demo-1",
          timestamp: new Date().toISOString(),
          email: "skani1117@gmail.com",
          taskTitle: "クリニックの診察スケジュール確認＆電話予約",
          taskType: "Subtask",
          daysBefore: 1,
          status: "simulated",
          message: "【シミュレーション通知】「クリニックの診察スケジュール確認＆電話予約」の完了予定日(1日前)が近づいています。期日: " + demoDateOffset(1),
        }
      ],
    };
    saveToExcel(initialData);
    return initialData;
  }

  try {
    const workbook = XLSX.readFile(EXCEL_PATH);

    // Parse Epics
    const epicsSheet = workbook.Sheets["Epics"];
    const epicsRows: any[] = epicsSheet ? XLSX.utils.sheet_to_json(epicsSheet) : [];
    const epics: TaskEpic[] = epicsRows.map((row) => ({
      id: String(row["ID"] || ""),
      title: String(row["タイトル"] || row["Title"] || ""),
      description: String(row["詳細説明"] || row["Description"] || ""),
      dueDate: String(row["期日"] || row["Due Date"] || ""),
      status: (row["ステータス"] || row["Status"] || "not_started") as TaskStatus,
      progress: Number(row["進捗率"] ?? row["Progress"] ?? 0),
      createdAt: String(row["作成日時"] || row["Created At"] || new Date().toISOString()),
    }));

    // Parse Subtasks
    const subtasksSheet = workbook.Sheets["Subtasks"];
    const subtasksRows: any[] = subtasksSheet ? XLSX.utils.sheet_to_json(subtasksSheet) : [];
    const subtasks: TaskSubtask[] = subtasksRows.map((row) => ({
      id: String(row["ID"] || ""),
      epicId: String(row["親タスクID"] || row["Parent ID"] || ""),
      title: String(row["タイトル"] || row["Title"] || ""),
      dueDate: String(row["期日"] || row["Due Date"] || ""),
      status: (row["ステータス"] || row["Status"] || "not_started") as TaskStatus,
      progress: Number(row["進捗率"] ?? row["Progress"] ?? 0),
      createdAt: String(row["作成日時"] || row["Created At"] || new Date().toISOString()),
    }));

    // Parse Settings
    const settingsSheet = workbook.Sheets["Settings"];
    const settingsRows: any[] = settingsSheet ? XLSX.utils.sheet_to_json(settingsSheet) : [];
    let settings = { ...defaultSettings };
    if (settingsRows.length > 0) {
      const row = settingsRows[0];
      settings = {
        email: String(row["通知用メールアドレス"] || row["Notification Email"] || defaultSettings.email),
        alertOneWeek: (row["1週間前通知"] || row["Alert One Week"]) === "ON" || row["Alert One Week"] === true,
        alertThreeDays: (row["3日前通知"] || row["Alert Three Days"]) === "ON" || row["Alert Three Days"] === true,
        alertOneDay: (row["1日前通知"] || row["Alert One Day"]) === "ON" || row["Alert One Day"] === true,
      };
    }

    // Parse Logs
    const logsSheet = workbook.Sheets["Logs"];
    const logsRows: any[] = logsSheet ? XLSX.utils.sheet_to_json(logsSheet) : [];
    const logs: NotificationLog[] = logsRows.map((row) => ({
      id: String(row["ID"] || ""),
      timestamp: String(row["送信日時"] || row["Timestamp"] || ""),
      email: String(row["送信先"] || row["Email"] || ""),
      taskTitle: String(row["対象タスク"] || row["Task Title"] || ""),
      taskType: (row["タスク種類"] || row["Type"] || "Epic") as "Epic" | "Subtask",
      daysBefore: Number(row["残り日数"] ?? row["Days Before"] ?? 0),
      status: (row["送信状況"] || row["Status"] || "simulated") as "sent" | "failed" | "simulated",
      message: String(row["メッセージ内容"] || row["Message"] || ""),
    }));

    return { epics, subtasks, settings, logs };
  } catch (error) {
    console.error("Failed to parse Excel file, resetting to basic defaults:", error);
    return { epics: [], subtasks: [], settings: defaultSettings, logs: [] };
  }
}

// ---------------------------------------------------------
// Mailer Service
// ---------------------------------------------------------

async function sendNotificationEmail(toEmail: string, taskTitle: string, taskType: string, dueDate: string, daysBefore: number): Promise<{ success: boolean; simulated: boolean; message: string }> {
  const subject = `【期限${daysBefore === 7 ? "1週間" : daysBefore + "日"}前アラート】「${taskTitle}」の期日が近づいています`;
  
  const textContent = `
タスク管理アシスタントよりお知らせです。

あなたの大切なタスクの期日 ${daysBefore === 7 ? "1週間前" : daysBefore + "日前"} になりました。
日付感覚が弱くても大丈夫です！今日から順序立てて少しずつ進めていきましょう。

■ 対象タスク: ${taskTitle} (${taskType === "Epic" ? "大項目" : "小項目"})
■ 完了予定期日: ${dueDate} (あと ${daysBefore} 日)

タスクを完了させるためのアドバイス:
1. タスクが大きく重たく見えたら、さらに「超簡単で5分で終わる小項目」に切り分けましょう。
2. まずはパソコンを開く、ノートを準備するなどの「最初の1アクション」だけを今やりましょう。

あなたのペースで一歩ずつ進めていきましょう！応援しています。
  `.trim();

  const htmlContent = `
    <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #fcfcfd; color: #1f2937;">
      <h2 style="color: #4f46e5; border-bottom: 2px solid #e0e7ff; padding-bottom: 12px; margin-top: 0;">🎯 タスク管理リマインダー</h2>
      <p style="font-size: 16px; line-height: 1.6;">こんにちは！タスク管理アシスタントです。</p>
      <p style="font-size: 16px; line-height: 1.6; color: #4b5563;">
        設定されたタスクの期日まで <strong>${daysBefore === 7 ? "1週間" : daysBefore + "日"}前</strong> となりました。<br>
        日付の間隔を意識できるよう、アシスタントがタイムリーにお知らせします。
      </p>
      
      <div style="background-color: #f3f4f6; border-left: 4px solid #4f46e5; padding: 16px; border-radius: 6px; margin: 20px 0;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; font-weight: bold; width: 120px; color: #374151;">対象タスク:</td>
            <td style="padding: 4px 0; color: #111827;">${taskTitle}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; font-weight: bold; color: #374151;">タスクの種類:</td>
            <td style="padding: 4px 0; color: #111827;">${taskType === "Epic" ? "大項目 (Epic)" : "小項目 (Subtask)"}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; font-weight: bold; color: #374151;">完了予定期日:</td>
            <td style="padding: 4px 0; color: #dc2626; font-weight: bold;">${dueDate} (あと ${daysBefore} 日)</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #eff6ff; padding: 16px; border-radius: 8px; margin: 20px 0;">
        <h4 style="margin: 0 0 8px 0; color: #1e40af; font-size: 15px;">💡 アシスタントからの小さなコツ</h4>
        <ul style="margin: 0; padding-left: 20px; color: #1e3a8a; font-size: 14px; line-height: 1.5;">
          <li>タスク全体が重く感じたら、さらに<strong>「5分でできる超小さなステップ」</strong>に細分化してみましょう。</li>
          <li>まずは「デスクに座る」「ファイルを開く」など、開始のための最初のアクションだけを行いましょう。</li>
        </ul>
      </div>

      <p style="font-size: 14px; color: #9ca3af; text-align: center; margin-top: 30px; border-top: 1px solid #f3f4f6; padding-top: 15px;">
        ※このメールは Task Decomposer アプリから自動送信されています。
      </p>
    </div>
  `.trim();

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
  const smtpPort = parseInt(process.env.SMTP_PORT || "587");

  if (!smtpUser || !smtpPass) {
    // Return a successful simulation if SMTP environment variables are not yet configured
    const simulatedMsg = `【シミュレーション】${toEmail} 宛に「${taskTitle}」の${daysBefore}日前通知メールの送信をデバッグ完了しました。`;
    return {
      success: true,
      simulated: true,
      message: simulatedMsg,
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: `"Task Decomposer" <${smtpUser}>`,
      to: toEmail,
      subject: subject,
      text: textContent,
      html: htmlContent,
    });

    return {
      success: true,
      simulated: false,
      message: `実送信完了: ${toEmail} 宛に「${taskTitle}」の${daysBefore}日前リマインダーを送信しました。`,
    };
  } catch (error: any) {
    console.error("Mailer send failure:", error);
    return {
      success: false,
      simulated: false,
      message: `送信失敗: ${error?.message || "原因不明のエラー"}`,
    };
  }
}

// ---------------------------------------------------------
// API Endpoints
// ---------------------------------------------------------

// GET /api/tasks: Load all data from Excel
app.get("/api/tasks", (req, res) => {
  const data = loadFromExcel();
  res.json(data);
});

// POST /api/tasks: Save all data back to Excel
app.post("/api/tasks", (req, res) => {
  const data: AppDataState = req.body;
  if (!data) {
    return res.status(400).json({ error: "Missing body data" });
  }
  saveToExcel(data);
  res.json({ success: true, message: "Tasks successfully saved to tasks.xlsx" });
});

// POST /api/claude/decompose: Break down Epic task into actionable subtasks using Claude 3 Opus
app.post("/api/claude/decompose", async (req, res) => {
  const { title, description } = req.body;
  if (!title) {
    return res.status(400).json({ error: "Title is required for decomposition" });
  }

  // =========================================================================
  // 【APIキー設定メモ】
  // Claudeを使用したタスク細分化を有効にするには、Anthropic APIキーが必要です。
  // - AI Studio上：画面左下の「Secrets」メニューから「ANTHROPIC_API_KEY」を追加してください。
  // - ローカル実行時：プロジェクトのルートに「.env」ファイルを作成し、
  //   以下のように記述して保存してください（.env.exampleをコピーすると簡単です）：
  //   ANTHROPIC_API_KEY="あなたのAnthropic APIキー(sk-ant-...)"
  // =========================================================================
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  if (!anthropicKey) {
    // APIキーが設定されていない場合のフォールバック（動作確認・デモ用シミュレーションデータ）
    console.warn("Anthropic API key is missing. Using static breakdown simulation.");
    const dummySubtasks = [
      { title: "ステップ1: 必要な情報や材料、ツールを書き出す", relativeDays: 2 },
      { title: "ステップ2: 大まかな全体設計や流れを決める", relativeDays: 4 },
      { title: "ステップ3: 最も重要または簡単なパートから手を付ける", relativeDays: 6 },
      { title: "ステップ4: 中間レビューを行い、不足点を確認する", relativeDays: 8 },
      { title: "ステップ5: 仕上げと全体の見直し、完成チェックを行う", relativeDays: 9 }
    ];
    return res.json({ subtasks: dummySubtasks, simulated: true });
  }

  try {
    const systemPrompt = `あなたは「タスク細分化」「スケジューリング」の専門支援パーソナルアシスタントです。
ユーザーはタスク管理と日付の間隔を掴むことが非常に苦手です。
提案するサブタスクは、極力ハードルが低く具体的で、行動しやすいものにしてください（例:「本を開く」「最初の3行を書く」など）。
必ず 'relativeDays'（今日から数えた完了推奨日数。1以上の整数）を含めてください。
最終出力は必ず以下のJSONフォーマットに準拠し、余計な説明やMarkdownの装飾（\`\`\`jsonなど）を一切含めず、純粋なJSONオブジェクトのみを返却してください：
{
  "subtasks": [
    {
      "title": "小項目タスクのタイトル",
      "relativeDays": 3
    }
  ]
}`;

    const userPrompt = `大項目タスク: "${title}"
詳細説明: "${description || "特になし"}"

この大項目タスクを、タスク管理や段取り、細分化が非常に苦手なユーザーでも「これならすぐに取り組める」と思えるような、具体的で実行ハードルの極めて低い「小項目タスク（サブタスク）」に細分化してください。
また、今日を「Day 0」として、何日後にそのサブタスクを完了すべきか（今日から完了推奨までの相対的な日数：1以上の整数）を提案してください。
タスクを無理なくやりきるための論理的なステップを3個から7個程度作成してください。期日は最終期限に向けて順番に段階的に割り振ってください。`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-3-opus-20240229",
        max_tokens: 4000,
        system: systemPrompt,
        messages: [
          { role: "user", content: userPrompt }
        ]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Claude API responded with status ${response.status}: ${errText}`);
    }

    const resJson = await response.json() as any;
    let text = resJson.content?.[0]?.text?.trim() || "{}";

    // Strip markdown code block wrappers if Claude includes them
    if (text.includes("```")) {
      text = text.replace(/```json/g, "").replace(/```/g, "").trim();
    }

    const decomposed = JSON.parse(text);
    res.json(decomposed);
  } catch (error: any) {
    console.error("Claude decompose failure:", error);
    res.status(500).json({ error: "Decomposition failed: " + (error?.message || error) });
  }
});

// POST /api/notify/check: Scan all pending tasks and trigger email alerts (or simulation logs) if daysLeft is 7, 3, or 1
app.post("/api/notify/check", async (req, res) => {
  const data = loadFromExcel();
  const todayStr = new Date().toISOString().split("T")[0];
  const today = new Date(todayStr);

  const settings = data.settings;
  const currentLogs = [...data.logs];
  let triggerCount = 0;
  const newLogs: NotificationLog[] = [];

  // Helper to calculate days remaining
  const getDaysDiff = (targetDateStr: string) => {
    const target = new Date(targetDateStr);
    const timeDiff = target.getTime() - today.getTime();
    return Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
  };

  // Helper to check if already notified today for the same task and timeframe
  const isAlreadyNotified = (taskId: string, daysBefore: number) => {
    return currentLogs.some(
      (log) =>
        log.taskTitle === taskId && // or title, let's compare via Title or TaskId to be safe
        log.daysBefore === daysBefore &&
        log.timestamp.startsWith(todayStr)
    );
  };

  // 1. Scan Epics
  for (const epic of data.epics) {
    if (epic.status === "completed") continue;
    const daysLeft = getDaysDiff(epic.dueDate);

    // Verify if we want notifications for this timeframe
    let shouldNotify = false;
    if (daysLeft === 7 && settings.alertOneWeek) shouldNotify = true;
    if (daysLeft === 3 && settings.alertThreeDays) shouldNotify = true;
    if (daysLeft === 1 && settings.alertOneDay) shouldNotify = true;

    if (shouldNotify && !isAlreadyNotified(epic.id, daysLeft)) {
      triggerCount++;
      const mailResult = await sendNotificationEmail(
        settings.email,
        epic.title,
        "Epic",
        epic.dueDate,
        daysLeft
      );

      const logEntry: NotificationLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        email: settings.email,
        taskTitle: epic.title,
        taskType: "Epic",
        daysBefore: daysLeft,
        status: mailResult.simulated ? "simulated" : mailResult.success ? "sent" : "failed",
        message: mailResult.message,
      };
      newLogs.push(logEntry);
    }
  }

  // 2. Scan Subtasks
  for (const sub of data.subtasks) {
    if (sub.status === "completed") continue;
    const daysLeft = getDaysDiff(sub.dueDate);

    let shouldNotify = false;
    if (daysLeft === 7 && settings.alertOneWeek) shouldNotify = true;
    if (daysLeft === 3 && settings.alertThreeDays) shouldNotify = true;
    if (daysLeft === 1 && settings.alertOneDay) shouldNotify = true;

    if (shouldNotify && !isAlreadyNotified(sub.id, daysLeft)) {
      triggerCount++;
      const mailResult = await sendNotificationEmail(
        settings.email,
        sub.title,
        "Subtask",
        sub.dueDate,
        daysLeft
      );

      const logEntry: NotificationLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        email: settings.email,
        taskTitle: sub.title,
        taskType: "Subtask",
        daysBefore: daysLeft,
        status: mailResult.simulated ? "simulated" : mailResult.success ? "sent" : "failed",
        message: mailResult.message,
      };
      newLogs.push(logEntry);
    }
  }

  // Save updated logs back to Excel
  if (newLogs.length > 0) {
    data.logs = [...newLogs, ...data.logs]; // Prepend newest logs
    saveToExcel(data);
  }

  res.json({
    success: true,
    triggeredAlerts: triggerCount,
    newLogs: newLogs,
    totalLogsCount: data.logs.length,
  });
});

// Download API for direct client file fetching
app.get("/api/excel/download", (req, res) => {
  if (fs.existsSync(EXCEL_PATH)) {
    res.setHeader("Content-Disposition", "attachment; filename=tasks.xlsx");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    fs.createReadStream(EXCEL_PATH).pipe(res);
  } else {
    res.status(404).json({ error: "Excel file not found yet. Try loading or saving tasks first." });
  }
});

// Import API for direct client file uploading
import multer from "multer";
const upload = multer({ dest: "/tmp" });
app.post("/api/excel/import", upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file was uploaded" });
  }

  try {
    // Copy file to tasks.xlsx
    fs.copyFileSync(req.file.path, EXCEL_PATH);
    fs.unlinkSync(req.file.path); // clean up tmp
    
    // Validate by reading it
    const data = loadFromExcel();
    res.json({ success: true, message: "Successfully imported Excel data!", data });
  } catch (error: any) {
    console.error("Import Excel failed:", error);
    res.status(500).json({ error: "Import failed: " + (error?.message || error) });
  }
});

// ---------------------------------------------------------
// Vite Middleware / Production Static Asset Configuration
// ---------------------------------------------------------

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Mounted Vite development middleware");
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Serving production static files from", distPath);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Background automated notification check every 1 hour (3600000 ms)
  setInterval(async () => {
    console.log("Running background automated task deadline scanning...");
    try {
      // Internal call to notify-check logic
      const todayStr = new Date().toISOString().split("T")[0];
      const data = loadFromExcel();
      const today = new Date(todayStr);
      const settings = data.settings;
      const currentLogs = [...data.logs];
      const newLogs: NotificationLog[] = [];

      const getDaysDiff = (targetDateStr: string) => {
        const target = new Date(targetDateStr);
        return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      };

      const isAlreadyNotified = (taskId: string, daysBefore: number) => {
        return currentLogs.some(
          (log) => log.taskTitle === taskId && log.daysBefore === daysBefore && log.timestamp.startsWith(todayStr)
        );
      };

      for (const epic of data.epics) {
        if (epic.status === "completed") continue;
        const daysLeft = getDaysDiff(epic.dueDate);
        let shouldNotify = (daysLeft === 7 && settings.alertOneWeek) || (daysLeft === 3 && settings.alertThreeDays) || (daysLeft === 1 && settings.alertOneDay);
        if (shouldNotify && !isAlreadyNotified(epic.id, daysLeft)) {
          const mailResult = await sendNotificationEmail(settings.email, epic.title, "Epic", epic.dueDate, daysLeft);
          newLogs.push({
            id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            timestamp: new Date().toISOString(),
            email: settings.email,
            taskTitle: epic.title,
            taskType: "Epic",
            daysBefore: daysLeft,
            status: mailResult.simulated ? "simulated" : mailResult.success ? "sent" : "failed",
            message: mailResult.message,
          });
        }
      }

      for (const sub of data.subtasks) {
        if (sub.status === "completed") continue;
        const daysLeft = getDaysDiff(sub.dueDate);
        let shouldNotify = (daysLeft === 7 && settings.alertOneWeek) || (daysLeft === 3 && settings.alertThreeDays) || (daysLeft === 1 && settings.alertOneDay);
        if (shouldNotify && !isAlreadyNotified(sub.id, daysLeft)) {
          const mailResult = await sendNotificationEmail(settings.email, sub.title, "Subtask", sub.dueDate, daysLeft);
          newLogs.push({
            id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            timestamp: new Date().toISOString(),
            email: settings.email,
            taskTitle: sub.title,
            taskType: "Subtask",
            daysBefore: daysLeft,
            status: mailResult.simulated ? "simulated" : mailResult.success ? "sent" : "failed",
            message: mailResult.message,
          });
        }
      }

      if (newLogs.length > 0) {
        data.logs = [...newLogs, ...data.logs];
        saveToExcel(data);
        console.log(`Background check completed. Triggered ${newLogs.length} notifications.`);
      }
    } catch (err) {
      console.error("Automated background notification scan error:", err);
    }
  }, 3600000);
}

startServer();
