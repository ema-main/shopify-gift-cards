import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  Button,
  Modal,
  TextField,
  FormLayout,
  ResourceList,
  ResourceItem,
  Thumbnail,
  Badge,
  InlineStack,
  Box,
  EmptyState,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { authenticate } from "~/shopify.server";
import db, { Template } from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const templates = db
    .prepare("SELECT * FROM templates WHERE shop = ? ORDER BY created_at DESC")
    .all(shop) as Template[];

  return json({ shop, templates });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const action = formData.get("_action");

  if (action === "create") {
    const name = formData.get("name") as string;
    const description = formData.get("description") as string;
    const backgroundColor = formData.get("backgroundColor") as string;
    const textColor = formData.get("textColor") as string;

    db.prepare(`
      INSERT INTO templates (shop, name, description, background_color, text_color)
      VALUES (?, ?, ?, ?, ?)
    `).run(shop, name, description || null, backgroundColor || "#667eea", textColor || "#ffffff");

    return json({ success: true });
  }

  if (action === "delete") {
    const templateId = formData.get("templateId") as string;
    db.prepare("DELETE FROM templates WHERE id = ? AND shop = ?").run(
      parseInt(templateId),
      shop
    );
    return json({ success: true });
  }

  if (action === "setDefault") {
    const templateId = formData.get("templateId") as string;
    // Reset all defaults
    db.prepare("UPDATE templates SET is_default = 0 WHERE shop = ?").run(shop);
    // Set new default
    db.prepare("UPDATE templates SET is_default = 1 WHERE id = ? AND shop = ?").run(
      parseInt(templateId),
      shop
    );
    return json({ success: true });
  }

  return json({ error: "Unknown action" });
};

export default function Templates() {
  const { templates } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    backgroundColor: "#667eea",
    textColor: "#ffffff",
  });

  const handleModalToggle = useCallback(() => {
    setModalOpen((open) => !open);
  }, []);

  const handleSubmit = useCallback(() => {
    const data = new FormData();
    data.append("_action", "create");
    data.append("name", formData.name);
    data.append("description", formData.description);
    data.append("backgroundColor", formData.backgroundColor);
    data.append("textColor", formData.textColor);
    submit(data, { method: "post" });
    setModalOpen(false);
    setFormData({
      name: "",
      description: "",
      backgroundColor: "#667eea",
      textColor: "#ffffff",
    });
  }, [formData, submit]);

  const handleDelete = useCallback(
    (templateId: number) => {
      const data = new FormData();
      data.append("_action", "delete");
      data.append("templateId", String(templateId));
      submit(data, { method: "post" });
    },
    [submit]
  );

  const handleSetDefault = useCallback(
    (templateId: number) => {
      const data = new FormData();
      data.append("_action", "setDefault");
      data.append("templateId", String(templateId));
      submit(data, { method: "post" });
    },
    [submit]
  );

  return (
    <Page
      title="Gift Card Templates"
      subtitle="Create custom designs for your gift cards"
      primaryAction={{
        content: "Create Template",
        onAction: handleModalToggle,
      }}
    >
      <Layout>
        <Layout.Section>
          <Card>
            {templates.length > 0 ? (
              <ResourceList
                items={templates}
                renderItem={(template: Template) => (
                  <ResourceItem
                    id={String(template.id)}
                    media={
                      <Box
                        padding="400"
                        background="bg-surface-secondary"
                        borderRadius="200"
                        minWidth="60px"
                        minHeight="60px"
                      >
                        <div
                          style={{
                            width: "60px",
                            height: "40px",
                            borderRadius: "4px",
                            backgroundColor: template.background_color,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            as="span"
                            variant="bodySm"
                            fontWeight="bold"
                          >
                            <span style={{ color: template.text_color }}>
                              GIFT
                            </span>
                          </Text>
                        </div>
                      </Box>
                    }
                    shortcutActions={[
                      {
                        content: template.is_default ? "Default" : "Set Default",
                        onAction: () => handleSetDefault(template.id),
                        disabled: template.is_default === 1,
                      },
                      {
                        content: "Delete",
                        destructive: true,
                        onAction: () => handleDelete(template.id),
                      },
                    ]}
                  >
                    <BlockStack gap="100">
                      <InlineStack gap="200" align="start">
                        <Text variant="bodyMd" fontWeight="bold" as="h3">
                          {template.name}
                        </Text>
                        {template.is_default === 1 && (
                          <Badge tone="info">Default</Badge>
                        )}
                      </InlineStack>
                      {template.description && (
                        <Text variant="bodySm" tone="subdued" as="p">
                          {template.description}
                        </Text>
                      )}
                      <InlineStack gap="200">
                        <Badge>
                          Background: {template.background_color}
                        </Badge>
                        <Badge>Text: {template.text_color}</Badge>
                      </InlineStack>
                    </BlockStack>
                  </ResourceItem>
                )}
              />
            ) : (
              <EmptyState
                heading="No templates yet"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                action={{
                  content: "Create Template",
                  onAction: handleModalToggle,
                }}
              >
                <p>Create custom designs for your gift cards.</p>
              </EmptyState>
            )}
          </Card>
        </Layout.Section>
      </Layout>

      <Modal
        open={modalOpen}
        onClose={handleModalToggle}
        title="Create Template"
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
              label="Template Name"
              value={formData.name}
              onChange={(value) => setFormData({ ...formData, name: value })}
              autoComplete="off"
              requiredIndicator
            />
            <TextField
              label="Description"
              value={formData.description}
              onChange={(value) =>
                setFormData({ ...formData, description: value })
              }
              autoComplete="off"
              multiline={2}
            />
            <TextField
              label="Background Color"
              type="text"
              value={formData.backgroundColor}
              onChange={(value) =>
                setFormData({ ...formData, backgroundColor: value })
              }
              autoComplete="off"
              helpText="Hex color code (e.g., #667eea)"
            />
            <TextField
              label="Text Color"
              type="text"
              value={formData.textColor}
              onChange={(value) =>
                setFormData({ ...formData, textColor: value })
              }
              autoComplete="off"
              helpText="Hex color code (e.g., #ffffff)"
            />
            <Box padding="400" background="bg-surface-secondary" borderRadius="200">
              <Text variant="bodyMd" as="p">
                Preview:
              </Text>
              <div
                style={{
                  marginTop: "8px",
                  width: "200px",
                  height: "120px",
                  borderRadius: "8px",
                  backgroundColor: formData.backgroundColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text as="span" variant="headingLg" fontWeight="bold">
                  <span style={{ color: formData.textColor }}>GIFT CARD</span>
                </Text>
              </div>
            </Box>
          </FormLayout>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
