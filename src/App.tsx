/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { TaskEpic, TaskSubtask, NotificationSettings, NotificationLog, TaskStatus } from "./types";
import { GanttChart } from "./components/GanttChart";
import { TaskDecomposer } from "./components/TaskDecomposer";
import { NotificationCenter } from "./components/NotificationCenter";
import { 
  FileSpreadsheet, Upload, Download, Info, CheckCircle2, Circle, Clock, Trash2, 
  ChevronDown, ChevronUp, RefreshCw, AlertCircle, Sparkles, Terminal, FileText, Loader2,
  Pencil, Check, X
} from "lucide-react";

export default function App() {
  const [epics, setEpics] = useState<TaskEpic[]>([]);
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [settings, setSettings] = useState<NotificationSettings>({
    email: "skani1117@gmail.com",
    alertOneWeek: true,
    alertThreeDays: true,
    alertOneDay: true
  });
  const [logs, setLogs] = useState<NotificationLog[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  
  // UI States
  const [expandedEpicId, setExpandedEpicId] = useState<string | null>(null);
  const [showLocalGuide, setShowLocalGuide] = useState(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState<string>("");

  // Load all tasks from Excel back-end on mount
  const fetchTasks = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/tasks");
      if (!response.ok) {
        throw new Error("Excelデータの読み込みに失敗しました。");
      }
      const data = await response.json();
      setEpics(data.epics || []);
      setSubtasks(data.subtasks || []);
      if (data.settings) setSettings(data.settings);
      setLogs(data.logs || []);
    } catch (err: any) {
      console.error(err);
      setError("バックエンドサーバーからデータを取得できませんでした。サーバーが起動しているか確認してください。");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  // Sync state back to the Excel file via API
  const syncWithExcel = async (
    updatedEpics: TaskEpic[],
    updatedSubtasks: TaskSubtask[],
    updatedSettings: NotificationSettings = settings,
    updatedLogs: NotificationLog[] = logs
  ) => {
    try {
      const payload = {
        epics: updatedEpics,
        subtasks: updatedSubtasks,
        settings: updatedSettings,
        logs: updatedLogs
      };

      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("Excelへの同期書き込みに失敗しました。");
      }
    } catch (err: any) {
      console.error("Sync error:", err);
      alert("Excelファイルへの自動保存に失敗しました: " + err.message);
    }
  };

  // ---------------------------------------------------------
  // Handlers for Task Operations
  // ---------------------------------------------------------

  // Add a newly decomposed Epic & its Subtasks
  const handleAddEpicAndSubtasks = (
    epicTitle: string,
    epicDesc: string,
    epicDueDate: string,
    pendingSubs: { title: string; dueDate: string }[]
  ) => {
    const newEpicId = `epic-${Date.now()}`;
    const newEpic: TaskEpic = {
      id: newEpicId,
      title: epicTitle,
      description: epicDesc,
      dueDate: epicDueDate,
      status: pendingSubs.length > 0 ? "not_started" : "not_started",
      progress: 0,
      createdAt: new Date().toISOString(),
    };

    const newSubtasks: TaskSubtask[] = pendingSubs.map((sub, idx) => ({
      id: `sub-${Date.now()}-${idx}`,
      epicId: newEpicId,
      title: sub.title,
      dueDate: sub.dueDate,
      status: "not_started",
      progress: 0,
      createdAt: new Date().toISOString(),
    }));

    const nextEpics = [newEpic, ...epics];
    const nextSubtasks = [...subtasks, ...newSubtasks];

    setEpics(nextEpics);
    setSubtasks(nextSubtasks);
    
    // Autoexpand the newly added Epic
    setExpandedEpicId(newEpicId);

    // Save to server Excel
    syncWithExcel(nextEpics, nextSubtasks);
  };

  // Delete an Epic and all of its Subtasks
  const handleDeleteEpic = (epicId: string) => {
    if (!window.confirm("この大項目タスク、および紐づくすべての小項目を削除しますか？\n(Excelデータからも削除されます)")) return;

    const nextEpics = epics.filter((e) => e.id !== epicId);
    const nextSubtasks = subtasks.filter((s) => s.epicId !== epicId);

    setEpics(nextEpics);
    setSubtasks(nextSubtasks);
    if (expandedEpicId === epicId) setExpandedEpicId(null);

    syncWithExcel(nextEpics, nextSubtasks);
  };

  // Delete a single Subtask
  const handleDeleteSubtask = (subId: string, parentEpicId: string) => {
    const nextSubtasks = subtasks.filter((s) => s.id !== subId);
    
    // Recalculate parent epic progress since a subtask was deleted
    const nextEpics = epics.map((epic) => {
      if (epic.id === parentEpicId) {
        const remainingSubs = nextSubtasks.filter((s) => s.epicId === parentEpicId);
        if (remainingSubs.length === 0) {
          return { ...epic, progress: 0, status: "not_started" as TaskStatus };
        }
        const totalProgress = remainingSubs.reduce((acc, curr) => acc + curr.progress, 0);
        const avgProgress = Math.round(totalProgress / remainingSubs.length);
        const nextStatus = avgProgress === 100 
          ? "completed" as TaskStatus 
          : avgProgress > 0 
            ? "in_progress" as TaskStatus 
            : "not_started" as TaskStatus;

        return { ...epic, progress: avgProgress, status: nextStatus };
      }
      return epic;
    });

    setEpics(nextEpics);
    setSubtasks(nextSubtasks);
    syncWithExcel(nextEpics, nextSubtasks);
  };

  // Update a subtask's title
  const handleUpdateSubtaskTitle = (subId: string, newTitle: string) => {
    const nextSubtasks = subtasks.map((sub) => {
      if (sub.id === subId) {
        return { ...sub, title: newTitle };
      }
      return sub;
    });
    setSubtasks(nextSubtasks);
    syncWithExcel(epics, nextSubtasks);
  };

  const handleSaveSubtaskTitle = (subId: string) => {
    if (!editingSubtaskTitle.trim()) return;
    handleUpdateSubtaskTitle(subId, editingSubtaskTitle.trim());
    setEditingSubtaskId(null);
  };

  // Update a subtask's status (with auto parent progress recalculation)
  const handleUpdateSubtaskStatus = (subId: string, parentEpicId: string, newStatus: TaskStatus) => {
    let subProgress = 0;
    if (newStatus === "completed") subProgress = 100;
    else if (newStatus === "in_progress") subProgress = 50;

    const nextSubtasks = subtasks.map((sub) => {
      if (sub.id === subId) {
        return { ...sub, status: newStatus, progress: subProgress };
      }
      return sub;
    });

    // Automatically recalculate parent Epic's overall progress (average of all related subtasks)
    const nextEpics = epics.map((epic) => {
      if (epic.id === parentEpicId) {
        const relatedSubs = nextSubtasks.filter((s) => s.epicId === parentEpicId);
        if (relatedSubs.length === 0) return epic;

        const totalProgress = relatedSubs.reduce((acc, curr) => acc + curr.progress, 0);
        const avgProgress = Math.round(totalProgress / relatedSubs.length);
        const nextStatus = avgProgress === 100 
          ? "completed" as TaskStatus 
          : avgProgress > 0 
            ? "in_progress" as TaskStatus 
            : "not_started" as TaskStatus;

        return { ...epic, progress: avgProgress, status: nextStatus };
      }
      return epic;
    });

    setEpics(nextEpics);
    setSubtasks(nextSubtasks);
    syncWithExcel(nextEpics, nextSubtasks);
  };

  // Update an Epic's manual properties (e.g. status/progress if no subtasks exist)
  const handleUpdateEpicManual = (epicId: string, newStatus: TaskStatus, newProgress: number) => {
    const nextEpics = epics.map((epic) => {
      if (epic.id === epicId) {
        return { ...epic, status: newStatus, progress: newProgress };
      }
      return epic;
    });

    setEpics(nextEpics);
    syncWithExcel(nextEpics, subtasks);
  };

  // ---------------------------------------------------------
  // Handlers for Settings & Notifications
  // ---------------------------------------------------------

  const handleSaveSettings = (newSettings: NotificationSettings) => {
    setSettings(newSettings);
    syncWithExcel(epics, subtasks, newSettings);
  };

  const handleTriggerScan = async () => {
    const response = await fetch("/api/notify/check", {
      method: "POST",
    });
    const result = await response.json();
    if (result.success && result.newLogs.length > 0) {
      // Prepend new logs to history
      const updatedLogs = [...result.newLogs, ...logs];
      setLogs(updatedLogs);
      // Fetch latest tasks from Excel as scanning updates status
      await fetchTasks();
    }
    return result;
  };

  // ---------------------------------------------------------
  // Excel Import Handler
  // ---------------------------------------------------------

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const file = fileList[0];
    setIsImporting(true);
    setImportMessage(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/excel/import", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error("エクスポートされたExcelファイルの形式が不正であるか、ファイルが破損しています。");
      }

      const result = await response.json();
      if (result.success) {
        setEpics(result.data.epics || []);
        setSubtasks(result.data.subtasks || []);
        if (result.data.settings) setSettings(result.data.settings);
        setLogs(result.data.logs || []);
        setImportMessage({ type: "success", text: "Excelファイルから正常にインポートしました！データがすべて更新されました。" });
      }
    } catch (err: any) {
      console.error(err);
      setImportMessage({ type: "error", text: err?.message || "インポートに失敗しました。" });
    } finally {
      setIsImporting(false);
      // reset file input
      e.target.value = "";
    }
  };

  // Helper: check how close a deadline is (Days Left indicator)
  const getDaysLeftIndicator = (dueDateStr: string, isCompleted: boolean) => {
    if (isCompleted) return { label: "完了済み", bg: "bg-slate-100 text-slate-500 border-slate-200" };
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDateStr);
    due.setHours(0, 0, 0, 0);
    const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diff < 0) return { label: `💀 期日超過 (${Math.abs(diff)}日)`, bg: "bg-rose-100 text-rose-800 border-rose-200 animate-pulse font-bold" };
    if (diff === 0) return { label: "🔥 本日締め切り！", bg: "bg-red-100 text-red-800 border-red-300 font-bold" };
    if (diff === 1) return { label: "🚨 明日締め切り（1日前）", bg: "bg-red-50 text-red-700 border-red-200 font-semibold" };
    if (diff <= 3) return { label: `⚠️ あと ${diff} 日（3日前）`, bg: "bg-amber-100 text-amber-800 border-amber-200 font-semibold" };
    if (diff <= 7) return { label: `🗓️ あと ${diff} 日（1週間前）`, bg: "bg-yellow-100 text-yellow-800 border-yellow-200" };
    return { label: `🟢 あと ${diff} 日（余裕あり）`, bg: "bg-emerald-50 text-emerald-700 border-emerald-100" };
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans flex flex-col antialiased">
      {/* Top Navigation Bar in Geometric Balance Theme */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center text-white font-bold text-sm">L</div>
          <div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 flex items-center gap-2">
              LocalTask Pro <span className="text-xs font-normal bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-0.5 rounded ml-1 italic font-mono">Excel Linked</span>
            </h1>
          </div>
        </div>

        {/* Action Controls Header */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-indigo-50 border border-indigo-100 rounded">
            <div className="w-2 h-2 rounded-full bg-green-500"></div>
            <span className="text-[10px] font-mono font-medium text-indigo-700">通知先: {settings.email}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => window.location.href = "/api/excel/download"}
              className="px-3 py-1.5 rounded border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="tasks.xlsx ファイルをダウンロードします"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>ダウンロード</span>
            </button>

            <label className="px-3 py-1.5 rounded border border-dashed border-indigo-200 text-xs font-semibold text-indigo-600 bg-white hover:bg-indigo-50/50 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer relative">
              <Upload className="w-3.5 h-3.5 text-indigo-500" />
              <span>{isImporting ? "インポート中..." : "インポート"}</span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                disabled={isImporting}
                onChange={handleExcelImport}
              />
            </label>

            <button
              onClick={() => setShowLocalGuide(!showLocalGuide)}
              className="px-3 py-1.5 rounded bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>起動手順</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* Core Description / Intro banner */}
        <div className="bg-white border border-slate-200 rounded p-4 flex items-start gap-3 shadow-sm">
          <div className="p-2 bg-indigo-50 text-indigo-600 rounded">
            <Info className="w-4 h-4" />
          </div>
          <div className="text-xs text-slate-600 leading-relaxed">
            <span className="font-bold text-slate-900 block mb-0.5">🚀 「大目標の細分化」と「期限までの時間感覚」を補うタスク管理システム</span>
            このシステムは、ご自身のパソコン（ローカル環境）のExcelファイル（<code className="bg-slate-100 px-1 py-0.5 rounded text-indigo-600 font-mono">tasks.xlsx</code>）と双方向で同期して稼働します。タスクの細分化やデッドラインの設計、自動メール通知スケジュールを管理できます。
          </div>
        </div>

        {/* Local Guide Panel (Expandable) */}
        {showLocalGuide && (
          <div className="bg-slate-900 text-slate-200 rounded p-6 border border-slate-800 shadow-xl space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-mono text-xs font-bold flex items-center gap-2 text-indigo-400 uppercase tracking-wider">
                <Terminal className="w-4 h-4" />
                ローカル環境（Python ＋ React）での動作手順
              </h3>
              <button 
                onClick={() => setShowLocalGuide(false)}
                className="text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                閉じる ×
              </button>
            </div>
            
            <p className="text-xs text-slate-400">
              このアプリは、ローカル環境（ご自身のパソコン）で<strong>「保存データをExcel（tasks.xlsx）で完璧に同期」</strong>しながら稼働できるよう設計されています。<br />
              ダウンロード用のPythonコードと依存環境を、本プロジェクトのフォルダ <code className="bg-slate-800 px-1 py-0.5 rounded text-indigo-300">/local_python</code> に同梱しました。
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
              <div className="bg-slate-800/50 p-3 rounded border border-slate-800">
                <span className="font-bold text-indigo-400 block mb-1">1. ファイルのダウンロード</span>
                <p className="text-slate-400 text-[11px] leading-relaxed">
                  画面右上の設定メニューやZIPエクスポート機能から、このプロジェクト全体のソースコードをダウンロードしてください。
                </p>
              </div>
              <div className="bg-slate-800/50 p-3 rounded border border-slate-800">
                <span className="font-bold text-indigo-400 block mb-1">2. Python バックエンドの起動</span>
                <p className="text-slate-400 text-[11px] leading-relaxed">
                  <code className="bg-slate-800 px-1 py-0.5 rounded text-slate-300">local_python</code> ディレクトリでターミナルを開き、
                  <code className="bg-slate-800 px-1 py-0.5 block mt-1 text-emerald-400">pip install -r requirements.txt</code>
                  <code className="bg-slate-800 px-1 py-0.5 block mt-1 text-emerald-400">python app.py</code>
                  を実行して起動します（3000番ポートで同一のExcel同期APIが稼働します）。
                </p>
              </div>
              <div className="bg-slate-800/50 p-3 rounded border border-slate-800">
                <span className="font-bold text-indigo-400 block mb-1">3. Excelでローカル編集</span>
                <p className="text-slate-400 text-[11px] leading-relaxed">
                  ローカルのPythonサーバーが生成する <code className="bg-slate-800 px-1 py-0.5 rounded text-indigo-300">tasks.xlsx</code> をPC of Excelで直接開いて編集・閲覧することも可能です。
                </p>
              </div>
            </div>
            
            <div className="p-3.5 bg-indigo-950/40 text-indigo-200 border border-indigo-900/50 rounded text-xs flex items-start gap-2">
              <Info className="w-4 animate-pulse text-indigo-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong>ワンポイント:</strong> 本プレビュー環境で登録したデータは、いつでも「Excelダウンロード」してローカルフォルダ内の 
                <code className="bg-indigo-900 px-1 py-0.5 mx-1 rounded text-white font-mono">tasks.xlsx</code> と置き換えるだけでそのまま引き継ぐことができます！
              </div>
            </div>
          </div>
        )}

        {/* Message Banner for Excel Import feedback */}
        {importMessage && (
          <div className={`p-4 rounded border flex items-center gap-3 text-xs animate-fadeIn ${
            importMessage.type === "success" 
              ? "bg-emerald-50 text-emerald-800 border-emerald-200" 
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}>
            <FileSpreadsheet className={`w-5 h-5 flex-shrink-0 ${importMessage.type === "success" ? "text-emerald-600" : "text-rose-600"}`} />
            <span className="font-medium">{importMessage.text}</span>
            <button 
              onClick={() => setImportMessage(null)} 
              className="ml-auto font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {/* Module 1: AI Task Decomposer Input Form */}
        <TaskDecomposer onAddEpicAndSubtasks={handleAddEpicAndSubtasks} />

        {/* Module 2: Visual Gantt Chart (The core feature for deadlining) */}
        <GanttChart epics={epics} subtasks={subtasks} />

        {/* Module 3: Active Tasks Accordion / CRUD Manager */}
        <div className="bg-white rounded border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
            <div>
              <h3 className="font-sans text-sm font-bold text-slate-950 flex items-center gap-1.5 uppercase tracking-wide">
                <span>📂</span> タスク詳細・進捗管理
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                大項目をクリックして展開します。小項目の完了チェックを入れると、大項目の進捗率が<strong>自動で連動計算</strong>されます。
              </p>
            </div>
            
            <button
              onClick={fetchTasks}
              className="p-1.5 text-slate-500 bg-white hover:bg-slate-50 rounded border border-slate-200 flex items-center gap-1 text-[11px] cursor-pointer transition-colors font-medium shadow-sm"
              title="Excelから最新データを再ロードします"
            >
              <RefreshCw className="w-3 h-3" /> 再ロード
            </button>
          </div>

          {isLoading ? (
            <div className="p-16 flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
              <span>Excelデータベースを読み込んでいます...</span>
            </div>
          ) : epics.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-mono">
              現在、管理中のタスクはありません。上のフォームから最初のタスクを登録してください。
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {epics.map((epic) => {
                const isExpanded = expandedEpicId === epic.id;
                const relatedSubs = subtasks.filter((s) => s.epicId === epic.id);
                const epicIndicator = getDaysLeftIndicator(epic.dueDate, epic.status === "completed");

                return (
                  <div key={epic.id} className="bg-white">
                    {/* Epic Header Block */}
                    <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      
                      {/* Clickable Epic Title Expansion Area */}
                      <div 
                        onClick={() => setExpandedEpicId(isExpanded ? null : epic.id)}
                        className="flex-1 min-w-0 flex items-start gap-3 cursor-pointer"
                      >
                        <span className="mt-1 flex-shrink-0">
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </span>
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                            <span>{epic.title}</span>
                            <span className={`text-[9px] px-2 py-0.5 rounded border font-mono ${epicIndicator.bg}`}>
                              {epicIndicator.label}
                            </span>
                          </h4>
                          {epic.description && (
                            <p className="text-xs text-slate-500 mt-1 truncate max-w-2xl">
                              {epic.description}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 mt-1 font-mono">
                            作成日: {new Date(epic.createdAt).toLocaleDateString("ja-JP")} | 完了期限日: {epic.dueDate}
                          </p>
                        </div>
                      </div>

                      {/* Right side progress block & controls */}
                      <div className="flex items-center gap-4 flex-wrap md:flex-nowrap">
                        {/* Progress Bar Display */}
                        <div className="w-24 sm:w-32 flex flex-col items-end">
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-600 font-bold font-mono uppercase">
                            <span>全体進捗:</span>
                            <span>{epic.progress}%</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                            <div 
                              className={`h-full rounded-full transition-all duration-300 ${
                                epic.status === "completed" 
                                  ? "bg-slate-400" 
                                  : epic.progress > 50 
                                    ? "bg-indigo-600" 
                                    : "bg-indigo-400"
                              }`}
                              style={{ width: `${epic.progress}%` }}
                            />
                          </div>
                        </div>

                        {/* Status badge */}
                        <div className="text-xs">
                          {epic.status === "completed" ? (
                            <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> 完了
                            </span>
                          ) : epic.status === "in_progress" ? (
                            <span className="px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-bold flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" /> 進行中
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded bg-slate-50 text-slate-400 border border-slate-200 text-[10px] font-bold flex items-center gap-1">
                              <Circle className="w-3.5 h-3.5" /> 未着手
                            </span>
                          )}
                        </div>

                        {/* Direct manual epic completion switcher if NO subtasks exist */}
                        {relatedSubs.length === 0 && (
                          <button
                            onClick={() => {
                              const nextStatus = epic.status === "completed" ? "not_started" as TaskStatus : "completed" as TaskStatus;
                              const nextProgress = nextStatus === "completed" ? 100 : 0;
                              handleUpdateEpicManual(epic.id, nextStatus, nextProgress);
                            }}
                            className="text-[10px] px-2 py-1 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 rounded transition-colors cursor-pointer border border-slate-200"
                            title="サブタスクがないため、大項目を直接完了できます"
                          >
                            直接完了トグル
                          </button>
                        )}

                        {/* Delete button */}
                        <button
                          onClick={() => handleDeleteEpic(epic.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-all cursor-pointer border border-transparent hover:border-slate-200"
                          title="大項目を削除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Subtasks Expanded Block */}
                    {isExpanded && (
                      <div className="px-6 pb-5 pt-1 bg-slate-50/50 border-t border-slate-200">
                        <div className="space-y-2 mt-3">
                          <div className="text-xs font-bold text-slate-700 flex items-center justify-between border-b border-slate-200 pb-1.5 uppercase tracking-wide">
                            <span>📋 細分化小項目タスク 一覧 ({relatedSubs.length}件)</span>
                            {relatedSubs.length === 0 && (
                              <span className="text-[10px] text-slate-400 font-normal normal-case font-mono">
                                小項目はありません。大項目単体として直接完了管理を行えます。
                              </span>
                            )}
                          </div>

                          {relatedSubs.map((sub, idx) => {
                            const subIndicator = getDaysLeftIndicator(sub.dueDate, sub.status === "completed");
                            const isEditing = editingSubtaskId === sub.id;

                            return (
                              <div 
                                key={sub.id}
                                className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 bg-white rounded border border-slate-200 shadow-sm"
                              >
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  {/* Completed Quick Checkbox toggle */}
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateSubtaskStatus(
                                      sub.id, 
                                      epic.id, 
                                      sub.status === "completed" ? "not_started" : "completed"
                                    )}
                                    className="mt-0.5 text-slate-400 hover:text-indigo-600 transition-colors flex-shrink-0 cursor-pointer"
                                  >
                                    {sub.status === "completed" ? (
                                      <CheckCircle2 className="w-5 h-5 text-indigo-600" />
                                    ) : (
                                      <Circle className="w-5 h-5 text-slate-300 hover:text-indigo-500" />
                                    )}
                                  </button>
                                  
                                  {isEditing ? (
                                    <div className="flex-1 min-w-0 flex items-center gap-2">
                                      <span className="text-slate-400 font-mono font-bold text-xs">{idx+1}.</span>
                                      <input
                                        type="text"
                                        value={editingSubtaskTitle}
                                        onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            handleSaveSubtaskTitle(sub.id);
                                          } else if (e.key === "Escape") {
                                            setEditingSubtaskId(null);
                                          }
                                        }}
                                        className="text-xs px-2.5 py-1 rounded border border-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500 flex-1 max-w-md bg-white font-semibold text-slate-800"
                                        autoFocus
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleSaveSubtaskTitle(sub.id)}
                                        className="p-1 text-emerald-600 hover:bg-emerald-50 rounded border border-transparent hover:border-slate-200 cursor-pointer flex-shrink-0"
                                        title="保存"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingSubtaskId(null)}
                                        className="p-1 text-slate-400 hover:bg-slate-100 rounded border border-transparent hover:border-slate-200 cursor-pointer flex-shrink-0"
                                        title="キャンセル"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="min-w-0 flex-1">
                                      <p className={`text-xs font-semibold flex items-center flex-wrap gap-1.5 ${sub.status === "completed" ? "line-through text-slate-400" : "text-slate-800"}`}>
                                        <span className="text-slate-400 font-mono font-bold mr-1">{idx+1}.</span>
                                        <span>{sub.title}</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingSubtaskId(sub.id);
                                            setEditingSubtaskTitle(sub.title);
                                          }}
                                          className="p-0.5 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer inline-flex items-center"
                                          title="名前を編集"
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </button>
                                      </p>
                                      
                                      <div className="flex flex-wrap items-center gap-2 mt-1">
                                        <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded border font-mono ${subIndicator.bg}`}>
                                          {subIndicator.label}
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-mono">
                                          期日: {sub.dueDate}
                                        </span>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Status buttons / Delete Subtask */}
                                <div className="flex items-center gap-2.5 flex-wrap">
                                  {/* Status Segment */}
                                  <div className="inline-flex rounded p-0.5 bg-slate-100 border border-slate-200 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateSubtaskStatus(sub.id, epic.id, "not_started")}
                                      className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                        sub.status === "not_started" ? "bg-white text-slate-700 shadow-sm" : "text-slate-400 hover:text-slate-700"
                                      }`}
                                    >
                                      未着手
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateSubtaskStatus(sub.id, epic.id, "in_progress")}
                                      className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                        sub.status === "in_progress" ? "bg-indigo-50 text-indigo-700 shadow-sm" : "text-slate-400 hover:text-indigo-700"
                                      }`}
                                    >
                                      進行中
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateSubtaskStatus(sub.id, epic.id, "completed")}
                                      className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                        sub.status === "completed" ? "bg-slate-300 text-slate-700 shadow-sm" : "text-slate-400 hover:text-slate-700"
                                      }`}
                                    >
                                      完了
                                    </button>
                                  </div>

                                  {/* Delete subtask button */}
                                  <button
                                    onClick={() => handleDeleteSubtask(sub.id, epic.id)}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                                    title="小項目を削除"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Module 4: Notification Settings & Logs Center */}
        <NotificationCenter 
          settings={settings}
          logs={logs}
          onSaveSettings={handleSaveSettings}
          onTriggerScan={handleTriggerScan}
        />

      </div>

      {/* Footer Status Bar in Geometric Balance Theme */}
      <footer className="h-10 bg-slate-900 text-white flex items-center justify-between px-6 shrink-0 w-full mt-12 font-mono text-[10px] tracking-wider uppercase">
        <div className="flex items-center gap-6 opacity-85">
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> SYSTEM: ONLINE</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> LOCAL EXCEL DB: SYNCED</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span> NOTIFICATION ENGINE: ACTIVE</span>
        </div>
        <div className="opacity-60 text-[10px] hidden sm:block">
          V1.2.0-STABLE | LIVE REFRESH
        </div>
      </footer>
    </div>
  );
}
