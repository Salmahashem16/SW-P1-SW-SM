"use client";

import type { ReactNode } from "react";

import { AuthProvider } from "./auth/AuthProvider";
import { CurrencyProvider } from "./bookings/Currency";
import { ToastProvider } from "./ui/Toast";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <CurrencyProvider>{children}</CurrencyProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
