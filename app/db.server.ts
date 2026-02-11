import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

// Ensure data directory exists
const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "gift-cards.db");
const db = new Database(dbPath);

// Enable WAL mode for better performance
db.pragma("journal_mode = WAL");

// Initialize schema
db.exec(`
  -- Gift card templates/designs
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    background_color TEXT DEFAULT '#667eea',
    text_color TEXT DEFAULT '#ffffff',
    background_image TEXT,
    is_default INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  -- Scheduled gift cards
  CREATE TABLE IF NOT EXISTS scheduled_gift_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop TEXT NOT NULL,
    shopify_gift_card_id TEXT,
    template_id INTEGER,
    initial_value REAL NOT NULL,
    recipient_email TEXT NOT NULL,
    recipient_name TEXT,
    sender_name TEXT,
    message TEXT,
    scheduled_date TEXT NOT NULL,
    sent_at TEXT,
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (template_id) REFERENCES templates(id)
  );

  -- Bulk gift card batches
  CREATE TABLE IF NOT EXISTS bulk_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop TEXT NOT NULL,
    name TEXT NOT NULL,
    code_prefix TEXT,
    value REAL NOT NULL,
    quantity INTEGER NOT NULL,
    generated_count INTEGER DEFAULT 0,
    expires_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Individual bulk gift cards
  CREATE TABLE IF NOT EXISTS bulk_gift_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL,
    shopify_gift_card_id TEXT,
    code TEXT NOT NULL,
    initial_value REAL NOT NULL,
    current_balance REAL NOT NULL,
    redeemed_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (batch_id) REFERENCES bulk_batches(id)
  );

  -- Analytics tracking
  CREATE TABLE IF NOT EXISTS gift_card_analytics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop TEXT NOT NULL,
    shopify_gift_card_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    amount REAL,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Shop sessions
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    shop TEXT NOT NULL,
    state TEXT,
    isOnline INTEGER DEFAULT 0,
    scope TEXT,
    expires TEXT,
    accessToken TEXT,
    userId TEXT,
    firstName TEXT,
    lastName TEXT,
    email TEXT,
    accountOwner INTEGER DEFAULT 0,
    locale TEXT,
    collaborator INTEGER DEFAULT 0,
    emailVerified INTEGER DEFAULT 0
  );

  -- Create indexes for common queries
  CREATE INDEX IF NOT EXISTS idx_templates_shop ON templates(shop);
  CREATE INDEX IF NOT EXISTS idx_scheduled_shop ON scheduled_gift_cards(shop);
  CREATE INDEX IF NOT EXISTS idx_scheduled_status ON scheduled_gift_cards(status);
  CREATE INDEX IF NOT EXISTS idx_scheduled_date ON scheduled_gift_cards(scheduled_date);
  CREATE INDEX IF NOT EXISTS idx_bulk_batches_shop ON bulk_batches(shop);
  CREATE INDEX IF NOT EXISTS idx_analytics_shop ON gift_card_analytics(shop);
  CREATE INDEX IF NOT EXISTS idx_analytics_gift_card ON gift_card_analytics(shopify_gift_card_id);
`);

export default db;

// Type definitions
export interface Template {
  id: number;
  shop: string;
  name: string;
  description: string | null;
  background_color: string;
  text_color: string;
  background_image: string | null;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface ScheduledGiftCard {
  id: number;
  shop: string;
  shopify_gift_card_id: string | null;
  template_id: number | null;
  initial_value: number;
  recipient_email: string;
  recipient_name: string | null;
  sender_name: string | null;
  message: string | null;
  scheduled_date: string;
  sent_at: string | null;
  status: "pending" | "sent" | "cancelled";
  created_at: string;
}

export interface BulkBatch {
  id: number;
  shop: string;
  name: string;
  code_prefix: string | null;
  value: number;
  quantity: number;
  generated_count: number;
  expires_at: string | null;
  created_at: string;
}

export interface BulkGiftCard {
  id: number;
  batch_id: number;
  shopify_gift_card_id: string | null;
  code: string;
  initial_value: number;
  current_balance: number;
  redeemed_at: string | null;
  created_at: string;
}

export interface GiftCardAnalytics {
  id: number;
  shop: string;
  shopify_gift_card_id: string;
  event_type: "created" | "redeemed" | "balance_check";
  amount: number | null;
  metadata: string | null;
  created_at: string;
}
