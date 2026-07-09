/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useEffect } from "react";
import { TaskEpic, TaskSubtask, TaskStatus } from "../types";
import { AlertTriangle, Clock, CheckCircle2, ChevronRight, Calendar } from "lucide-react";

interface GanttChartProps {
  epics: TaskEpic[];
  subtasks: TaskSubtask[];
}

export function GanttChart({ epics, subtasks }: GanttChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Define Gantt range: Today - 7 days to Today + 21 days (4 weeks total)
  const { dateRange, dateLabels } = useMemo(() => {
    const range: string[] = [];
    const labels: { dateStr: string; label: string; isToday: boolean; isWeekend: boolean }[] = [];
    const today = new Date();
    
    // Start 7 days ago
    const start = new Date(today);
    start.setDate(today.getDate() - 7);

    for (let i = 0; i < 30; i++) {
      const current = new Date(start);
      current.setDate(start.getDate() + i);
      const dateStr = current.toISOString().split("T")[0];
      
      const dayOfWeek = current.getDay(); // 0 is Sunday, 6 is Saturday
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      
      // Format day label: "7/2"
      const label = `${current.getMonth() + 1}/${current.getDate()}`;
      const isToday = current.toDateString() === today.toDateString();

      range.push(dateStr);
      labels.push({
        dateStr,
        label,
        isToday,
        isWeekend,
      });
    }

    return { dateRange: range, dateLabels: labels };
  }, []);

  // Scroll to make today's column visible on mount
  useEffect(() => {
    if (containerRef.current) {
      const todayElement = containerRef.current.querySelector("[data-today='true']");
      if (todayElement) {
        const containerWidth = containerRef.current.clientWidth;
        const elementOffset = (todayElement as HTMLElement).offsetLeft;
        // Center today in the viewport
        containerRef.current.scrollLeft = elementOffset - containerWidth / 2 + 100;
      }
    }
  }, [dateLabels]);

  // Helper to calculate days remaining
  const getDaysLeft = (dueDateStr: string, isCompleted: boolean) => {
    if (isCompleted) return { days: 0, color: "text-slate-400 bg-slate-100 border-slate-200", label: "完了", statusClass: "bg-slate-400" };
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDateStr);
    due.setHours(0, 0, 0, 0);
    
    const diffTime = due.getTime() - today.getTime();
    const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (days < 0) {
      return { days, color: "text-rose-700 bg-rose-100 border-rose-300 animate-pulse font-bold", label: `期日超過 (${Math.abs(days)}日)`, statusClass: "bg-rose-700" };
    } else if (days === 0) {
      return { days, color: "text-rose-600 bg-rose-50 border-rose-200 font-bold", label: "本日中！", statusClass: "bg-rose-600" };
    } else if (days === 1) {
      return { days, color: "text-red-600 bg-red-100 border-red-200 font-bold", label: "明日まで（1日前）", statusClass: "bg-red-500" };
    } else if (days <= 3) {
      return { days, color: "text-amber-700 bg-amber-100 border-amber-200 font-medium", label: `あと ${days} 日（3日前）`, statusClass: "bg-amber-500" };
    } else if (days <= 7) {
      return { days, color: "text-yellow-800 bg-yellow-100 border-yellow-200", label: `あと ${days} 日（1週間前）`, statusClass: "bg-yellow-400 text-slate-900" };
    } else {
      return { days, color: "text-emerald-700 bg-emerald-100 border-emerald-200", label: `あと ${days} 日`, statusClass: "bg-emerald-500" };
    }
  };

  // Build Gantt bars coordinates
  const getBarPosition = (createdAtStr: string, dueDateStr: string) => {
    const createdDate = createdAtStr.split("T")[0];
    const dueStr = dueDateStr;

    let startIndex = dateRange.indexOf(createdDate);
    let endIndex = dateRange.indexOf(dueStr);

    // Default styling if dates fall out of range
    if (startIndex === -1) startIndex = 0; // Clip to start of range
    if (endIndex === -1) endIndex = dateRange.length - 1; // Clip to end of range

    if (startIndex > endIndex) {
      startIndex = endIndex;
    }

    const span = endIndex - startIndex + 1;
    return {
      gridColumnStart: startIndex + 1,
      gridColumnEnd: `span ${span}`,
    };
  };

  // Combine Epics and Subtasks in hierarchy
  const orderedItems = useMemo(() => {
    const list: {
      type: "epic" | "subtask";
      id: string;
      title: string;
      dueDate: string;
      status: TaskStatus;
      progress: number;
      createdAt: string;
      epicTitle?: string;
    }[] = [];

    epics.forEach((epic) => {
      list.push({
        type: "epic",
        id: epic.id,
        title: epic.title,
        dueDate: epic.dueDate,
        status: epic.status,
        progress: epic.progress,
        createdAt: epic.createdAt,
      });

      const relatedSubs = subtasks.filter((sub) => sub.epicId === epic.id);
      relatedSubs.forEach((sub) => {
        list.push({
          type: "subtask",
          id: sub.id,
          title: sub.title,
          dueDate: sub.dueDate,
          status: sub.status,
          progress: sub.progress,
          createdAt: sub.createdAt,
          epicTitle: epic.title,
        });
      });
    });

    return list;
  }, [epics, subtasks]);

  return (
    <div className="bg-white rounded border border-slate-200 overflow-hidden shadow-sm">
      <div className="p-5 border-b border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h3 className="font-sans text-sm font-bold text-slate-950 flex items-center gap-1.5 uppercase tracking-wide">
            <Calendar className="w-4 h-4 text-indigo-600" />
            タイムライン・ガントチャート (4週間ビジュアル)
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            今日（<span className="text-red-500 font-semibold">縦の赤線</span>）を基準に、期日までの残り時間・距離感を視覚的に把握できます。
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[10px] font-mono uppercase tracking-wide">
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-500 font-bold">
            <span className="w-2 h-2 rounded bg-slate-400"></span> 完了
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-100 bg-emerald-50 text-emerald-700 font-bold">
            <span className="w-2 h-2 rounded bg-emerald-500"></span> 1週間超
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-yellow-200 bg-yellow-50 text-yellow-800 font-bold">
            <span className="w-2 h-2 rounded bg-yellow-400"></span> 1週間以内
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700 font-bold">
            <span className="w-2 h-2 rounded bg-amber-500"></span> 3日以内
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-600 font-bold">
            <span className="w-2 h-2 rounded bg-red-500"></span> 明日/本日中
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 font-bold animate-pulse">
            <span className="w-2 h-2 rounded bg-rose-700"></span> 超過
          </span>
        </div>
      </div>

      {orderedItems.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-xs font-mono">
          登録されたタスクがありません。まずは上の「AIで細分化してタスクを追加」からタスクを作成してください。
        </div>
      ) : (
        <div className="overflow-x-auto" ref={containerRef}>
          {/* Gantt Grid Wrapper */}
          <div className="min-w-[1000px] grid grid-cols-[280px_1fr] border-b border-slate-200">
            
            {/* Left Header Corner */}
            <div className="p-3 bg-slate-50 font-sans text-xs font-bold text-slate-700 border-r border-slate-200 flex items-center uppercase tracking-wider">
              タスク名称 / 階層構造
            </div>

            {/* Right Header: Calendar days */}
            <div className="bg-slate-50 grid grid-cols-30 text-center border-slate-200 relative">
              {dateLabels.map((day, idx) => (
                <div
                  key={idx}
                  data-today={day.isToday}
                  className={`py-2 px-1 text-center font-mono text-[10px] flex flex-col justify-center items-center border-r border-slate-200/40 ${
                    day.isToday ? "bg-red-50 font-bold text-red-600 ring-1 ring-red-400/30" : "text-slate-500"
                  } ${day.isWeekend && !day.isToday ? "bg-slate-100/50" : ""}`}
                >
                  <span>{day.label}</span>
                  {day.isToday && (
                    <span className="mt-0.5 px-1 py-0.2 text-[8px] bg-red-600 text-white rounded font-sans scale-90">
                      今日
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Gantt Body */}
          <div className="min-w-[1000px] select-none">
            {orderedItems.map((item) => {
              const info = getDaysLeft(item.dueDate, item.status === "completed");
              const isEpic = item.type === "epic";

              return (
                <div
                  key={item.id}
                  className={`grid grid-cols-[280px_1fr] border-b border-slate-200 hover:bg-slate-50/50 transition-colors ${
                    isEpic ? "bg-indigo-50/10" : ""
                  }`}
                >
                  {/* Task label */}
                  <div className="p-3 border-r border-slate-200 flex flex-col justify-center min-w-0">
                    <div className="flex items-start gap-2">
                      {isEpic ? (
                        <span className="mt-1 flex-shrink-0 w-3 h-3 rounded bg-indigo-600" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 mt-1 flex-shrink-0 ml-2" />
                      )}
                      <div className="min-w-0">
                        <p className={`text-xs truncate ${isEpic ? "font-bold text-slate-900" : "text-slate-600"}`}>
                          {item.title}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className={`text-[9px] px-1.5 py-0.5 rounded border ${info.color} flex items-center gap-0.5 font-mono`}>
                            {item.status === "completed" ? (
                              <CheckCircle2 className="w-2.5 h-2.5" />
                            ) : (
                              <Clock className="w-2.5 h-2.5" />
                            )}
                            {info.label}
                          </span>
                          <span className="text-[9px] text-slate-400 font-mono">
                            期限: {item.dueDate} ({item.progress}%)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Gantt Visual Grid */}
                  <div className="grid grid-cols-30 relative items-center bg-slate-50/10">
                    {/* Vertical Grid lines */}
                    <div className="absolute inset-0 grid grid-cols-30 pointer-events-none">
                      {dateLabels.map((day, idx) => (
                        <div
                          key={idx}
                          className={`border-r border-slate-200/20 h-full ${
                            day.isToday ? "border-r-red-400/40 bg-red-50/5" : ""
                          } ${day.isWeekend ? "bg-slate-100/5" : ""}`}
                        />
                      ))}
                    </div>

                    {/* Task Bar */}
                    <div
                      style={getBarPosition(item.createdAt, item.dueDate)}
                      className="relative h-6 flex items-center z-10 px-1"
                    >
                      <div
                        className={`w-full h-3 rounded ${info.statusClass} ${
                          item.status === "completed" ? "bg-slate-300" : ""
                        } transition-all duration-300 shadow-sm relative overflow-hidden flex items-center px-2`}
                      >
                        {/* Shimmer effect for overdue tasks */}
                        {item.status !== "completed" && info.days < 0 && (
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-shimmer" />
                        )}

                        {/* Task progress filling inside the bar */}
                        <div
                          style={{ width: `${item.progress}%` }}
                          className={`absolute left-0 top-0 bottom-0 ${
                            item.status === "completed" ? "bg-slate-400" : "bg-white/35"
                          } transition-all duration-300`}
                        />
                        
                        {/* Micro Progress Text inside bar if wide enough */}
                        <span className="absolute right-2 text-[8px] font-mono font-bold text-white drop-shadow">
                          {item.progress}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
