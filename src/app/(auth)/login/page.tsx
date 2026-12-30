import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in | EstateHub" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<LoginForm />}>
      <LoginWithParams searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LoginWithParams({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const notice =
    params.error === "link" ? "That link is invalid or has expired. Please try again." : undefined;
  return <LoginForm next={next} notice={notice} />;
}
