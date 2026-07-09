/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Sparkles, Plus, Loader2, Calendar, Trash2, Check, AlertCircle } from "lucide-react";
import { TaskEpic, TaskSubtask } from "../types";

interface TaskDecomposerProps {
  onAddEpicAndSubtasks: (
    epicTitle: string,
    epicDesc: string,
    epicDueDate: string,
    subtasks: { title: string; dueDate: string }[]
  ) => void;
}

interface DecomposedSubtask {
  title: string;
  relativeDays: number;
}

export function TaskDecomposer({ onAddEpicAndSubtasks }: TaskDecomposerProps) {
  // Epic States
  const [epicTitle, setEpicTitle] = useState("");
  const [epicDesc, setEpicDesc] = useState("");
  
  // Set default epic due date to 10 days from now
  const getDefaultDate = (daysAhead: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split("T")[0];
  };
  const [epicDueDate, setEpicDueDate] = useState(getDefaultDate(10));

  // AI & Subtasks States
  const [isDecomposing, setIsDecomposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Local list of subtasks being reviewed before final save
  const [pendingSubtasks, setPendingSubtasks] = useState<{ id: string; title: string; dueDate: string }[]>([]);

  // Function to request Gemini decomposition
  const handleAiDecompose = async () => {
    if (!epicTitle.trim()) {
      setError("大項目のタイトルを入力してください。AIがそれを元に細分化します。");
      return;
    }
    setError(null);
    setIsDecomposing(true);

    try {
      const response = await fetch("/api/claude/decompose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: epicTitle, description: epicDesc }),
      });

      if (!response.ok) {
        throw new Error("AIサーバーとの接続に失敗しました。");
      }

      const data = await response.json();
      
      if (data.subtasks && Array.isArray(data.subtasks)) {
        // Map relativeDays to actual calendar dates (YYYY-MM-DD) based on today
        const mappedSubs = data.subtasks.map((sub: DecomposedSubtask, index: number) => {
          const subDate = new Date();
          // Ensure subtask due date does not exceed the Epic due date if possible, but keep AI recommendations
          subDate.setDate(subDate.getDate() + sub.relativeDays);
          
          return {
            id: `pending-${index}-${Date.now()}`,
            title: sub.title,
            dueDate: subDate.toISOString().split("T")[0],
          };
        });

        setPendingSubtasks(mappedSubs);

        // Adjust the Epic due date to match the furthest subtask's due date if it exceeds current epicDueDate
        if (mappedSubs.length > 0) {
          const dates = mappedSubs.map(s => new Date(s.dueDate).getTime());
          const maxDateTime = Math.max(...dates);
          const maxDateStr = new Date(maxDateTime).toISOString().split("T")[0];
          if (new Date(maxDateStr) > new Date(epicDueDate)) {
            setEpicDueDate(maxDateStr);
          }
        }
      } else {
        throw new Error("細分化データ形式が正しくありません。");
      }
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "AI細分化の実行中にエラーが発生しました。");
    } finally {
      setIsDecomposing(false);
    }
  };

  // Add single custom empty subtask row manually
  const handleAddSubtaskRow = () => {
    setPendingSubtasks([
      ...pendingSubtasks,
      {
        id: `manual-${Date.now()}`,
        title: "",
        dueDate: epicDueDate,
      },
    ]);
  };

  // Remove pending subtask
  const handleRemovePendingSub = (id: string) => {
    setPendingSubtasks(pendingSubtasks.filter((s) => s.id !== id));
  };

  // Edit subtask properties inline
  const handleEditPendingSub = (id: string, field: "title" | "dueDate", value: string) => {
    setPendingSubtasks(
      pendingSubtasks.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  // Final submit Epic & Subtasks to central state
  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!epicTitle.trim()) {
      setError("大項目タスクのタイトルは必須です。");
      return;
    }

    // Submit up to App component
    onAddEpicAndSubtasks(
      epicTitle,
      epicDesc,
      epicDueDate,
      pendingSubtasks.map((s) => ({ title: s.title, dueDate: s.dueDate }))
    );

    // Clear state
    setEpicTitle("");
    setEpicDesc("");
    setEpicDueDate(getDefaultDate(10));
    setPendingSubtasks([]);
    setError(null);
  };

  return (
    <div className="bg-white rounded border border-slate-200 p-6 shadow-sm">
      <div className="flex items-center justify-between mb-5">
        <h3 className="font-sans text-sm font-bold text-slate-950 flex items-center gap-1.5 uppercase tracking-wide">
          <Sparkles className="w-4 h-4 text-indigo-600 animate-pulse" />
          AIタスク自動細分化 ＆ 新規登録
        </h3>
        <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono font-bold border border-indigo-100">
          Claude 3 Opus
        </span>
      </div>

      <form onSubmit={handleSaveAll} className="space-y-5">
        {/* Epic Main Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              大項目タスク（あなたのやりたい大目標）*
            </label>
            <input
              type="text"
              required
              placeholder="例: 夏休みの自由研究レポートを終わらせる、プレゼン資料を作る"
              value={epicTitle}
              onChange={(e) => setEpicTitle(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all placeholder:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              最終の完了予定日（デッドライン）*
            </label>
            <div className="relative">
              <input
                type="date"
                required
                value={epicDueDate}
                onChange={(e) => setEpicDueDate(e.target.value)}
                className="w-full text-xs px-3 py-2 pl-9 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
              />
              <Calendar className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            補足・詳細説明（AIがより的確に細分化するための情報）
          </label>
          <textarea
            placeholder="例: 全体の構成は5スライド。内容は営業戦略、ターゲット分析。デザインに凝りたいが、まずは構成の文字起こしを早く済ませる必要がある。"
            rows={2}
            value={epicDesc}
            onChange={(e) => setEpicDesc(e.target.value)}
            className="w-full text-xs px-3 py-2 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all placeholder:text-slate-400"
          />
        </div>

        {/* AI Action Trigger */}
        <div className="flex flex-col sm:flex-row items-center gap-3 bg-slate-50 p-4 rounded border border-slate-200">
          <div className="text-center sm:text-left">
            <h4 className="text-xs font-bold text-slate-900">🤔 「何から手を付ければいいかわからない...」</h4>
            <p className="text-[10px] text-slate-500 mt-0.5">
              大項目を入力してAIボタンを押すと、完了までのステップと推奨期日を自動で分解提案します。
            </p>
          </div>
          <button
            type="button"
            disabled={isDecomposing || !epicTitle.trim()}
            onClick={handleAiDecompose}
            className="w-full sm:w-auto sm:ml-auto px-4 py-2 rounded text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap uppercase tracking-wider shadow-sm"
          >
            {isDecomposing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                AIが細分化計算中...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                AIで自動細分化
              </>
            )}
          </button>
        </div>

        {/* Error Handling */}
        {error && (
          <div className="flex items-center gap-2 p-3 bg-rose-50 text-rose-700 rounded border border-rose-200 text-xs font-mono">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Review Pending Subtasks */}
        {(pendingSubtasks.length > 0 || isDecomposing) && (
          <div className="border border-indigo-200 rounded p-4 bg-indigo-50/5">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-indigo-200">
              <h4 className="text-xs font-bold text-indigo-950 flex items-center gap-1.5 uppercase tracking-wide">
                <span>📋</span> 細分化ステップ（小項目）のレビュー・編集
              </h4>
              <button
                type="button"
                onClick={handleAddSubtaskRow}
                className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 手動で追加
              </button>
            </div>

            {isDecomposing ? (
              <div className="py-10 flex flex-col items-center justify-center text-slate-400 text-xs gap-3 font-mono">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
                <div className="text-center">
                  <p className="font-bold text-slate-700">Claude 3 Opus が提案を生成しています</p>
                  <p className="text-[10px] mt-1 text-slate-400">日付の間隔を割り振り、行動に移しやすい最小ステップへ切り分けます...</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {pendingSubtasks.map((sub, index) => (
                  <div
                    key={sub.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-white p-3 rounded border border-slate-200 shadow-sm items-center"
                  >
                    <div className="sm:col-span-1 text-center text-xs font-bold font-mono text-slate-400">
                      Step {index + 1}
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        required
                        placeholder="小項目のタイトル（具体的で行動しやすい表現）"
                        value={sub.title}
                        onChange={(e) => handleEditPendingSub(sub.id, "title", e.target.value)}
                        className="w-full text-xs px-3 py-1.5 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <div className="relative">
                        <input
                          type="date"
                          required
                          value={sub.dueDate}
                          onChange={(e) => handleEditPendingSub(sub.id, "dueDate", e.target.value)}
                          className="w-full text-xs px-3 py-1.5 pl-8 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                        <Calendar className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
                      </div>
                    </div>
                    <div className="sm:col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemovePendingSub(sub.id)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded border border-transparent hover:border-slate-200 cursor-pointer"
                        title="このステップを削除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Action Bottom */}
        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
          <button
            type="submit"
            disabled={!epicTitle.trim()}
            className="px-6 py-2.5 rounded text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all cursor-pointer uppercase tracking-wider shadow-sm"
          >
            <Check className="w-4 h-4" />
            {pendingSubtasks.length > 0 ? (
              <span>大項目 ＆ 細分化タスク（{pendingSubtasks.length}個）を一括登録する</span>
            ) : (
              <span>大項目タスクのみで登録する</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
