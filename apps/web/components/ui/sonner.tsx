"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { buttonVariants } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * shadcn Sonner, drawn with the design system instead of Sonner's own styles (`unstyled`), so the
 * toast uses the brand tokens and its Undo action is a real design-system button with a thumb-sized
 * target (44px on phone and tablet). Sonner still handles stacking, swiping, timers and positioning.
 * The toaster follows the app's theme (lib/theme.ts): Auto, or the device's fixed choice.
 */
const Toaster = ({ toastOptions, ...props }: ToasterProps) => (
  <Sonner
    theme={useTheme().theme}
    className="toaster group"
    icons={{
      success: <CircleCheckIcon className="size-4" />,
      info: <InfoIcon className="size-4" />,
      warning: <TriangleAlertIcon className="size-4" />,
      error: <OctagonXIcon className="size-4" />,
      loading: <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" />,
      close: <XIcon className="size-3.5" />,
    }}
    toastOptions={{
      unstyled: true,
      ...toastOptions,
      classNames: {
        toast: cn(
          "flex w-(--width) items-center gap-3 rounded-xl border border-border bg-popover py-2.5 ps-4 pe-2.5 font-sans text-sm text-popover-foreground shadow-lg shadow-black/10 dark:shadow-black/40",
          // Toasts stacked behind the front one keep its height, so hide their content as Sonner's
          // own styles do.
          "data-[expanded=false]:data-[front=false]:*:opacity-0",
          // Sonner's own CSS is unlayered and beats utilities, so the focus ring needs `!`.
          "focus-visible:ring-3! focus-visible:ring-ring",
        ),
        content: "flex min-w-0 flex-1 flex-col gap-0.5 py-1",
        title: "leading-snug font-medium",
        description: "text-sm leading-snug text-muted-foreground",
        icon: "relative flex size-4 shrink-0 items-center justify-center",
        success: "[&_[data-icon]]:text-success",
        info: "[&_[data-icon]]:text-primary",
        warning: "[&_[data-icon]]:text-warning",
        error: "[&_[data-icon]]:text-destructive",
        actionButton: cn(
          buttonVariants({ variant: "ghost", size: "lg" }),
          "h-11 shrink-0 px-3 font-semibold text-primary lg:h-9 hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/15",
        ),
        cancelButton: cn(
          buttonVariants({ variant: "ghost", size: "lg" }),
          "h-11 shrink-0 px-3 lg:h-9",
        ),
        closeButton: cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "order-last size-11 shrink-0 text-muted-foreground lg:size-7",
        ),
        ...toastOptions?.classNames,
      },
    }}
    {...props}
  />
);

export { Toaster };
