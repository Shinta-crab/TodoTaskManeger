/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type TaskStatus = 'not_started' | 'in_progress' | 'completed';

export interface TaskEpic {
  id: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD
  status: TaskStatus;
  progress: number; // 0 to 100
  createdAt: string;
}

export interface TaskSubtask {
  id: string;
  epicId: string; // Parent Task ID
  title: string;
  dueDate: string; // YYYY-MM-DD
  status: TaskStatus;
  progress: number; // 0 to 100
  createdAt: string;
}

export interface NotificationSettings {
  email: string;
  alertOneWeek: boolean;
  alertThreeDays: boolean;
  alertOneDay: boolean;
}

export interface NotificationLog {
  id: string;
  timestamp: string;
  email: string;
  taskTitle: string;
  taskType: 'Epic' | 'Subtask';
  daysBefore: number; // 7, 3, or 1
  status: 'sent' | 'failed' | 'simulated';
  message: string;
}

export interface AppDataState {
  epics: TaskEpic[];
  subtasks: TaskSubtask[];
  settings: NotificationSettings;
  logs: NotificationLog[];
}
