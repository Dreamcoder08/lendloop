"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { type ReactNode, useMemo } from "react";

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  const convex = useMemo(() => {
    if (!convexUrl) return null;
    return new ConvexReactClient(convexUrl);
  }, [convexUrl]);

  if (!clerkKey || !convex) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16">
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-stone-800">
          <h1 className="text-lg font-semibold">LendLoop — Environment Setup Required</h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">
            Configure <code className="rounded bg-amber-100 px-1.5 py-0.5">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code> in{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5">.env.local</code> (see{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5">env.sample</code> and{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5">README.md</code>).
          </p>
        </div>
      </div>
    );
  }

  return (
    <ClerkProvider publishableKey={clerkKey}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
