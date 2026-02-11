# Gift Cards Plus

Enhanced gift card management for Shopify stores. Create custom designs, schedule deliveries, generate bulk cards, and track analytics.

## Features

### 🎨 Custom Designs
- Create multiple gift card templates with custom colors
- Preview designs before applying
- Set default template for quick creation

### 📅 Scheduled Delivery
- Schedule gift cards for future dates (birthdays, holidays)
- Add personalized messages
- Automatic delivery on scheduled date

### 📦 Bulk Generation
- Generate multiple gift cards at once for promotions
- Custom code prefixes for campaigns
- Track batch performance

### 💰 Balance Checker
- Public page for customers to check balances
- No login required
- Tracks balance check analytics

### 📊 Analytics Dashboard
- Total issued value
- Outstanding balance (liability tracking)
- Redemption rates
- Activity timeline

## Tech Stack

- **Framework:** Remix (Shopify App Framework)
- **UI:** Shopify Polaris
- **Database:** SQLite with WAL mode (better-sqlite3)
- **API:** Shopify Admin GraphQL API
- **Language:** TypeScript

## Setup

### Prerequisites
- Node.js 18+
- Shopify Partner account
- Shopify development store

### Installation

1. Clone and install dependencies:
```bash
cd shopify-gift-cards
npm install
```

2. Create `.env` file:
```bash
cp .env.example .env
```

3. Configure your Shopify app credentials in `.env`:
```
SHOPIFY_API_KEY=your_api_key
SHOPIFY_API_SECRET=your_api_secret
SHOPIFY_APP_URL=https://your-ngrok-url.ngrok.io
```

4. Update `shopify.app.toml` with your app details

5. Start development server:
```bash
npm run dev
```

### Database

The app uses SQLite with WAL mode for optimal performance. The database is automatically created in the `data/` directory on first run.

Tables:
- `templates` - Gift card design templates
- `scheduled_gift_cards` - Scheduled deliveries
- `bulk_batches` - Bulk generation batches
- `bulk_gift_cards` - Individual bulk cards
- `gift_card_analytics` - Event tracking
- `sessions` - Shopify session storage

## API Endpoints

- `/app` - Main app dashboard (embedded in Shopify admin)
- `/app/gift-cards` - Manage gift cards
- `/app/templates` - Manage design templates
- `/app/scheduled` - Scheduled deliveries
- `/app/bulk` - Bulk card generation
- `/app/analytics` - Analytics dashboard
- `/balance` - Public balance checker
- `/webhooks` - Shopify webhook handler

## Required Scopes

- `read_gift_cards` - View gift cards
- `write_gift_cards` - Create/modify gift cards
- `read_customers` - Access customer data for delivery
- `write_customers` - Send gift card notifications

## License

MIT
