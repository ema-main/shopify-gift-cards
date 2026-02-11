import db from "./db.server";
import type { ScheduledGiftCard } from "./db.server";

/**
 * Process scheduled gift cards that are due for delivery
 * This should be called periodically (e.g., via cron job or webhook)
 */
export async function processScheduledGiftCards() {
  const now = new Date().toISOString().split("T")[0];

  // Get all pending scheduled gift cards due today or earlier
  const dueCards = db
    .prepare(`
      SELECT s.*, sess.accessToken, sess.shop as session_shop
      FROM scheduled_gift_cards s
      JOIN sessions sess ON s.shop = sess.shop
      WHERE s.status = 'pending' 
      AND DATE(s.scheduled_date) <= DATE(?)
    `)
    .all(now) as (ScheduledGiftCard & { accessToken: string; session_shop: string })[];

  console.log(`Processing ${dueCards.length} scheduled gift cards...`);

  for (const card of dueCards) {
    try {
      // Create the gift card via Shopify API
      const response = await fetch(
        `https://${card.shop}/admin/api/2024-01/graphql.json`,
        {
          method: "POST",
          headers: {
            "X-Shopify-Access-Token": card.accessToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: `
              mutation giftCardCreate($input: GiftCardCreateInput!) {
                giftCardCreate(input: $input) {
                  giftCard {
                    id
                    maskedCode
                  }
                  userErrors {
                    field
                    message
                  }
                }
              }
            `,
            variables: {
              input: {
                initialValue: card.initial_value,
                note: card.message || `Scheduled gift card for ${card.recipient_name || card.recipient_email}`,
                recipientAttributes: {
                  email: card.recipient_email,
                  message: card.message || undefined,
                },
              },
            },
          }),
        }
      );

      const data = await response.json();

      if (data.data?.giftCardCreate?.userErrors?.length > 0) {
        console.error(
          `Error creating gift card ${card.id}:`,
          data.data.giftCardCreate.userErrors
        );
        continue;
      }

      const giftCardId = data.data?.giftCardCreate?.giftCard?.id;

      // Update the scheduled gift card record
      db.prepare(`
        UPDATE scheduled_gift_cards 
        SET status = 'sent', 
            shopify_gift_card_id = ?, 
            sent_at = datetime('now')
        WHERE id = ?
      `).run(giftCardId, card.id);

      // Log analytics
      if (giftCardId) {
        db.prepare(`
          INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
          VALUES (?, ?, 'created', ?)
        `).run(card.shop, giftCardId, card.initial_value);
      }

      console.log(`Successfully sent scheduled gift card ${card.id} to ${card.recipient_email}`);
    } catch (error) {
      console.error(`Failed to process scheduled gift card ${card.id}:`, error);
    }
  }

  return { processed: dueCards.length };
}

/**
 * Get upcoming scheduled gift cards for a shop
 */
export function getUpcomingScheduledCards(shop: string, days: number = 7) {
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + days);
  const futureDateStr = futureDate.toISOString().split("T")[0];

  return db
    .prepare(`
      SELECT * FROM scheduled_gift_cards
      WHERE shop = ? 
      AND status = 'pending'
      AND DATE(scheduled_date) <= DATE(?)
      ORDER BY scheduled_date ASC
    `)
    .all(shop, futureDateStr) as ScheduledGiftCard[];
}
