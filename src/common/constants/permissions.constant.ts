export const PERMISSIONS = {
  // User Management (Unlimited Staff)
  USER: {
    VIEW: 'VIEW_USER',
    ADD: 'ADD_USER',
    UPDATE: 'UPDATE_USER',
    DELETE: 'DELETE_USER',
    MANAGE_PERMISSION: 'MANAGE_USER_PERMISSION',
    CHANGE_POSITION: 'CHANGE_USER_POSITION',
  },

  // Position Management
  POSITION: {
    VIEW: 'VIEW_POSITION',
    ADD: 'ADD_POSITION',
    UPDATE: 'UPDATE_POSITION',
    DELETE: 'DELETE_POSITION',
  },

  // Permission Management
  PERMISSION: {
    VIEW: 'VIEW_PERMISSION',
    ADD: 'ADD_PERMISSION',
    UPDATE: 'UPDATE_PERMISSION',
    DELETE: 'DELETE_PERMISSION',
  },

  // Table & Zone Management (Smoking / Non-Smoking)
  TABLE: {
    VIEW: 'VIEW_TABLE',
    ADD: 'ADD_TABLE',
    UPDATE: 'UPDATE_TABLE',
    DELETE: 'DELETE_TABLE',
    UPDATE_STATUS: 'UPDATE_TABLE_STATUS',
  },

  // Menu & Limited Item Stock
  MENU: {
    VIEW: 'VIEW_MENU',
    ADD: 'ADD_MENU',
    UPDATE: 'UPDATE_MENU',
    DELETE: 'DELETE_MENU',
    MANAGE_STOCK: 'MANAGE_MENU_STOCK',
  },

  // Shift Kasir (Modal Awal Rp 200.000)
  SHIFT: {
    OPEN: 'OPEN_SHIFT',
    CLOSE: 'CLOSE_SHIFT',
    PETTY_CASH: 'RECORD_SHIFT_PETTY_CASH',
    VIEW_ALL: 'VIEW_ALL_SHIFTS',
  },

  // POS Orders & Payments (Pay First / Open Bill / Sync)
  ORDER: {
    VIEW: 'VIEW_ORDER',
    CREATE: 'CREATE_ORDER',
    UPDATE: 'UPDATE_ORDER',
    PAY: 'PAY_ORDER',
    SYNC_OFFLINE: 'SYNC_OFFLINE_ORDER',
  },

  // Otorisasi Void (PIN) & Void Stok
  VOID: {
    REQUEST: 'REQUEST_VOID',
    APPROVE_KITCHEN: 'APPROVE_VOID_KITCHEN',
    APPROVE_BAR: 'APPROVE_VOID_BAR',
    APPROVE_ALL: 'APPROVE_VOID_ALL',
    VIEW: 'VIEW_VOID',
  },

  // Raw Material Inventory & Stock Ledger
  INVENTORY: {
    VIEW: 'VIEW_INVENTORY',
    ADD: 'ADD_INVENTORY',
    ADJUST: 'ADJUST_INVENTORY',
    VIEW_LEDGER: 'VIEW_STOCK_LEDGER',
  },

  // AI Stock Warning (BE -> Gemini AI)
  AI_ALERT: {
    VIEW: 'VIEW_AI_ALERT',
    TRIGGER: 'TRIGGER_AI_ALERT',
    ACKNOWLEDGE: 'ACKNOWLEDGE_AI_ALERT',
  },

  // Purchasing & Budget Guardrail (Rp 5 Juta/Bulan)
  PURCHASING: {
    VIEW: 'VIEW_PURCHASING',
    CREATE: 'CREATE_PURCHASING',
    APPROVE_OVER_BUDGET: 'APPROVE_OVER_BUDGET_PURCHASING',
    RECEIVE: 'RECEIVE_PURCHASING',
  },

  // Dashboard, Daily Report & Finance Dasar
  REPORT: {
    VIEW_DASHBOARD: 'VIEW_DASHBOARD',
    VIEW_DAILY: 'VIEW_DAILY_REPORT',
    VIEW_CASH_FLOW: 'VIEW_CASH_FLOW',
    EXPORT: 'EXPORT_REPORT',
  },

  // Audit Trail & System Settings
  AUDIT: {
    VIEW: 'VIEW_AUDIT_LOG',
  },

  SETTING: {
    VIEW: 'VIEW_SETTING',
    UPDATE: 'UPDATE_SETTING',
  },
} as const;

export const POSITION_CODES = {
  OWNER: 'OWNER',
  MANAGEMENT: 'MANAGEMENT',
  HEAD_KITCHEN: 'HEAD_KITCHEN',
  HEAD_BAR: 'HEAD_BAR',
  STAFF: 'STAFF',
} as const;
