import { z } from 'zod';
import type { BillingCycle, SubscriptionCategory, SubscriptionStatus } from '@/types/api';

export const SUBSCRIPTION_CATEGORIES: SubscriptionCategory[] = [
  'Productivity Software',
  'Cloud Infrastructure',
  'Artificial Intelligence',
  'Developer Tools',
  'Security',
  'Domain and Hosting',
  'Communication',
  'Other',
];

export const BILLING_CYCLES: BillingCycle[] = ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'];

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['Active', 'Expired', 'Cancelled'];

export const subscriptionFormSchema = z
  .object({
    subscription_name: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Subscription name is required' })
      .refine((value) => value.length <= 120, {
        message: 'Subscription name cannot exceed 120 characters',
      }),
    service_provider: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Service provider is required' })
      .refine((value) => value.length <= 120, {
        message: 'Service provider cannot exceed 120 characters',
      }),
    subscription_category: z.enum(
      [
        'Productivity Software',
        'Cloud Infrastructure',
        'Artificial Intelligence',
        'Developer Tools',
        'Security',
        'Domain and Hosting',
        'Communication',
        'Other',
      ],
      { message: 'Choose a supported subscription category' },
    ),
    subscription_cost: z
      .string()
      .transform((value) => value.trim())
      .refine(
        (value) => {
          if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return false;
          const [intPart = ''] = value.split('.');
          if (intPart.length > 10) return false;
          return Number(value) > 0;
        },
        { message: 'Subscription cost must be greater than zero' },
      ),
    billing_cycle: z.enum(['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'], {
      message: 'Choose a supported billing cycle',
    }),
    subscription_start_date: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
      message: 'Subscription start date is required',
    }),
    next_renewal_date: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
      message: 'Next renewal date is required',
    }),
    total_licenses: z
      .number({ message: 'Total licenses must be greater than zero' })
      .refine((value) => Number.isInteger(value), {
        message: 'Total licenses must be a whole number',
      })
      .refine((value) => value >= 1, {
        message: 'Total licenses must be greater than zero',
      }),
    used_licenses: z
      .number({ message: 'Used licenses cannot be negative' })
      .refine((value) => Number.isInteger(value), {
        message: 'Used licenses must be a whole number',
      })
      .refine((value) => value >= 0, {
        message: 'Used licenses cannot be negative',
      }),
    subscription_status: z.enum(['Active', 'Expired', 'Cancelled']),
    auto_renewal: z.boolean(),
    notes: z.string(),
  })
  .superRefine((data, ctx) => {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(data.subscription_start_date) &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.next_renewal_date) &&
      data.next_renewal_date < data.subscription_start_date
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['next_renewal_date'],
        message: 'Next renewal date cannot be earlier than the subscription start date',
      });
    }
    if (data.used_licenses > data.total_licenses) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['used_licenses'],
        message: 'Used licenses cannot exceed purchased licenses',
      });
    }
  });

export type SubscriptionFormValues = z.infer<typeof subscriptionFormSchema>;
