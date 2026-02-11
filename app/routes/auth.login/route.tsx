import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";
import { login } from "~/shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");
  const errors = { shop: null as string | null };

  if (shop !== null && !/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    errors.shop = "Invalid shop domain";
  }

  return json({ errors, shop });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const shop = formData.get("shop") as string;

  if (!shop || !/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    return json({ errors: { shop: "Invalid shop domain" } });
  }

  return login(request);
};

export default function Login() {
  const { errors, shop } = useLoaderData<typeof loader>();

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Login - Gift Cards Plus</title>
        <style>{`
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 0;
            padding: 20px;
          }
          
          .login-card {
            background: white;
            border-radius: 16px;
            padding: 48px;
            max-width: 400px;
            width: 100%;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
            text-align: center;
          }
          
          h1 {
            margin-bottom: 8px;
            color: #1a1a2e;
          }
          
          p {
            color: #6b7280;
            margin-bottom: 32px;
          }
          
          .form-group {
            margin-bottom: 24px;
            text-align: left;
          }
          
          label {
            display: block;
            margin-bottom: 8px;
            font-weight: 500;
            color: #374151;
          }
          
          input {
            width: 100%;
            padding: 14px 16px;
            border: 2px solid #e5e7eb;
            border-radius: 10px;
            font-size: 16px;
            box-sizing: border-box;
          }
          
          input:focus {
            outline: none;
            border-color: #667eea;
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
          }
          
          button:hover {
            opacity: 0.9;
          }
          
          .error {
            color: #ef4444;
            font-size: 14px;
            margin-top: 8px;
          }
        `}</style>
      </head>
      <body>
        <div className="login-card">
          <h1>Gift Cards Plus</h1>
          <p>Enter your shop domain to get started</p>
          
          <Form method="post">
            <div className="form-group">
              <label htmlFor="shop">Shop Domain</label>
              <input
                type="text"
                id="shop"
                name="shop"
                placeholder="your-store.myshopify.com"
                defaultValue={shop || ""}
              />
              {errors?.shop && <p className="error">{errors.shop}</p>}
            </div>
            <button type="submit">Install App</button>
          </Form>
        </div>
      </body>
    </html>
  );
}
