import { Suspense } from "react";
import { isSmsAvailable } from "@/src/lib/sms/sendSms";
import { LoginForm } from "./login-form";

function LoginFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EEEBF3]">
      <p className="text-[#5B66A1]">Loading…</p>
    </div>
  );
}

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm phoneLoginEnabled={isSmsAvailable()} />
    </Suspense>
  );
}
