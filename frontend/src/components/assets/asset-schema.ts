import { z } from 'zod';
import { todayISTString } from '@/lib/format';
import type { AssetCategory } from '@/types/api';

export const ASSET_CATEGORIES: AssetCategory[] = [
  'Laptop',
  'Desktop',
  'Mobile Phone',
  'Monitor',
  'Networking Equipment',
  'Accessories',
  'Other',
];

export const assetFormSchema = z
  .object({
    asset_name: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Asset name is required' })
      .refine((value) => value.length <= 120, {
        message: 'Asset name cannot exceed 120 characters',
      }),
    asset_code: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Asset ID is required' })
      .refine((value) => value.length <= 32, {
        message: 'Asset ID cannot exceed 32 characters',
      }),
    asset_category: z.enum(
      [
        'Laptop',
        'Desktop',
        'Mobile Phone',
        'Monitor',
        'Networking Equipment',
        'Accessories',
        'Other',
      ],
      {
        message: 'Choose a supported asset category',
      },
    ),
    brand: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Brand is required' })
      .refine((value) => value.length <= 80, { message: 'Brand cannot exceed 80 characters' }),
    model: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Model is required' })
      .refine((value) => value.length <= 100, { message: 'Model cannot exceed 100 characters' }),
    serial_number: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, { message: 'Serial number cannot be empty' })
      .refine((value) => value.length <= 100, {
        message: 'Serial number cannot exceed 100 characters',
      }),
    purchase_date: z
      .string()
      .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
        message: 'Purchase date is required',
      })
      .refine((value) => value <= todayISTString(), {
        message: 'Purchase date cannot be in the future',
      }),
    purchase_price: z
      .string()
      .transform((value) => value.trim())
      .refine(
        (value) => {
          if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return false;
          const [intPart = ''] = value.split('.');
          if (intPart.length > 10) return false;
          return Number(value) > 0;
        },
        { message: 'Purchase price must be greater than zero' },
      ),
    warranty_expiry_date: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
      message: 'Warranty expiry date is required',
    }),
    notes: z.string(),
  })
  .superRefine((data, ctx) => {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(data.purchase_date) &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.warranty_expiry_date) &&
      data.warranty_expiry_date < data.purchase_date
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['warranty_expiry_date'],
        message: 'Warranty expiry date cannot be earlier than the purchase date',
      });
    }
  });

export type AssetFormValues = z.infer<typeof assetFormSchema>;

export function normalizeMoneyDecimal(cleanDecimal: string): string {
  const trimmed = cleanDecimal.trim();
  const [intPart = '0', fracPart = ''] = trimmed.split('.');
  return `${intPart}.${fracPart.padEnd(2, '0').slice(0, 2)}`;
}
