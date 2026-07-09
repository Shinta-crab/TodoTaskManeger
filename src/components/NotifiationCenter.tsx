/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Mail, Bell, Settings, Send, History, Check, Loader2, ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { NotificationSettings, NotificationLog } from "../types";

interface NotificationCenterProps {
  settings: NotificationSettings;
  logs: NotificationLog[];
  onSaveSettings: (newSettings: NotificationSettings) => void;
  onTriggerScan: () => Promise<{ triggeredAlerts: number; newLogs: NotificationLog[] }>;
}

export function NotificationCenter({ settings, logs, onSaveSettings, onTriggerScan }: NotificationCenterProps) {
  // Local settings form state
  const [email, setEmail] = useState(settings.email);
  const [alertOneWeek, setAlertOneWeek] = useState(settings.alertOneWeek);
  const [alertThreeDays, setAlertThreeDays] = useState(settings.alertThreeDays);
  const [alertOneDay, setAlertOneDay] = useState(settings.alertOneDay);

  // Sync prop changes (such as when fetched from server) to local inputs
  React.useEffect(() => {
    setEmail(settings.email);
    setAlertOneWeek(settings.alertOneWeek);
    setAlertThreeDays(settings.alertThreeDays);
    setAlertOneDay(settings.alertOneDay);
  }, [settings]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{ triggered: number; msg: string } | null>(null);

  // Accordion state for log details (maps log.id -> boolean)
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const handleSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    onSaveSettings({
      email,
      alertOneWeek,
      alertThreeDays,
      alertOneDay,
    });
    
    setTimeout(() => {
      setIsSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    }, 600);
  };

  const handleScanNow = async () => {
    setIsScanning(true);
    setScanResult(null);
    try {
      const res = await onTriggerScan();
      setScanResult({
        triggered: res.triggeredAlerts,
        msg: res.triggeredAlerts > 0 
          ? `期限スキャンが完了しました！新たに ${res.triggeredAlerts} 件の警告通知を送信（シミュレーション）しました。下のログで確認できます。`
          : "すべてのタスクをスキャンしましたが、現在「1週間前」「3日前」「1日前」の期日にぴったり該当する未完了タスクはありませんでした。",
      });
    } catch (error) {
      console.error(error);
      setScanResult({
        triggered: 0,
        msg: "通知スキャン中にエラーが発生しました。バックエンドが正しく動作しているか確認してください。",
      });
    } finally {
      setIsScanning(false);
    }
  };

  const toggleLogExpand = (id: string) => {
    setExpandedLogId(expandedLogId === id ? null : id);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Settings Form Panel (Left) */}
      <div className="lg:col-span-5 bg-white rounded border border-slate-200 p-6 flex flex-col justify-between shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-4">
            <div className="p-2 rounded bg-indigo-50 text-indigo-600 border border-indigo-100">
              <Settings className="w-4 h-4" />
            </div>
            <h3 className="font-sans text-sm font-bold text-slate-950 uppercase tracking-wide">
              通知スケジュール設定
            </h3>
          </div>
          <p className="text-[11px] text-slate-500 mb-5">
            完了予定日までの距離を忘れないよう、指定したメールアドレスにタイムリーなリマインダーを配信します。
          </p>

          <form onSubmit={handleSettingsSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                通知送信先メールアドレス
              </label>
              <div className="relative">
                <input
                  type="email"
                  required
                  placeholder="example@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full text-xs px-3 py-2 pl-9 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all placeholder:text-slate-400"
                />
                <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                通知タイミング（複数選択可）
              </label>
              
              <label className="flex items-center gap-3 p-3 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={alertOneWeek}
                  onChange={(e) => setAlertOneWeek(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                />
                <div>
                  <span className="text-xs font-bold text-slate-800 block">🗓️ 1週間前の通知（期限7日前）</span>
                  <span className="text-[10px] text-slate-500">全体像を確認し、段階的なスケジュールの最終調整を促します。</span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={alertThreeDays}
                  onChange={(e) => setAlertThreeDays(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                />
                <div>
                  <span className="text-xs font-bold text-slate-800 block">🚨 3日前の通知（期限3日前）</span>
                  <span className="text-[10px] text-slate-500">「ここから始めればまだ余裕で間に合う」最後の警戒アラート。</span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={alertOneDay}
                  onChange={(e) => setAlertOneDay(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                />
                <div>
                  <span className="text-xs font-bold text-slate-800 block">🔥 1日前の通知（期限前日）</span>
                  <span className="text-[10px] text-slate-500">超重要アラート。「最初のアクション」だけでも手を付ける最後のタイミング。</span>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2.5 rounded text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer uppercase tracking-wider shadow-sm"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  設定保存中...
                </>
              ) : saveSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  通知設定を Excel に保存しました！
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  通知スケジュールを Excel に保存する
                </>
              )}
            </button>
          </form>
        </div>

        {/* Scan Trigger Widget */}
        <div className="mt-6 pt-6 border-t border-slate-200">
          <div className="bg-slate-50 p-4 rounded border border-slate-200 text-center">
            <h4 className="text-xs font-bold text-slate-800 flex items-center justify-center gap-1.5 uppercase tracking-wide">
              🚀 即時テスト ＆ 期限の手動スキャン
            </h4>
            <p className="text-[10px] text-slate-500 mt-1 mb-3 leading-relaxed">
              1時間ごとの自動巡回のほか、今すぐ未完了タスクの期限チェックをかけて通知を走らせることができます。
            </p>
            <button
              type="button"
              disabled={isScanning}
              onClick={handleScanNow}
              className="w-full py-2 rounded text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 cursor-pointer flex items-center justify-center gap-1.5 transition-all uppercase tracking-wide"
            >
              {isScanning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  期限をスキャン・送信中...
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  今すぐ期限スキャン ＆ 通知テスト
                </>
              )}
            </button>

            {scanResult && (
              <div className="mt-3 p-3 bg-white text-left rounded border border-slate-200 text-[10px] text-slate-600 flex items-start gap-2 animate-fadeIn font-sans">
                <AlertCircle className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0 mt-0.5" />
                <span>{scanResult.msg}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* History Log Panel (Right) */}
      <div className="lg:col-span-7 bg-white rounded border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 rounded bg-indigo-50 text-indigo-600 border border-indigo-100">
            <History className="w-4 h-4" />
          </div>
          <h3 className="font-sans text-sm font-bold text-slate-950 uppercase tracking-wide">
            通知送信履歴ログ (Notification History)
          </h3>
        </div>
        <p className="text-[11px] text-slate-500 mb-5">
          これまでに配信（またはシミュレーション）された通知メールの一覧です。Excelシート「Logs」にも保存されています。
        </p>

        {logs.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded font-mono">
            通知履歴はありません。期日が近づくか、上の「手動スキャン」を行うとここに履歴が書き込まれます。
          </div>
        ) : (
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {logs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              
              // Define tag styling based on status/daysBefore
              const badgeStyle = () => {
                if (log.daysBefore === 1) return "bg-rose-50 text-rose-700 border-rose-100";
                if (log.daysBefore === 3) return "bg-amber-50 text-amber-700 border-amber-100";
                return "bg-yellow-50 text-yellow-800 border-yellow-100";
              };

              return (
                <div
                  key={log.id}
                  className="border border-slate-200 rounded overflow-hidden shadow-sm bg-white"
                >
                  {/* Log summary row */}
                  <div
                    onClick={() => toggleLogExpand(log.id)}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[9px] font-mono font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                          {new Date(log.timestamp).toLocaleString("ja-JP", {
                            month: "numeric",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${badgeStyle()}`}>
                          {log.daysBefore === 7 ? "1週間前" : `${log.daysBefore}日前`}
                        </span>
                        <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${
                          log.status === "sent" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}>
                          {log.status === "sent" ? "メール実送信" : "通知シミュレーション"}
                        </span>
                      </div>
                      
                      <p className="text-xs font-bold text-slate-800 truncate mt-1.5">
                        {log.taskTitle} <span className="text-[9px] text-slate-400 font-normal">({log.taskType === "Epic" ? "大項目" : "小項目"})</span>
                      </p>
                      
                      <p className="text-[10px] text-slate-400 truncate mt-0.5 font-mono">
                        宛先: {log.email}
                      </p>
                    </div>

                    <div className="text-slate-400">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>

                  {/* Log details expansion (email text body preview) */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 bg-slate-50/50 border-t border-slate-200 text-[11px] text-slate-600 font-sans leading-relaxed">
                      <div className="p-3 bg-white border border-slate-200 rounded whitespace-pre-wrap max-h-[160px] overflow-y-auto">
                        <div className="pb-2 border-b border-slate-150 mb-2 font-bold text-slate-700 text-xs uppercase tracking-wider font-mono">
                          📧 送信されたリマインダーメール内容:
                        </div>
                        {log.message || "メッセージ本文がありません。"}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
