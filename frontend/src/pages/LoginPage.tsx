import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '@/auth/auth-context';
import { ColdStartBanner } from '@/components/layout/ColdStartBanner';
import { Button, FormField, IconButton, Input, Panel } from '@/components/ui';
import { ApiError, getRuntimeConfigValue } from '@/lib/api';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your work email.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function getSafeReturnPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return '/';
  }
  if (rawNext.startsWith('/login')) {
    return '/';
  }
  return rawNext;
}

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);

  const nextPath = getSafeReturnPath(searchParams.get('next'));
  const showDemoHint = getRuntimeConfigValue('VITE_SHOW_DEMO_HINT') === 'true';

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  if (user) {
    return <Navigate to={nextPath} replace />;
  }

  async function onSubmit(values: LoginFormValues) {
    try {
      await signIn(values);
      navigate(nextPath, { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        const emailFieldErr = caught.fieldError('email');
        if (emailFieldErr) {
          setError('email', { message: emailFieldErr });
        }
        setError('password', {
          message: caught.fieldError('password') ?? caught.message,
        });
      } else {
        setError('password', {
          message: 'Unable to sign in. Check that the server is reachable.',
        });
      }
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <ColdStartBanner />

      <main className="mx-auto flex min-h-[calc(100vh-1px)] max-w-[1040px] flex-col justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">
          <div className="mb-8">
            <p className="text-[18px] font-semibold tracking-tight text-ink">PayAssured</p>
            <p className="mt-0.5 text-caption text-secondary">IT Asset &amp; Subscription Ledger</p>
          </div>

          <Panel className="p-0" noPadding>
            <div className="border-b border-hairline px-6 py-4">
              <h1 className="text-title font-semibold text-ink">Sign in</h1>
              <p className="mt-1 text-table text-secondary">
                Use your PayAssured account credentials to open the ledger.
              </p>
            </div>

            <form
              noValidate
              onSubmit={(event) => void handleSubmit(onSubmit)(event)}
              className="space-y-4 px-6 py-5"
            >
              <FormField label="Work email" required error={errors.email?.message}>
                <Input
                  type="email"
                  autoComplete="username"
                  placeholder="name@company.example"
                  {...register('email')}
                />
              </FormField>

              <FormField label="Password" required error={errors.password?.message}>
                <Input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  rightAdornment={
                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? (
                        <EyeOff size={15} strokeWidth={1.5} />
                      ) : (
                        <Eye size={15} strokeWidth={1.5} />
                      )}
                    </IconButton>
                  }
                  {...register('password')}
                />
              </FormField>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isSubmitting}
                className="w-full"
              >
                Sign in
              </Button>
            </form>

            {showDemoHint && (
              <div className="border-t border-hairline bg-subtle px-6 py-4">
                <p className="text-caption font-medium text-ink">Seeded demo accounts</p>
                <dl className="mt-2 space-y-1 text-caption">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-secondary">Admin</dt>
                    <dd className="font-mono text-ink">admin@example.test</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-secondary">Manager</dt>
                    <dd className="font-mono text-ink">manager@example.test</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-secondary">Viewer</dt>
                    <dd className="font-mono text-ink">viewer@example.test</dd>
                  </div>
                </dl>
              </div>
            )}
          </Panel>
        </div>
      </main>
    </div>
  );
}
