import { z } from 'zod';

export const employeeFormSchema = z.object({
  employee_name: z
    .string()
    .refine((value) => value === value.trim(), {
      message: 'Employee name cannot have leading or trailing whitespace',
    })
    .refine((value) => value.length >= 2, {
      message: 'Employee name must be at least 2 characters',
    })
    .refine((value) => value.length <= 120, {
      message: 'Employee name cannot exceed 120 characters',
    }),
  employee_id: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => /^[A-Za-z0-9_-]{2,32}$/.test(value), {
      message: 'Employee ID must contain 2-32 letters, digits, hyphens or underscores',
    }),
  email: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => z.string().email().safeParse(value).success, {
      message: 'Enter a valid email address',
    }),
  department: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length >= 1, {
      message: 'Department is required',
    })
    .refine((value) => value.length <= 80, {
      message: 'Department cannot exceed 80 characters',
    }),
  employment_status: z.enum(['Active', 'Inactive']),
});

export type EmployeeFormValues = z.infer<typeof employeeFormSchema>;
