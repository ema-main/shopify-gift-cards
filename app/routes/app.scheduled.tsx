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
  EmptyState,
  Banner,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { authenticate } from "~/shopify.server";
import db, { ScheduledGiftCard, Template } from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const scheduled = db
    .prepare(`
      SELECT s.*, t.name as template_name 
      FROM scheduled_gift_cards s
      LEFT JOIN templates t ON s.template_id = t.id
      WHERE s.shop = ?
      ORDER BY s.scheduled_date ASC
    `)
    .all(shop) as (ScheduledGiftCard & { template_name: string | null })[];

  const templates = db
    .prepare("SELECT * FROM templates WHERE shop = ?")
    .all(shop) as Template[];

  return json({ shop, scheduled, templates });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const action = formData.get("_action");

  if (action === "schedule") {
    const initialValue = formData.get("initialValue") as string;
    const recipientEmail = formData.get("recipientEmail") as string;
    const recipientName = formData.get("recipientName") as string;
    const senderName = formData.get("senderName") as string;
    const message = formData.get("message") as string;
    const scheduledDate = formData.get("scheduledDate") as string;
    const templateId = formData.get("templateId") as string;

    db.prepare(`
      INSERT INTO scheduled_gift_cards 
      (shop, template_id, initial_value, recipient_email, recipient_name, sender_name, message, scheduled_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      shop,
      templateId ? parseInt(templateId) : null,
      parseFloat(initialValue),
      recipientEmail,
      recipientName || null,
      senderName || null,
      message || null,
      scheduledDate
    );

    return json({ success: true });
  }

  if (action === "cancel") {
    const scheduledId = formData.get("scheduledId") as string;
    db.prepare(
      "UPDATE scheduled_gift_cards SET status = 'cancelled' WHERE id = ? AND shop = ?"
    ).run(parseInt(scheduledId), shop);
    return json({ success: true });
  }

  if (action === "delete") {
    const scheduledId = formData.get("scheduledId") as string;
    db.prepare(
      "DELETE FROM scheduled_gift_cards WHERE id = ? AND shop = ?"
    ).run(parseInt(scheduledId), shop);
    return json({ success: true });
  }

  return json({ error: "Unknown action" });
};

export default function Scheduled() {
  const { scheduled, templates } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    initialValue: "",
    recipientEmail: "",
    recipientName: "",
    senderName: "",
    message: "",
    scheduledDate: "",
    templateId: "",
  });

  const handleModalToggle = useCallback(() => {
    setModalOpen((open) => !open);
  }, []);

  const handleSubmit = useCallback(() => {
    const data = new FormData();
    data.append("_action", "schedule");
    data.append("initialValue", formData.initialValue);
    data.append("recipientEmail", formData.recipientEmail);
    data.append("recipientName", formData.recipientName);
    data.append("senderName", formData.senderName);
    data.append("message", formData.message);
    data.append("scheduledDate", formData.scheduledDate);
    data.append("templateId", formData.templateId);
    submit(data, { method: "post" });
    setModalOpen(false);
    setFormData({
      initialValue: "",
      recipientEmail: "",
      recipientName: "",
      senderName: "",
      message: "",
      scheduledDate: "",
      templateId: "",
    });
  }, [formData, submit]);

  const handleCancel = useCallback(
    (scheduledId: number) => {
      const data = new FormData();
      data.append("_action", "cancel");
      data.append("scheduledId", String(scheduledId));
      submit(data, { method: "post" });
    },
    [submit]
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge tone="attention">Pending</Badge>;
      case "sent":
        return <Badge tone="success">Sent</Badge>;
      case "cancelled":
        return <Badge tone="critical">Cancelled</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const pendingCount = scheduled.filter((s) => s.status === "pending").length;
  const upcomingToday = scheduled.filter((s) => {
    const today = new Date().toISOString().split("T")[0];
    return s.status === "pending" && s.scheduled_date.startsWith(today);
  }).length;

  const templateOptions = [
    { label: "Default", value: "" },
    ...templates.map((t: Template) => ({ label: t.name, value: String(t.id) })),
  ];

  const rows = scheduled.map((s) => [
    s.recipient_email,
    s.recipient_name || "-",
    `$${s.initial_value.toFixed(2)}`,
    new Date(s.scheduled_date).toLocaleDateString(),
    s.template_name || "Default",
    getStatusBadge(s.status),
    s.status === "pending" ? (
      <Button size="slim" tone="critical" onClick={() => handleCancel(s.id)}>
        Cancel
      </Button>
    ) : null,
  ]);

  return (
    <Page
      title="Scheduled Gift Cards"
      subtitle="Schedule gift card deliveries for future dates"
      primaryAction={{
        content: "Schedule Gift Card",
        onAction: handleModalToggle,
      }}
    >
      <BlockStack gap="500">
        {upcomingToday > 0 && (
          <Banner tone="info">
            <p>
              {upcomingToday} gift card{upcomingToday > 1 ? "s" : ""} scheduled
              for delivery today!
            </p>
          </Banner>
        )}

        <Layout>
          <Layout.Section>
            <Card>
              {scheduled.length > 0 ? (
                <DataTable
                  columnContentTypes={[
                    "text",
                    "text",
                    "numeric",
                    "text",
                    "text",
                    "text",
                    "text",
                  ]}
                  headings={[
                    "Recipient",
                    "Name",
                    "Value",
                    "Delivery Date",
                    "Template",
                    "Status",
                    "Actions",
                  ]}
                  rows={rows}
                />
              ) : (
                <EmptyState
                  heading="No scheduled gift cards"
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                  action={{
                    content: "Schedule Gift Card",
                    onAction: handleModalToggle,
                  }}
                >
                  <p>
                    Schedule gift cards to be sent on birthdays, holidays, or
                    any special occasion.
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
        title="Schedule Gift Card"
        primaryAction={{
          content: "Schedule",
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
              requiredIndicator
            />
            <TextField
              label="Recipient Email"
              type="email"
              value={formData.recipientEmail}
              onChange={(value) =>
                setFormData({ ...formData, recipientEmail: value })
              }
              autoComplete="email"
              requiredIndicator
            />
            <TextField
              label="Recipient Name"
              value={formData.recipientName}
              onChange={(value) =>
                setFormData({ ...formData, recipientName: value })
              }
              autoComplete="off"
            />
            <TextField
              label="From (Sender Name)"
              value={formData.senderName}
              onChange={(value) =>
                setFormData({ ...formData, senderName: value })
              }
              autoComplete="off"
            />
            <TextField
              label="Delivery Date"
              type="date"
              value={formData.scheduledDate}
              onChange={(value) =>
                setFormData({ ...formData, scheduledDate: value })
              }
              autoComplete="off"
              requiredIndicator
              helpText="The gift card will be sent on this date"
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
              label="Personal Message"
              value={formData.message}
              onChange={(value) =>
                setFormData({ ...formData, message: value })
              }
              autoComplete="off"
              multiline={3}
              helpText="Optional message to include with the gift card"
            />
          </FormLayout>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
