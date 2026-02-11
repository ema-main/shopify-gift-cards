import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useActionData, Form, useNavigation } from "@remix-run/react";
import { useState } from "react";
import db from "~/db.server";

interface BalanceResult {
  found: boolean;
  balance?: string;
  currency?: string;
  maskedCode?: string;
  error?: string;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  return json({});
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const code = formData.get("code") as string;
  const shop = formData.get("shop") as string;

  if (!code || !shop) {
    return json<BalanceResult>({
      found: false,
      error: "Please enter a gift card code and shop domain",
    });
  }

  try {
    // Get shop session from database
    const session = db
      .prepare("SELECT * FROM sessions WHERE shop = ? LIMIT 1")
      .get(shop) as any;

    if (!session || !session.accessToken) {
      return json<BalanceResult>({
        found: false,
        error: "Shop not found or not connected",
      });
    }

    // Query Shopify for gift card by code (using REST API for lookup)
    const response = await fetch(
      `https://${shop}/admin/api/2024-01/gift_cards/search.json?query=${encodeURIComponent(code)}`,
      {
        headers: {
          "X-Shopify-Access-Token": session.accessToken,
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      return json<BalanceResult>({
        found: false,
        error: "Unable to check balance. Please try again.",
      });
    }

    const data = await response.json();
    const giftCards = data.gift_cards || [];

    // Find matching gift card
    const matchingCard = giftCards.find(
      (gc: any) =>
        gc.last_characters === code.slice(-4).toUpperCase() ||
        gc.code === code
    );

    if (matchingCard) {
      // Log balance check
      db.prepare(`
        INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
        VALUES (?, ?, 'balance_check', ?)
      `).run(shop, `gid://shopify/GiftCard/${matchingCard.id}`, parseFloat(matchingCard.balance));

      return json<BalanceResult>({
        found: true,
        balance: matchingCard.balance,
        currency: matchingCard.currency,
        maskedCode: matchingCard.masked_code || `****-****-****-${code.slice(-4).toUpperCase()}`,
      });
    }

    return json<BalanceResult>({
      found: false,
      error: "Gift card not found",
    });
  } catch (error) {
    console.error("Balance check error:", error);
    return json<BalanceResult>({
      found: false,
      error: "An error occurred. Please try again.",
    });
  }
};

export default function BalanceChecker() {
  const actionData = useActionData<BalanceResult>();
  const navigation = useNavigation();
  const isChecking = navigation.state === "submitting";
  const [code, setCode] = useState("");
  const [shop, setShop] = useState("");

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Gift Card Balance Checker</title>
        <style>{`
          * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
          }
          
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
          }
          
          .container {
            background: white;
            border-radius: 16px;
            padding: 40px;
            max-width: 480px;
            width: 100%;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
          }
          
          .header {
            text-align: center;
            margin-bottom: 32px;
          }
          
          .icon {
            width: 64px;
            height: 64px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border-radius: 16px;
            margin: 0 auto 16px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          
          .icon svg {
            width: 32px;
            height: 32px;
            color: white;
          }
          
          h1 {
            font-size: 24px;
            color: #1a1a2e;
            margin-bottom: 8px;
          }
          
          .subtitle {
            color: #6b7280;
            font-size: 14px;
          }
          
          .form-group {
            margin-bottom: 20px;
          }
          
          label {
            display: block;
            font-size: 14px;
            font-weight: 500;
            color: #374151;
            margin-bottom: 8px;
          }
          
          input {
            width: 100%;
            padding: 14px 16px;
            border: 2px solid #e5e7eb;
            border-radius: 10px;
            font-size: 16px;
            transition: border-color 0.2s, box-shadow 0.2s;
          }
          
          input:focus {
            outline: none;
            border-color: #667eea;
            box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
          }
          
          input::placeholder {
            color: #9ca3af;
          }
          
          button {
            width: 100%;
            padding: 16px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border: none;
            border-radius: 10px;
            font-size: 16px;
            font-weight: 600;
            cursor: pointer;
            transition: transform 0.2s, box-shadow 0.2s;
          }
          
          button:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
          }
          
          button:disabled {
            opacity: 0.7;
            cursor: not-allowed;
            transform: none;
          }
          
          .result {
            margin-top: 32px;
            padding: 24px;
            border-radius: 12px;
            text-align: center;
          }
          
          .result.success {
            background: #ecfdf5;
            border: 2px solid #10b981;
          }
          
          .result.error {
            background: #fef2f2;
            border: 2px solid #ef4444;
          }
          
          .balance-amount {
            font-size: 48px;
            font-weight: 700;
            color: #10b981;
            margin: 16px 0;
          }
          
          .masked-code {
            font-family: monospace;
            font-size: 18px;
            color: #6b7280;
            letter-spacing: 2px;
          }
          
          .error-message {
            color: #ef4444;
            font-weight: 500;
          }
          
          .spinner {
            display: inline-block;
            width: 20px;
            height: 20px;
            border: 3px solid rgba(255, 255, 255, 0.3);
            border-radius: 50%;
            border-top-color: white;
            animation: spin 1s ease-in-out infinite;
            margin-right: 8px;
          }
          
          @keyframes spin {
            to {
              transform: rotate(360deg);
            }
          }
          
          .footer {
            margin-top: 24px;
            text-align: center;
            color: #9ca3af;
            font-size: 12px;
          }
        `}</style>
      </head>
      <body>
        <div className="container">
          <div className="header">
            <div className="icon">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <h1>Check Gift Card Balance</h1>
            <p className="subtitle">
              Enter your gift card code to see your remaining balance
            </p>
          </div>

          <Form method="post">
            <div className="form-group">
              <label htmlFor="shop">Store Domain</label>
              <input
                type="text"
                id="shop"
                name="shop"
                placeholder="your-store.myshopify.com"
                value={shop}
                onChange={(e) => setShop(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="code">Gift Card Code</label>
              <input
                type="text"
                id="code"
                name="code"
                placeholder="Enter your gift card code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                autoComplete="off"
              />
            </div>
            <button type="submit" disabled={isChecking}>
              {isChecking ? (
                <>
                  <span className="spinner"></span>
                  Checking...
                </>
              ) : (
                "Check Balance"
              )}
            </button>
          </Form>

          {actionData && (
            <div className={`result ${actionData.found ? "success" : "error"}`}>
              {actionData.found ? (
                <>
                  <p className="masked-code">{actionData.maskedCode}</p>
                  <p className="balance-amount">
                    {actionData.currency === "USD" ? "$" : actionData.currency}
                    {parseFloat(actionData.balance || "0").toFixed(2)}
                  </p>
                  <p>Available Balance</p>
                </>
              ) : (
                <p className="error-message">{actionData.error}</p>
              )}
            </div>
          )}

          <div className="footer">
            <p>Powered by Gift Cards Plus</p>
          </div>
        </div>
      </body>
    </html>
  );
}
