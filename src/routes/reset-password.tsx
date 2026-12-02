import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SellerPasswordRecovery } from "@/components/seller-password-recovery";
import { NOINDEX, seoHead } from "@/lib/seo";

export const Route = createFileRoute("/reset-password")({
  head: () => {
    const head = seoHead({ path: "/reset-password", title: "Recuperar palavra-passe — Bazar do Bié", description: "Recuperação segura da palavra-passe da conta de vendedor no Bazar do Bié." });
    return { ...head, meta: [...head.meta, NOINDEX] };
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  return <div className="min-h-screen bg-background px-4 py-8">
    <div className="mx-auto max-w-md space-y-5">
      <Link to="/" className="font-display text-xl font-black">Bazar do <span className="text-primary">Bié</span></Link>
      <SellerPasswordRecovery onReturn={() => { void navigate({ to: "/auth", replace: true }); }} />
    </div>
  </div>;
}