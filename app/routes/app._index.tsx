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
  Box,
  Icon,
  InlineStack,
  Banner,
} from "@shopify/polaris";
import {
  GiftCardIcon,
  CalendarIcon,
  ChartVerticalFilledIcon,
  InventoryIcon,
} from "@shopify/polaris-icons";
import { authenticate } from "~/shopify.server";
import db from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  // Get stats from local database
  const templateCount = db
    .prepare("SELECT COUNT(*) as count FROM templates WHERE shop = ?")
    .get(shop) as { count: number };

  const scheduledCount = db
    .prepare(
      "SELECT COUNT(*) as count FROM scheduled_gift_cards WHERE shop = ? AND status = 'pending'"
    )
    .get(shop) as { count: number };

  const bulkBatchCount = db
    .prepare("SELECT COUNT(*) as count FROM bulk_batches WHERE shop = ?")
    .get(shop) as { count: number };

  // Try to get gift cards from Shopify
  let totalGiftCards = 0;
  let totalValue = 0;
  let outstandingBalance = 0;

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
          }
        }
      }
    `);
    const data = await response.json();
    const giftCards = data.data?.giftCards?.nodes || [];
    totalGiftCards = giftCards.length;
    totalValue = giftCards.reduce(
      (sum: number, gc: any) => sum + parseFloat(gc.initialValue.amount),
      0
    );
    outstandingBalance = giftCards.reduce(
      (sum: number, gc: any) => sum + parseFloat(gc.balance.amount),
      0
    );
  } catch (error) {
    console.error("Error fetching gift cards:", error);
  }

  return json({
    shop,
    stats: {
      totalGiftCards,
      totalValue,
      outstandingBalance,
      templateCount: templateCount.count,
      scheduledCount: scheduledCount.count,
      bulkBatchCount: bulkBatchCount.count,
    },
  });
};

export default function Index() {
  const { stats } = useLoaderData<typeof loader>();

  return (
    <Page title="Gift Cards Plus">
      <BlockStack gap="500">
        <Banner tone="info">
          <p>
            Welcome to Gift Cards Plus! Create custom gift card designs,
            schedule deliveries, and manage bulk cards.
          </p>
        </Banner>

        <Layout>
          <Layout.Section>
            <InlineGrid columns={["oneHalf", "oneHalf"]} gap="400">
              <Card>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text variant="headingMd" as="h2">
                      Total Gift Cards
                    </Text>
                    <Icon source={GiftCardIcon} />
                  </InlineStack>
                  <Text variant="heading2xl" as="p">
                    {stats.totalGiftCards}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Active gift cards in your store
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text variant="headingMd" as="h2">
                      Outstanding Balance
                    </Text>
                    <Icon source={ChartVerticalFilledIcon} />
                  </InlineStack>
                  <Text variant="heading2xl" as="p">
                    ${stats.outstandingBalance.toFixed(2)}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Total unredeemed value
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text variant="headingMd" as="h2">
                      Scheduled Deliveries
                    </Text>
                    <Icon source={CalendarIcon} />
                  </InlineStack>
                  <Text variant="heading2xl" as="p">
                    {stats.scheduledCount}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Pending scheduled gift cards
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text variant="headingMd" as="h2">
                      Templates
                    </Text>
                    <Icon source={InventoryIcon} />
                  </InlineStack>
                  <Text variant="heading2xl" as="p">
                    {stats.templateCount}
                  </Text>
                  <Text variant="bodySm" tone="subdued" as="p">
                    Custom gift card designs
                  </Text>
                </BlockStack>
              </Card>
            </InlineGrid>
          </Layout.Section>

          <Layout.Section>
            <Card>
              <BlockStack gap="300">
                <Text variant="headingMd" as="h2">
                  Quick Actions
                </Text>
                <InlineGrid columns={3} gap="400">
                  <Box
                    padding="400"
                    background="bg-surface-secondary"
                    borderRadius="200"
                  >
                    <BlockStack gap="200" align="center">
                      <Icon source={GiftCardIcon} />
                      <Text as="p" alignment="center">
                        Create Gift Card
                      </Text>
                    </BlockStack>
                  </Box>
                  <Box
                    padding="400"
                    background="bg-surface-secondary"
                    borderRadius="200"
                  >
                    <BlockStack gap="200" align="center">
                      <Icon source={CalendarIcon} />
                      <Text as="p" alignment="center">
                        Schedule Delivery
                      </Text>
                    </BlockStack>
                  </Box>
                  <Box
                    padding="400"
                    background="bg-surface-secondary"
                    borderRadius="200"
                  >
                    <BlockStack gap="200" align="center">
                      <Icon source={InventoryIcon} />
                      <Text as="p" alignment="center">
                        Bulk Generate
                      </Text>
                    </BlockStack>
                  </Box>
                </InlineGrid>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text variant="headingMd" as="h2">
                  Total Value Issued
                </Text>
                <Text variant="heading2xl" as="p">
                  ${stats.totalValue.toFixed(2)}
                </Text>
                <Text variant="bodySm" tone="subdued" as="p">
                  Lifetime gift card value
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
