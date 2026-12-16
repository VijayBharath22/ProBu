import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import * as Slot from "@radix-ui/react-slot";

import { IconSizeContext } from "@/lib/ink/react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold disabled:pointer-events-none aria-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "",
        destructive: "",
        outline: "",
        secondary: "",
        ghost: "",
        link: "",
        ai: "",
        highlight: "",
      },
      size: {
        default:
          "h-9 px-4 py-2 text-base has-[>svg:not(.absolute)]:px-3 compact:h-8 calm:h-7",
        xs: "h-6 gap-1 px-2 text-sm has-[>svg:not(.absolute)]:px-1.5 [&_svg:not(.absolute):not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 text-[15px] has-[>svg:not(.absolute)]:px-2.5 compact:h-7 calm:h-7",
        lg: "h-10 px-6 text-[17px] has-[>svg:not(.absolute)]:px-4 compact:h-9 calm:h-8",
        icon: "size-9 compact:size-8 calm:size-7",
        "icon-xs": "size-6 [&_svg:not(.absolute):not([class*='size-'])]:size-3",
        "icon-sm": "size-8 compact:size-7 calm:size-7",
        "icon-lg": "size-10 compact:size-9 calm:size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  disabled,
  children,
  ref,
  onClick,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const v = variant ?? "default";
  const s = size ?? "default";
  const pill = !!className && className.split(/\s+/).includes("rounded-full");
  const iconPx = s === "xs" || s === "icon-xs" ? 12 : undefined;
  const shared = {
    "data-variant": v,
    "data-probu-button": "",
    "data-size": s,
    "data-shape": pill ? "pill" : undefined,
    className: cn(buttonVariants({ variant: v, size: s, className })),
    ref,
    ...props,
  };

  if (asChild) {
    const inert = disabled
      ? {
          "aria-disabled": true as const,
          "data-disabled": "",
          tabIndex: -1,
          onClick: (e: React.MouseEvent<HTMLElement>) => e.preventDefault(),
        }
      : {
          onClick: onClick as React.MouseEventHandler<HTMLElement> | undefined,
        };
    return (
      <IconSizeContext value={iconPx}>
        <Slot.Root
          data-slot="button"
          {...shared}
          ref={ref as React.Ref<HTMLElement>}
          {...inert}
        >
          <Slot.Slottable>{children}</Slot.Slottable>
        </Slot.Root>
      </IconSizeContext>
    );
  }

  return (
    <IconSizeContext value={iconPx}>
      <button
        type="button"
        data-slot="button"
        {...shared}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
      </button>
    </IconSizeContext>
  );
}

export { Button, buttonVariants };
