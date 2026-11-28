export const QUEUES = {
  OUTBOX: 'outbox',
  SLA: 'sla',
  DOCUMENTS: 'documents',
  INTEGRATIONS_OUTBOUND: 'integrations.outbound',
  INTEGRATIONS_INBOUND: 'integrations.inbound',
  SEARCH: 'search',
  NOTIFICATIONS: 'notifications',
  AI: 'ai',
  RECONCILIATION: 'reconciliation',
  REPORTS: 'reports',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
