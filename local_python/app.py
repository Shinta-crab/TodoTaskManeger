# -*- coding: utf-8 -*-
"""
Task Decomposer Local Backend (Python + Flask)
SPDX-License-Identifier: Apache-2.0
"""

import os
import sys
import json
from datetime import datetime, timedelta
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# Try importing necessary packages
try:
    from flask import Flask, request, jsonify, send_from_directory
    from flask_cors import CORS
    import pandas as pd
    import openpyxl
    import google.generativeai as genai
except ImportError as e:
    print(f"Missing dependency: {e.name}. Please run: pip install -r requirements.txt")
    sys.exit(1)

app = Flask(__name__, static_folder="../dist")
CORS(app)  # Enable Cross-Origin Resource Sharing for local development

EXCEL_PATH = os.path.join(os.getcwd(), "../tasks.xlsx") if os.path.exists("../tsconfig.json") else os.path.join(os.getcwd(), "tasks.xlsx")

# Set up Gemini
gemini_key = os.getenv("GEMINI_API_KEY")
if gemini_key:
    genai.configure(api_key=gemini_key)
else:
    print("WARNING: GEMINI_API_KEY environment variable is not set. AI Decomposition will fall back to static simulation.")

# -----------------------------------------------------------------------------
# Data Loader and Saver (Excel Sync via Pandas & Openpyxl)
# -----------------------------------------------------------------------------

def save_to_excel(data):
    try:
        # Create Excel sheets using pandas
        with pd.ExcelWriter(EXCEL_PATH, engine='openpyxl') as writer:
            # 1. Epics Sheet
            epics_df = pd.DataFrame([{
                "ID": e.get("id", ""),
                "タイトル": e.get("title", ""),
                "詳細説明": e.get("description", ""),
                "期日": e.get("dueDate", ""),
                "ステータス": e.get("status", "not_started"),
                "進捗率": int(e.get("progress", 0)),
                "作成日時": e.get("createdAt", "")
            } for e in data.get("epics", [])])
            if epics_df.empty:
                epics_df = pd.DataFrame(columns=["ID", "タイトル", "詳細説明", "期日", "ステータス", "進捗率", "作成日時"])
            epics_df.to_excel(writer, sheet_name="Epics", index=False)

            # 2. Subtasks Sheet
            subs_df = pd.DataFrame([{
                "ID": s.get("id", ""),
                "親タスクID": s.get("epicId", ""),
                "タイトル": s.get("title", ""),
                "期日": s.get("dueDate", ""),
                "ステータス": s.get("status", "not_started"),
                "進捗率": int(s.get("progress", 0)),
                "作成日時": s.get("createdAt", "")
            } for s in data.get("subtasks", [])])
            if subs_df.empty:
                subs_df = pd.DataFrame(columns=["ID", "親タスクID", "タイトル", "期日", "ステータス", "進捗率", "作成日時"])
            subs_df.to_excel(writer, sheet_name="Subtasks", index=False)

            # 3. Settings Sheet
            settings = data.get("settings", {})
            settings_df = pd.DataFrame([{
                "通知用メールアドレス": settings.get("email", ""),
                "1週間前通知": "ON" if settings.get("alertOneWeek") else "OFF",
                "3日前通知": "ON" if settings.get("alertThreeDays") else "OFF",
                "1日前通知": "ON" if settings.get("alertOneDay") else "OFF"
            }])
            settings_df.to_excel(writer, sheet_name="Settings", index=False)

            # 4. Logs Sheet
            logs_df = pd.DataFrame([{
                "ID": l.get("id", ""),
                "送信日時": l.get("timestamp", ""),
                "送信先": l.get("email", ""),
                "対象タスク": l.get("taskTitle", ""),
                "タスク種類": l.get("taskType", "Epic"),
                "残り日数": int(l.get("daysBefore", 0)),
                "送信状況": l.get("status", "simulated"),
                "メッセージ内容": l.get("message", "")
            } for l in data.get("logs", [])])
            if logs_df.empty:
                logs_df = pd.DataFrame(columns=["ID", "送信日時", "送信先", "対象タスク", "タスク種類", "残り日数", "送信状況", "メッセージ内容"])
            logs_df.to_excel(writer, sheet_name="Logs", index=False)

        print(f"Data saved successfully to Local Excel: {EXCEL_PATH}")
        return True
    except Exception as e:
        print(f"Failed to save data to Excel: {e}")
        return False

def load_from_excel():
    if not os.path.exists(EXCEL_PATH):
        # Return basic placeholder structure if Excel doesn't exist yet
        return {
            "epics": [],
            "subtasks": [],
            "settings": {
                "email": "skani1117@gmail.com",
                "alertOneWeek": True,
                "alertThreeDays": True,
                "alertOneDay": True
            },
            "logs": []
        }

    try:
        # Load sheets with Pandas
        xls = pd.ExcelFile(EXCEL_PATH, engine='openpyxl')
        
        # Epics
        epics = []
        if "Epics" in xls.sheet_names:
            df = xls.parse("Epics").fillna("")
            for _, row in df.iterrows():
                epics.append({
                    "id": str(row.get("ID", "")),
                    "title": str(row.get("タイトル", row.get("Title", ""))),
                    "description": str(row.get("詳細説明", row.get("Description", ""))),
                    "dueDate": str(row.get("期日", row.get("Due Date", ""))),
                    "status": str(row.get("ステータス", row.get("Status", "not_started"))),
                    "progress": int(row.get("進捗率", row.get("Progress", 0))),
                    "createdAt": str(row.get("作成日時", row.get("Created At", "")))
                })

        # Subtasks
        subtasks = []
        if "Subtasks" in xls.sheet_names:
            df = xls.parse("Subtasks").fillna("")
            for _, row in df.iterrows():
                subtasks.append({
                    "id": str(row.get("ID", "")),
                    "epicId": str(row.get("親タスクID", row.get("Parent ID", ""))),
                    "title": str(row.get("タイトル", row.get("Title", ""))),
                    "dueDate": str(row.get("期日", row.get("Due Date", ""))),
                    "status": str(row.get("ステータス", row.get("Status", "not_started"))),
                    "progress": int(row.get("進捗率", row.get("Progress", 0))),
                    "createdAt": str(row.get("作成日時", row.get("Created At", "")))
                })

        # Settings
        settings = {
            "email": "skani1117@gmail.com",
            "alertOneWeek": True,
            "alertThreeDays": True,
            "alertOneDay": True
        }
        if "Settings" in xls.sheet_names:
            df = xls.parse("Settings").fillna("")
            if not df.empty:
                row = df.iloc[0]
                settings = {
                    "email": str(row.get("通知用メールアドレス", row.get("Notification Email", "skani1117@gmail.com"))),
                    "alertOneWeek": str(row.get("1週間前通知", row.get("Alert One Week", "ON"))) in ["ON", "True", "true", "yes"],
                    "alertThreeDays": str(row.get("3日前通知", row.get("Alert Three Days", "ON"))) in ["ON", "True", "true", "yes"],
                    "alertOneDay": str(row.get("1日前通知", row.get("Alert One Day", "ON"))) in ["ON", "True", "true", "yes"]
                }

        # Logs
        logs = []
        if "Logs" in xls.sheet_names:
            df = xls.parse("Logs").fillna("")
            for _, row in df.iterrows():
                logs.append({
                    "id": str(row.get("ID", "")),
                    "timestamp": str(row.get("送信日時", row.get("Timestamp", ""))),
                    "email": str(row.get("送信先", row.get("Email", ""))),
                    "taskTitle": str(row.get("対象タスク", row.get("Task Title", ""))),
                    "taskType": str(row.get("タスク種類", row.get("Type", "Epic"))),
                    "daysBefore": int(row.get("残り日数", row.get("Days Before", 0))),
                    "status": str(row.get("送信状況", row.get("Status", "simulated"))),
                    "message": str(row.get("メッセージ内容", row.get("Message", "")))
                })

        return {"epics": epics, "subtasks": subtasks, "settings": settings, "logs": logs}
    except Exception as e:
        print(f"Error loading Excel file in python: {e}")
        return {"epics": [], "subtasks": [], "settings": {}, "logs": []}

# -----------------------------------------------------------------------------
# Local Emailer (via SMTP or Mock)
# -----------------------------------------------------------------------------

def send_local_email(to_email, task_title, task_type, due_date, days_before):
    smtp_user = os.getenv("SMTP_USER")
    smtp_pass = os.getenv("SMTP_PASS")
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))

    subject = f"【期日{days_before}日前警告】「{task_title}」の締め切りが近づいています"
    body = f"""
タスク管理パーソナルアシスタントよりお知らせします。

あなたの設定した「{task_title}」の期日まで、あと 【 {days_before} 日 】となりました。

■ 対象タスク: {task_title} ({'大項目' if task_type == 'Epic' else '小項目'})
■ 完了予定期日: {due_date}

焦る必要はありません。
大目標を「今日5分だけでできる超カンタンな最初の一歩」に切り崩して、
目の前の1ステップだけに取り組みましょう！応援しています。
    """.strip()

    if not smtp_user or not smtp_pass:
        simulated_msg = f"【シミュレーション】{to_email} 宛に「{task_title}」の{days_before}日前警告メールをモック送信しました。"
        return {"success": True, "simulated": True, "message": simulated_msg}

    try:
        msg = MIMEMultipart()
        msg['From'] = f"Task Decomposer <{smtp_user}>"
        msg['To'] = to_email
        msg['Subject'] = subject
        msg.attach(MIMEText(body, 'plain', 'utf-8'))

        server = smtplib.SMTP(smtp_host, smtp_port)
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.sendmail(smtp_user, to_email, msg.as_string())
        server.quit()

        return {"success": True, "simulated": False, "message": f"実送信完了: {to_email} 宛に警告メールを送信しました。"}
    except Exception as e:
        return {"success": False, "simulated": False, "message": f"SMTP送信エラー: {str(e)}"}

# -----------------------------------------------------------------------------
# API Route Controllers
# -----------------------------------------------------------------------------

@app.route("/api/tasks", methods=["GET"])
def get_tasks():
    return jsonify(load_from_excel())

@app.route("/api/tasks", methods=["POST"])
def post_tasks():
    data = request.json
    if not data:
        return jsonify({"error": "Missing JSON payload"}), 400
    success = save_to_excel(data)
    return jsonify({"success": success})

@app.route("/api/claude/decompose", methods=["POST"])
def decompose():
    payload = request.json or {}
    title = payload.get("title")
    description = payload.get("description", "")

    if not title:
        return jsonify({"error": "Title is required"}), 400

    # =========================================================================
    # 【APIキー設定メモ】
    # Claudeを使用したタスク細分化を有効にするには、Anthropic APIキーが必要です。
    # - AI Studio上：画面左下の「Secrets」メニューから「ANTHROPIC_API_KEY」を追加してください。
    # - ローカル実行時：プロジェクトのルートに「.env」ファイルを作成し、
    #   以下のように記述して保存してください（.env.exampleをコピーすると簡単です）：
    #   ANTHROPIC_API_KEY="あなたのAnthropic APIキー(sk-ant-...)"
    # =========================================================================
    anthropic_key = os.getenv("ANTHROPIC_API_KEY")
    if not anthropic_key:
        # APIキーが設定されていない場合のフォールバック（動作確認・デモ用シミュレーションデータ）
        mock_subs = [
            {"title": f"【開発ステップ1】 {title} の準備と資料集め", "relativeDays": 2},
            {"title": f"【開発ステップ2】 最初の3行やラフ構成を書き出す", "relativeDays: ": 4},
            {"title": f"【開発ステップ3】 全体像の50%をとりあえず形にする", "relativeDays": 7},
            {"title": f"【開発ステップ4】 細部の仕上げとクオリティ調整", "relativeDays": 9}
        ]
        return jsonify({"subtasks": mock_subs, "simulated": True})

    try:
        import urllib.request
        import json

        url = "https://api.anthropic.com/v1/messages"
        headers = {
            "x-api-key": anthropic_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json"
        }
        
        system_prompt = """あなたは「タスク細分化」「スケジューリング」の専門支援パーソナルアシスタントです。
ユーザーはタスク管理と日付の間隔を掴むことが非常に苦手です。
提案するサブタスクは、極力ハードルが低く具体的で、行動しやすいものにしてください（例:「本を開く」「最初の3行を書く」など）。
必ず 'relativeDays'（今日から数えた完了推奨日数。1以上の整数）を含めてください。
最終出力は必ず以下のJSONフォーマットに準拠し、余計な説明やMarkdownの装飾（```jsonなど）を一切含めず、純粋なJSONオブジェクトのみを返却してください：
{
  "subtasks": [
    {
      "title": "小項目のタイトル（具体的で行動しやすい表現）",
      "relativeDays": 3
    }
  ]
}"""

        desc_str = description if description else "特になし"
        user_content = f'大項目タスク: "{title}"\n詳細説明: "{desc_str}"\n\nこの大目標を、タスク管理や日付の計画が非常に苦手なユーザーが、今すぐ自発的に取り組めるほど実行ハードルの低い具体的な「小項目タスク（サブタスク）」に細分化してください。\n今日を「Day 0」として、何日後に完了すべきか（相対的な日数：1以上の整数）を合わせて提案してください。\n完了期限に向けて順番に割り振った、3〜6個程度のマイルストーンを設計してください。'

        data = {
            "model": "claude-3-opus-20240229",
            "max_tokens": 4000,
            "system": system_prompt,
            "messages": [
                {"role": "user", "content": user_content}
            ]
        }
        
        req_data = json.dumps(data).encode("utf-8")
        req = urllib.request.Request(url, data=req_data, headers=headers, method="POST")
        
        with urllib.request.urlopen(req) as response:
            res_body = response.read().decode("utf-8")
            res_json = json.loads(res_body)
            text_content = res_json["content"][0]["text"].strip()
            
            # Clean markdown codeblocks if Claude outputs them
            if "```" in text_content:
                text_content = text_content.replace("```json", "").replace("```", "").strip()
                
            decomposed = json.loads(text_content)
            return jsonify(decomposed)
    except Exception as e:
        print(f"Claude Python API Error: {e}")
        return jsonify({"error": f"Decomposition failed: {str(e)}"}), 500

@app.route("/api/notify/check", methods=["POST"])
def check_notifications():
    data = load_from_excel()
    today_str = datetime.now().strftime("%Y-%m-%d")
    today = datetime.strptime(today_str, "%Y-%m-%d")

    settings = data.get("settings", {})
    current_logs = data.get("logs", [])
    new_logs = []
    trigger_count = 0

    to_email = settings.get("email", "skani1117@gmail.com")
    alert_1w = settings.get("alertOneWeek", True)
    alert_3d = settings.get("alertThreeDays", True)
    alert_1d = settings.get("alertOneDay", True)

    def is_already_notified(task_id, days):
        return any(
            log.get("taskTitle") == task_id and 
            int(log.get("daysBefore", 0)) == days and 
            log.get("timestamp", "").startswith(today_str)
            for log in current_logs
        )

    # 1. Check Epics
    for epic in data.get("epics", []):
        if epic.get("status") == "completed":
            continue
        try:
            due = datetime.strptime(epic.get("dueDate", ""), "%Y-%m-%d")
            days_left = (due - today).days

            should_notify = False
            if days_left == 7 and alert_1w: should_notify = True
            if days_left == 3 and alert_3d: should_notify = True
            if days_left == 1 and alert_1d: should_notify = True

            if should_notify and not is_already_notified(epic.get("id"), days_left):
                res = send_local_email(to_email, epic.get("title"), "Epic", epic.get("dueDate"), days_left)
                trigger_count += 1
                new_logs.insert(0, {
                    "id": f"log-py-{int(datetime.now().timestamp())}",
                    "timestamp": datetime.now().isoformat(),
                    "email": to_email,
                    "taskTitle": epic.get("title"),
                    "taskType": "Epic",
                    "daysBefore": days_left,
                    "status": "simulated" if res.get("simulated") else ("sent" if res.get("success") else "failed"),
                    "message": res.get("message")
                })
        except Exception:
            continue

    # 2. Check Subtasks
    for sub in data.get("subtasks", []):
        if sub.get("status") == "completed":
            continue
        try:
            due = datetime.strptime(sub.get("dueDate", ""), "%Y-%m-%d")
            days_left = (due - today).days

            should_notify = False
            if days_left == 7 and alert_1w: should_notify = True
            if days_left == 3 and alert_3d: should_notify = True
            if days_left == 1 and alert_1d: should_notify = True

            if should_notify and not is_already_notified(sub.get("id"), days_left):
                res = send_local_email(to_email, sub.get("title"), "Subtask", sub.get("dueDate"), days_left)
                trigger_count += 1
                new_logs.insert(0, {
                    "id": f"log-py-{int(datetime.now().timestamp())}",
                    "timestamp": datetime.now().isoformat(),
                    "email": to_email,
                    "taskTitle": sub.get("title"),
                    "taskType": "Subtask",
                    "daysBefore": days_left,
                    "status": "simulated" if res.get("simulated") else ("sent" if res.get("success") else "failed"),
                    "message": res.get("message")
                })
        except Exception:
            continue

    if new_logs:
        data["logs"] = new_logs + current_logs
        save_to_excel(data)

    return jsonify({
        "success": True,
        "triggeredAlerts": trigger_count,
        "newLogs": new_logs
    })

# Serve built production front-end assets directly
@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path):
    dist_dir = os.path.join(app.root_path, "../dist")
    if path != "" and os.path.exists(os.path.join(dist_dir, path)):
        return send_from_directory(dist_dir, path)
    else:
        return send_from_directory(dist_dir, "index.html")

if __name__ == "__main__":
    print("----------------------------------------------------------------")
    print("  Task Decomposer Local Server running on http://127.0.0.1:3000")
    print("----------------------------------------------------------------")
    app.run(host="127.0.0.1", port=3000, debug=True)
