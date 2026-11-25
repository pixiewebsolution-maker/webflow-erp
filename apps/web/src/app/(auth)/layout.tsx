import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
      <Logo />
      {/* Pages with side-by-side fields (sign up) mark their card data-auth-wide to get more room. */}
      <div className="w-full max-w-sm has-[[data-auth-wide]]:max-w-xl">{children}</div>
    </div>
  );
}
