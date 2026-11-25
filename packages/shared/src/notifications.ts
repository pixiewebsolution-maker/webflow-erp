export type NotificationType = 'lead_new' | 'booking_new' | 'meeting_soon' | 'task_due' | 'task_overdue';

export interface NotificationItem {
  /** Stable per event, e.g. "task_overdue:<taskId>", so the app can tell what is new. */
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** When it became relevant (ISO). */
  at: string;
  /** Where clicking it goes, e.g. "/app/leads/<id>". */
  href: string;
  unread: boolean;
}

/** GET /notifications */
export interface NotificationsResponse {
  items: NotificationItem[];
  unread: number;
}
