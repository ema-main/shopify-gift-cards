import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  DataTable,
  Button,
  Modal,
  TextField,
  FormLayout,
  Select,
  Badge,
  InlineStack,
  EmptyState,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { authenticate } from "~/shopify.server";
import db from "~/db.server";

interface GiftCard {
  id: string;
  code: string;
  initialValue: string;
  balance: string;
  createdAt: string;
  disabled: boolean;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  // Get templates for dropdown
  const templates = db
    .prepare("SELECT * FROM templates WHERE shop = ?")
    .all(shop);

  // Fetch gift cards from Shopify
  let giftCards: GiftCard[] = [];
  try {
    const response = await admin.graphql(`
      query {
        giftCards(first: 50, sortKey: CREATED_AT, reverse: true) {
          nodes {
            id
            maskedCode
            initialValue {
              amount
              currencyCode
            }
            balance {
              amount
              currencyCode
            }
            createdAt
            disabled
          }
        }
      }
    `);
    const data = await response.json();
    giftCards = (data.data?.giftCards?.nodes || []).map((gc: any) => ({
      id: gc.id,
      code: gc.maskedCode,
      initialValue: gc.initialValue.amount,
      balance: gc.balance.amount,
      createdAt: gc.createdAt,
      disabled: gc.disabled,
    }));
  } catch (error) {
    console.error("Error fetching gift cards:", error);
  }

  return json({ shop, giftCards, templates });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const action = formData.get("_action");

  if (action === "create") {
    const initialValue = formData.get("initialValue") as string;
    const recipientEmail = formData.get("recipientEmail") as string;
    const note = formData.get("note") as string;

    try {
      // Create gift card via Shopify Admin API
      const response = await admin.graphql(`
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
      `, {
        variables: {
          input: {
            initialValue: parseFloat(initialValue),
            note: note || undefined,
            ...(recipientEmail && {
              recipientAttributes: {
                email: recipientEmail,
              },
            }),
          },
        },
      });

      const data = await response.json();
      if (data.data?.giftCardCreate?.userErrors?.length > 0) {
        return json({
          error: data.data.giftCardCreate.userErrors[0].message,
        });
      }

      // Log analytics
      const giftCardId = data.data?.giftCardCreate?.giftCard?.id;
      if (giftCardId) {
        db.prepare(`
          INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
          VALUES (?, ?, 'created', ?)
        `).run(shop, giftCardId, parseFloat(initialValue));
      }

      return json({ success: true });
    } catch (error) {
      console.error("Error creating gift card:", error);
      return json({ error: "Failed to create gift card" });
    }
  }

  return json({ error: "Unknown action" });
};

export default function GiftCards() {
  const { giftCards, templates } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    initialValue: "",
    recipientEmail: "",
    note: "",
    templateId: "",
  });

  const handleModalToggle = useCallback(() => {
    setModalOpen((open) => !open);
  }, []);

  const handleSubmit = useCallback(() => {
    const data = new FormData();
    data.append("_action", "create");
    data.append("initialValue", formData.initialValue);
    data.append("recipientEmail", formData.recipientEmail);
    data.append("note", formData.note);
    data.append("templateId", formData.templateId);
    submit(data, { method: "post" });
    setModalOpen(false);
    setFormData({
      initialValue: "",
      recipientEmail: "",
      note: "",
      templateId: "",
    });
  }, [formData, submit]);

  const rows = giftCards.map((gc: GiftCard) => [
    gc.code,
    `$${parseFloat(gc.initialValue).toFixed(2)}`,
    `$${parseFloat(gc.balance).toFixed(2)}`,
    new Date(gc.createdAt).toLocaleDateString(),
    gc.disabled ? (
      <Badge tone="critical">Disabled</Badge>
    ) : parseFloat(gc.balance) === 0 ? (
      <Badge>Redeemed</Badge>
    ) : (
      <Badge tone="success">Active</Badge>
    ),
  ]);

  const templateOptions = [
    { label: "Default", value: "" },
    ...templates.map((t: any) => ({ label: t.name, value: String(t.id) })),
  ];

  return (
    <Page
      title="Gift Cards"
      primaryAction={{
        content: "Create Gift Card",
        onAction: handleModalToggle,
      }}
    >
      <Layout>
        <Layout.Section>
          <Card>
            {giftCards.length > 0 ? (
              <DataTable
                columnContentTypes={["text", "numeric", "numeric", "text", "text"]}
                headings={["Code", "Initial Value", "Balance", "Created", "Status"]}
                rows={rows}
              />
            ) : (
              <EmptyState
                heading="No gift cards yet"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                action={{
                  content: "Create Gift Card",
                  onAction: handleModalToggle,
                }}
              >
                <p>Create your first gift card to get started.</p>
              </EmptyState>
            )}
          </Card>
        </Layout.Section>
      </Layout>

      <Modal
        open={modalOpen}
        onClose={handleModalToggle}
        title="Create Gift Card"
        primaryAction={{
          content: "Create",
          onAction: handleSubmit,
          loading: isSubmitting,
        }}
        secondaryActions={[
          {
            content: "Cancel",
            onAction: handleModalToggle,
          },
        ]}
      >
        <Modal.Section>
          <FormLayout>
            <TextField
              label="Value"
              type="number"
              prefix="$"
              value={formData.initialValue}
              onChange={(value) =>
                setFormData({ ...formData, initialValue: value })
              }
              autoComplete="off"
              helpText="The initial value of the gift card"
            />
            <TextField
              label="Recipient Email (optional)"
              type="email"
              value={formData.recipientEmail}
              onChange={(value) =>
                setFormData({ ...formData, recipientEmail: value })
              }
              autoComplete="email"
              helpText="Email address to send the gift card to"
            />
            <Select
              label="Template"
              options={templateOptions}
              value={formData.templateId}
              onChange={(value) =>
                setFormData({ ...formData, templateId: value })
              }
            />
            <TextField
              label="Note (optional)"
              value={formData.note}
              onChange={(value) => setFormData({ ...formData, note: value })}
              autoComplete="off"
              multiline={3}
              helpText="Internal note for this gift card"
            />
          </FormLayout>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
