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
  Badge,
  EmptyState,
  InlineStack,
  Collapsible,
  Box,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { authenticate } from "~/shopify.server";
import db, { BulkBatch, BulkGiftCard } from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const batches = db
    .prepare("SELECT * FROM bulk_batches WHERE shop = ? ORDER BY created_at DESC")
    .all(shop) as BulkBatch[];

  // Get cards for each batch
  const batchesWithCards = batches.map((batch) => {
    const cards = db
      .prepare("SELECT * FROM bulk_gift_cards WHERE batch_id = ?")
      .all(batch.id) as BulkGiftCard[];
    return { ...batch, cards };
  });

  return json({ shop, batches: batchesWithCards });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const action = formData.get("_action");

  if (action === "create") {
    const name = formData.get("name") as string;
    const codePrefix = formData.get("codePrefix") as string;
    const value = formData.get("value") as string;
    const quantity = formData.get("quantity") as string;
    const expiresAt = formData.get("expiresAt") as string;

    // Create batch
    const result = db.prepare(`
      INSERT INTO bulk_batches (shop, name, code_prefix, value, quantity, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      shop,
      name,
      codePrefix || null,
      parseFloat(value),
      parseInt(quantity),
      expiresAt || null
    );

    const batchId = result.lastInsertRowid;
    const qty = parseInt(quantity);
    const val = parseFloat(value);

    // Generate gift cards via Shopify API
    for (let i = 0; i < qty; i++) {
      try {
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
              initialValue: val,
              note: `Bulk batch: ${name}`,
              ...(expiresAt && { expiresOn: expiresAt }),
            },
          },
        });

        const data = await response.json();
        const giftCard = data.data?.giftCardCreate?.giftCard;

        if (giftCard) {
          const code = codePrefix
            ? `${codePrefix}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
            : giftCard.maskedCode;

          db.prepare(`
            INSERT INTO bulk_gift_cards (batch_id, shopify_gift_card_id, code, initial_value, current_balance)
            VALUES (?, ?, ?, ?, ?)
          `).run(batchId, giftCard.id, code, val, val);

          // Update generated count
          db.prepare(
            "UPDATE bulk_batches SET generated_count = generated_count + 1 WHERE id = ?"
          ).run(batchId);

          // Log analytics
          db.prepare(`
            INSERT INTO gift_card_analytics (shop, shopify_gift_card_id, event_type, amount)
            VALUES (?, ?, 'created', ?)
          `).run(shop, giftCard.id, val);
        }
      } catch (error) {
        console.error("Error creating bulk gift card:", error);
      }
    }

    return json({ success: true });
  }

  if (action === "delete") {
    const batchId = formData.get("batchId") as string;
    db.prepare("DELETE FROM bulk_gift_cards WHERE batch_id = ?").run(
      parseInt(batchId)
    );
    db.prepare("DELETE FROM bulk_batches WHERE id = ? AND shop = ?").run(
      parseInt(batchId),
      shop
    );
    return json({ success: true });
  }

  return json({ error: "Unknown action" });
};

export default function Bulk() {
  const { batches } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [modalOpen, setModalOpen] = useState(false);
  const [expandedBatch, setExpandedBatch] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    codePrefix: "",
    value: "",
    quantity: "",
    expiresAt: "",
  });

  const handleModalToggle = useCallback(() => {
    setModalOpen((open) => !open);
  }, []);

  const handleSubmit = useCallback(() => {
    const data = new FormData();
    data.append("_action", "create");
    data.append("name", formData.name);
    data.append("codePrefix", formData.codePrefix);
    data.append("value", formData.value);
    data.append("quantity", formData.quantity);
    data.append("expiresAt", formData.expiresAt);
    submit(data, { method: "post" });
    setModalOpen(false);
    setFormData({
      name: "",
      codePrefix: "",
      value: "",
      quantity: "",
      expiresAt: "",
    });
  }, [formData, submit]);

  const handleDelete = useCallback(
    (batchId: number) => {
      if (confirm("Are you sure you want to delete this batch?")) {
        const data = new FormData();
        data.append("_action", "delete");
        data.append("batchId", String(batchId));
        submit(data, { method: "post" });
      }
    },
    [submit]
  );

  const toggleExpand = useCallback((batchId: number) => {
    setExpandedBatch((prev) => (prev === batchId ? null : batchId));
  }, []);

  const totalValue = batches.reduce(
    (sum, b) => sum + b.value * b.generated_count,
    0
  );

  return (
    <Page
      title="Bulk Gift Cards"
      subtitle="Generate multiple gift cards for promotions and campaigns"
      primaryAction={{
        content: "Create Batch",
        onAction: handleModalToggle,
      }}
    >
      <BlockStack gap="500">
        <Layout>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text variant="headingMd" as="h2">
                  Total Batches
                </Text>
                <Text variant="heading2xl" as="p">
                  {batches.length}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text variant="headingMd" as="h2">
                  Total Cards
                </Text>
                <Text variant="heading2xl" as="p">
                  {batches.reduce((sum, b) => sum + b.generated_count, 0)}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text variant="headingMd" as="h2">
                  Total Value
                </Text>
                <Text variant="heading2xl" as="p">
                  ${totalValue.toFixed(2)}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        <Layout>
          <Layout.Section>
            <Card>
              {batches.length > 0 ? (
                <BlockStack gap="400">
                  {batches.map((batch: any) => (
                    <Box
                      key={batch.id}
                      padding="400"
                      background="bg-surface-secondary"
                      borderRadius="200"
                    >
                      <BlockStack gap="300">
                        <InlineStack align="space-between">
                          <BlockStack gap="100">
                            <Text variant="headingMd" as="h3">
                              {batch.name}
                            </Text>
                            <InlineStack gap="200">
                              <Badge>
                                {batch.generated_count}/{batch.quantity} cards
                              </Badge>
                              <Badge tone="success">
                                ${batch.value.toFixed(2)} each
                              </Badge>
                              {batch.code_prefix && (
                                <Badge>Prefix: {batch.code_prefix}</Badge>
                              )}
                            </InlineStack>
                          </BlockStack>
                          <InlineStack gap="200">
                            <Button
                              size="slim"
                              onClick={() => toggleExpand(batch.id)}
                            >
                              {expandedBatch === batch.id
                                ? "Hide Codes"
                                : "Show Codes"}
                            </Button>
                            <Button
                              size="slim"
                              tone="critical"
                              onClick={() => handleDelete(batch.id)}
                            >
                              Delete
                            </Button>
                          </InlineStack>
                        </InlineStack>

                        <Collapsible
                          open={expandedBatch === batch.id}
                          id={`batch-${batch.id}`}
                        >
                          <Box padding="400" background="bg-surface">
                            {batch.cards.length > 0 ? (
                              <DataTable
                                columnContentTypes={[
                                  "text",
                                  "numeric",
                                  "numeric",
                                  "text",
                                ]}
                                headings={[
                                  "Code",
                                  "Initial",
                                  "Balance",
                                  "Status",
                                ]}
                                rows={batch.cards.map((card: BulkGiftCard) => [
                                  card.code,
                                  `$${card.initial_value.toFixed(2)}`,
                                  `$${card.current_balance.toFixed(2)}`,
                                  card.redeemed_at ? (
                                    <Badge>Redeemed</Badge>
                                  ) : (
                                    <Badge tone="success">Active</Badge>
                                  ),
                                ])}
                              />
                            ) : (
                              <Text as="p" tone="subdued">
                                No cards generated yet
                              </Text>
                            )}
                          </Box>
                        </Collapsible>
                      </BlockStack>
                    </Box>
                  ))}
                </BlockStack>
              ) : (
                <EmptyState
                  heading="No bulk batches yet"
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                  action={{
                    content: "Create Batch",
                    onAction: handleModalToggle,
                  }}
                >
                  <p>
                    Create bulk gift cards for promotions, employee rewards, or
                    customer campaigns.
                  </p>
                </EmptyState>
              )}
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>

      <Modal
        open={modalOpen}
        onClose={handleModalToggle}
        title="Create Bulk Batch"
        primaryAction={{
          content: "Generate Cards",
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
              label="Batch Name"
              value={formData.name}
              onChange={(value) => setFormData({ ...formData, name: value })}
              autoComplete="off"
              requiredIndicator
              helpText="A name to identify this batch (e.g., 'Holiday Promo 2024')"
            />
            <TextField
              label="Code Prefix"
              value={formData.codePrefix}
              onChange={(value) =>
                setFormData({ ...formData, codePrefix: value })
              }
              autoComplete="off"
              helpText="Optional prefix for generated codes (e.g., 'HOLIDAY')"
            />
            <TextField
              label="Value per Card"
              type="number"
              prefix="$"
              value={formData.value}
              onChange={(value) => setFormData({ ...formData, value: value })}
              autoComplete="off"
              requiredIndicator
            />
            <TextField
              label="Quantity"
              type="number"
              value={formData.quantity}
              onChange={(value) =>
                setFormData({ ...formData, quantity: value })
              }
              autoComplete="off"
              requiredIndicator
              helpText="Number of gift cards to generate (max 100)"
            />
            <TextField
              label="Expiration Date"
              type="date"
              value={formData.expiresAt}
              onChange={(value) =>
                setFormData({ ...formData, expiresAt: value })
              }
              autoComplete="off"
              helpText="Optional expiration date for the gift cards"
            />
          </FormLayout>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
