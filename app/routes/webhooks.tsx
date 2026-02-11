import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import db from "~/db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  switch (topic) {
    case "APP_UNINSTALLED":
      // Clean up shop data when app is uninstalled
      db.prepare("DELETE FROM templates WHERE shop = ?").run(shop);
      db.prepare("DELETE FROM scheduled_gift_cards WHERE shop = ?").run(shop);
      db.prepare("DELETE FROM bulk_batches WHERE shop = ?").run(shop);
      db.prepare("DELETE FROM gift_card_analytics WHERE shop = ?").run(shop);
      db.prepare("DELETE FROM sessions WHERE shop = ?").run(shop);
      break;

    case "GIFT_CARDS_CREATE":
      // Track gift card creation
      if (payload.id) {
        db.prepare(`
          INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
          VALUES (?, ?, 'created', ?)
        `).run(shop, `gid://shopify/GiftCard/${payload.id}`, payload.initial_value);
      }
      break;

    case "GIFT_CARDS_UPDATE":
      // Track redemptions by checking balance changes
      if (payload.id && payload.balance !== undefined) {
        const previousEvent = db
          .prepare(`
            SELECT amount FROM gift_card_analytics 
            WHERE shopify_gift_card_id = ? AND event_type IN ('created', 'redeemed')
            ORDER BY created_at DESC LIMIT 1
          `)
          .get(`gid://shopify/GiftCard/${payload.id}`) as { amount: number } | undefined;

        if (previousEvent && parseFloat(payload.balance) < previousEvent.amount) {
          const redeemedAmount = previousEvent.amount - parseFloat(payload.balance);
          db.prepare(`
            INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
            VALUES (?, ?, 'redeemed', ?)
          `).run(shop, `gid://shopify/GiftCard/${payload.id}`, redeemedAmount);
        }
      }
      break;

    default:
      console.log(`Unhandled webhook topic: ${topic}`);
  }

  return json({ success: true });
};
