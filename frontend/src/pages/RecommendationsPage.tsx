import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { recommendationsApi, subscriptionsApi } from '@/api';
import { Button, PageHeader, Panel } from '@/components/ui';
import { formatINR, formatMoneyStringsInText } from '@/lib/format';
import type { CostRecommendationItem } from '@/types/api';

const GROUPS: Array<{ key: CostRecommendationItem['severity']; label: string }> = [
  { key: 'high', label: 'High priority' },
  { key: 'warning', label: 'Review soon' },
  { key: 'medium', label: 'Consider' },
  { key: 'informational', label: 'Information' },
];

export function RecommendationsPage() {
  const navigate = useNavigate();
  const recommendationsQuery = useQuery({
    queryKey: ['recommendations'],
    queryFn: ({ signal }) => recommendationsApi.get(signal),
  });
  const subscriptionsQuery = useQuery({
    queryKey: ['subscriptions', 'recommendation-names'],
    queryFn: ({ signal }) =>
      subscriptionsApi.list({ page_size: 100, sort: 'subscription_name', order: 'asc' }, signal),
    staleTime: 60_000,
  });
  const result = recommendationsQuery.data?.data;
  const names = new Map(
    (subscriptionsQuery.data?.data ?? []).map((subscription) => [
      subscription.id,
      subscription.subscription_name,
    ]),
  );
  const items = result?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Recommendations"
        description="Review opportunities suggested by current license use and renewal data."
      />
      <Panel title="Estimated savings">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <p className="text-caption text-secondary">Estimated monthly</p>
            <p className="mt-1 font-mono text-title font-semibold tabular-nums text-ink">
              {formatINR(result?.summary.estimated_monthly_saving ?? '0.00')}
            </p>
          </div>
          <div>
            <p className="text-caption text-secondary">Estimated annual</p>
            <p className="mt-1 font-mono text-title font-semibold tabular-nums text-ink">
              {formatINR(result?.summary.estimated_annual_saving ?? '0.00')}
            </p>
          </div>
        </div>
        <p className="mt-4 border-t border-hairline pt-3 text-caption text-secondary">
          Estimates based on current license usage. Not guaranteed savings.
        </p>
      </Panel>
      {recommendationsQuery.isLoading ? (
        <p role="status" className="text-table text-secondary">
          Loading recommendations…
        </p>
      ) : null}
      {GROUPS.map((group) => {
        const rows = items.filter((item) => item.severity === group.key);
        if (rows.length === 0) return null;
        return (
          <section key={group.key} aria-labelledby={`recommendation-${group.key}`}>
            <h2
              id={`recommendation-${group.key}`}
              className="mb-2 border-b border-hairline pb-2 text-section font-semibold text-ink"
            >
              {group.label}
              <span className="ml-2 font-mono text-caption font-normal text-secondary">
                {rows.length}
              </span>
            </h2>
            <div className="divide-y divide-hairline border-y border-hairline bg-surface">
              {rows.map((item) => {
                const firstSubscriptionId = item.subscription_ids[0];
                return (
                  <article
                    key={item.id}
                    className="grid grid-cols-1 gap-x-5 gap-y-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-start"
                  >
                    <div className="min-w-0">
                      <h3 className="font-medium text-ink">{item.title}</h3>
                      <p className="mt-1 text-table leading-relaxed text-secondary">
                        {formatMoneyStringsInText(item.explanation)}
                      </p>
                      {item.subscription_ids.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-caption">
                          {item.subscription_ids.map((subscriptionId) => (
                            <Link
                              key={subscriptionId}
                              to={`/subscriptions/${subscriptionId}`}
                              className="text-accent hover:underline"
                            >
                              {names.get(subscriptionId) ?? `Subscription #${subscriptionId}`}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="md:min-w-32 md:text-right">
                      <p className="text-caption text-secondary">Estimate</p>
                      <p className="font-mono text-table font-medium tabular-nums text-ink">
                        {item.estimated_monthly_saving
                          ? `${formatINR(item.estimated_monthly_saving)} / month`
                          : '—'}
                      </p>
                    </div>
                    {firstSubscriptionId ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={<ArrowUpRight size={13} />}
                        onClick={() => navigate(`/subscriptions/${firstSubscriptionId}`)}
                      >
                        Open subscription
                      </Button>
                    ) : (
                      <span className="text-caption text-secondary">{item.action_hint}</span>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
      {!recommendationsQuery.isLoading && items.length === 0 && (
        <Panel>
          <p className="text-table text-secondary">
            No recommendations are available for the current usage data.
          </p>
        </Panel>
      )}
    </div>
  );
}
