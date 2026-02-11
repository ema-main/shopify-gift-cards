import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineGrid,
  DataTable,
  Box,
  Badge,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import db from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  // Get analytics data from local database
  const recentEvents = db
    .prepare(`
      SELECT * FROM gift_card_analytics 
      WHERE shop = ? 
      ORDER BY created_at DESC 
      LIMIT 20
    `)
    .all(shop) as any[];

  const eventCounts = db
    .prepare(`
      SELECT event_type, COUNT(*) as count, SUM(amount) as total_amount
      FROM gift_card_analytics 
      WHERE shop = ?
      GROUP BY event_type
    `)
    .all(shop) as { event_type: string; count: number; total_amount: number }[];

  // Get data from Shopify
  let shopifyStats = {
    totalCards: 0,
    totalIssuedValue: 0,
    outstandingBalance: 0,
    redeemedValue: 0,
    activeCards: 0,
    disabledCards: 0,
  };

  try {
    const response = await admin.graphql(`
      query {
        giftCards(first: 100) {
          nodes {
            id
            initialValue {
              amount
            }
            balance {
              amount
            }
            disabled
          }
        }
      }
    `);
    const data = await response.json();
    const giftCards = data.data?.giftCards?.nodes || [];

    shopifyStats.totalCards = giftCards.length;
    shopifyStats.totalIssuedValue = giftCards.reduce(
      (sum: number, gc: any) => sum + parseFloat(gc.initialValue.amount),
      0
    );
    shopifyStats.outstandingBalance = giftCards.reduce(
      (sum: number, gc: any) => sum + parseFloat(gc.balance.amount),
      0
    );
    shopifyStats.redeemedValue =
      shopifyStats.totalIssuedValue - shopifyStats.outstandingBalance;
    shopifyStats.activeCards = giftCards.filter(
      (gc: any) => !gc.disabled && parseFloat(gc.balance.amount) > 0
    ).length;
    shopifyStats.disabledCards = giftCards.filter(
      (gc: any) => gc.disabled
    ).length;
  } catch (error) {
    console.error("Error fetching Shopify gift cards:", error);
  }

  // Calculate daily stats for chart
  const dailyStats = db
    .prepare(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as count,
        SUM(CASE WHEN event_type = 'created' THEN amount ELSE 0 END) as created_value,
        SUM(CASE WHEN event_type = 'redeemed' THEN amount ELSE 0 END) as redeemed_value
      FROM gift_card_analytics
      WHERE shop = ? AND created_at >= date('now', '-30 days')
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `)
    .all(shop) as any[];

  return json({
    shop,
    shopifyStats,
    eventCounts,
    recentEvents,
    dailyStats,
  });
};

export default function Analytics() {
  const { shopifyStats, eventCounts, recentEvents, dailyStats } =
    useLoaderData<typeof loader>();

  const createdCount =
    eventCounts.find((e) => e.event_type === "created")?.count || 0;
  const redeemedCount =
    eventCounts.find((e) => e.event_type === "redeemed")?.count || 0;
  const balanceCheckCount =
    eventCounts.find((e) => e.event_type === "balance_check")?.count || 0;

  const redemptionRate =
    shopifyStats.totalCards > 0
      ? (
          ((shopifyStats.totalCards - shopifyStats.activeCards) /
            shopifyStats.totalCards) *
          100
        ).toFixed(1)
      : "0";

  const recentEventRows = recentEvents.map((event) => [
    event.event_type === "created" ? (
      <Badge tone="success">Created</Badge>
    ) : event.event_type === "redeemed" ? (
      <Badge tone="info">Redeemed</Badge>
    ) : (
      <Badge>Balance Check</Badge>
    ),
    event.amount ? `$${event.amount.toFixed(2)}` : "-",
    new Date(event.created_at).toLocaleString(),
  ]);

  return (
    <Page title="Gift Card Analytics" subtitle="Track your gift card performance">
      <BlockStack gap="500">
        <Layout>
          <Layout.Section>
            <InlineGrid columns={["oneThird", "oneThird", "oneThird"]} gap="400">
              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">
                    Total Issued
                  </Text>
                  <Text variant="heading2xl" as="p">
                    ${shopifyStats.totalIssuedValue.toFixed(2)}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Lifetime gift card value
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">
                    Outstanding
                  </Text>
                  <Text variant="heading2xl" as="p" tone="success">
                    ${shopifyStats.outstandingBalance.toFixed(2)}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Unredeemed value (liability)
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">
                    Redeemed
                  </Text>
                  <Text variant="heading2xl" as="p">
                    ${shopifyStats.redeemedValue.toFixed(2)}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Value used by customers
                  </Text>
                </BlockStack>
              </Card>
            </InlineGrid>
          </Layout.Section>

          <Layout.Section>
            <InlineGrid columns={["oneHalf", "oneHalf"]} gap="400">
              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">
                    Card Status
                  </Text>
                  <InlineGrid columns={3} gap="200">
                    <Box
                      padding="300"
                      background="bg-surface-success"
                      borderRadius="200"
                    >
                      <BlockStack gap="100" align="center">
                        <Text variant="headingLg" as="p">
                          {shopifyStats.activeCards}
                        </Text>
                        <Text variant="bodySm" as="p">
                          Active
                        </Text>
                      </BlockStack>
                    </Box>
                    <Box
                      padding="300"
                      background="bg-surface-secondary"
                      borderRadius="200"
                    >
                      <BlockStack gap="100" align="center">
                        <Text variant="headingLg" as="p">
                          {shopifyStats.totalCards - shopifyStats.activeCards}
                        </Text>
                        <Text variant="bodySm" as="p">
                          Depleted
                        </Text>
                      </BlockStack>
                    </Box>
                    <Box
                      padding="300"
                      background="bg-surface-critical"
                      borderRadius="200"
                    >
                      <BlockStack gap="100" align="center">
                        <Text variant="headingLg" as="p">
                          {shopifyStats.disabledCards}
                        </Text>
                        <Text variant="bodySm" as="p">
                          Disabled
                        </Text>
                      </BlockStack>
                    </Box>
                  </InlineGrid>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">
                    Redemption Rate
                  </Text>
                  <Text variant="heading2xl" as="p">
                    {redemptionRate}%
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Percentage of gift cards fully or partially redeemed
                  </Text>
                </BlockStack>
              </Card>
            </InlineGrid>
          </Layout.Section>

          <Layout.Section>
            <InlineGrid columns={["oneHalf", "oneHalf"]} gap="400">
              <Card>
                <BlockStack gap="300">
                  <Text variant="headingMd" as="h2">
                    Activity Summary
                  </Text>
                  <BlockStack gap="200">
                    <Box
                      padding="300"
                      background="bg-surface-secondary"
                      borderRadius="200"
                    >
                      <InlineGrid columns={2}>
                        <Text as="p">Cards Created (tracked)</Text>
                        <Text as="p" alignment="end" fontWeight="bold">
                          {createdCount}
                        </Text>
                      </InlineGrid>
                    </Box>
                    <Box
                      padding="300"
                      background="bg-surface-secondary"
                      borderRadius="200"
                    >
                      <InlineGrid columns={2}>
                        <Text as="p">Redemptions (tracked)</Text>
                        <Text as="p" alignment="end" fontWeight="bold">
                          {redeemedCount}
                        </Text>
                      </InlineGrid>
                    </Box>
                    <Box
                      padding="300"
                      background="bg-surface-secondary"
                      borderRadius="200"
                    >
                      <InlineGrid columns={2}>
                        <Text as="p">Balance Checks</Text>
                        <Text as="p" alignment="end" fontWeight="bold">
                          {balanceCheckCount}
                        </Text>
                      </InlineGrid>
                    </Box>
                  </BlockStack>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="300">
                  <Text variant="headingMd" as="h2">
                    Last 7 Days
                  </Text>
                  {dailyStats.length > 0 ? (
                    <DataTable
                      columnContentTypes={["text", "numeric", "numeric"]}
                      headings={["Date", "Created", "Redeemed"]}
                      rows={dailyStats.slice(0, 7).map((day) => [
                        day.date,
                        `$${(day.created_value || 0).toFixed(2)}`,
                        `$${(day.redeemed_value || 0).toFixed(2)}`,
                      ])}
                    />
                  ) : (
                    <Text as="p" tone="subdued">
                      No activity in the last 7 days
                    </Text>
                  )}
                </BlockStack>
              </Card>
            </InlineGrid>
          </Layout.Section>

          <Layout.Section>
            <Card>
              <BlockStack gap="300">
                <Text variant="headingMd" as="h2">
                  Recent Activity
                </Text>
                {recentEvents.length > 0 ? (
                  <DataTable
                    columnContentTypes={["text", "numeric", "text"]}
                    headings={["Event", "Amount", "Time"]}
                    rows={recentEventRows}
                  />
                ) : (
                  <Text as="p" tone="subdued">
                    No recent activity tracked
                  </Text>
                )}
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
